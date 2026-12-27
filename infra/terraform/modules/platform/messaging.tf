# Emails, reminders and the queue for emails, see docs/decisions/039-background-work.md. Three parts, and each is off
# until its setting in var.messaging is there. An environment without them gets nothing at all from this file.

locals {
  ses       = var.messaging.ses_domain != null
  reminders = var.messaging.reminders
  rabbitmq  = var.messaging.rabbitmq
  messaging = local.ses || local.reminders || local.rabbitmq

  # SES alone needs no worker: the API sends those emails itself
  worker = local.reminders || local.rabbitmq

  # EMAIL_PROVIDER comes last, when the API already hears of emails that come back. Before that nobody would, and SES
  # has no list of its own here.
  ses_settings = merge(
    local.ses ? { AWS_REGION = var.region, SES_CONFIGURATION_SET = local.name } : {},
    var.messaging.api_hostname != null ? { EMAIL_PROVIDER = "ses" } : {},
  )
}

# ---- 1. Emails through SES ----

resource "aws_sesv2_configuration_set" "this" {
  count                  = local.ses ? 1 : 0
  configuration_set_name = local.name

  # An empty list, and not no list: then the one of the whole account would count. The API keeps blocked addresses
  # itself, as hashes that go with an account. The list at SES would be a second place that nobody cleans.
  suppression_options {
    suppressed_reasons = []
  }
}

# An account has a domain only once in a region. So each environment needs a domain of its own, or deleting staging
# would stop the emails of production.
resource "aws_sesv2_email_identity" "this" {
  count          = local.ses ? 1 : 0
  email_identity = var.messaging.ses_domain
  # Bounces are reported also when a server forgets to name the set
  configuration_set_name = aws_sesv2_configuration_set.this[0].configuration_set_name

  # AWS keeps the key and changes it now and then. We only show the way to it, see the output email_dns.
  dkim_signing_attributes {
    next_signing_key_length = "RSA_2048_BIT"
  }
}

resource "aws_sesv2_configuration_set_event_destination" "email_events" {
  count                  = local.ses ? 1 : 0
  configuration_set_name = aws_sesv2_configuration_set.this[0].configuration_set_name
  event_destination_name = "email-events"

  event_destination {
    enabled              = true
    matching_event_types = ["BOUNCE", "COMPLAINT"]
    sns_destination {
      topic_arn = aws_sns_topic.email_events[0].arn
    }
  }

  # SES tries the topic out before it accepts it
  depends_on = [aws_sns_topic_policy.email_events, aws_kms_key_policy.data]
}

resource "aws_sns_topic" "email_events" {
  count             = local.ses ? 1 : 0
  name              = "${local.name}-email-events"
  signature_version = 2                    # signs with SHA-256 in place of SHA-1
  kms_master_key_id = aws_kms_key.data.arn # addresses of people pass through here
}

data "aws_iam_policy_document" "email_events" {
  count = local.ses ? 1 : 0

  # The API believes what comes from this topic. So nobody else may write into it.
  statement {
    sid       = "OnlyOurSes"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.email_events[0].arn]
    principals {
      type        = "Service"
      identifiers = ["ses.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [aws_sesv2_configuration_set.this[0].arn]
    }
  }
}

resource "aws_sns_topic_policy" "email_events" {
  count  = local.ses ? 1 : 0
  arn    = aws_sns_topic.email_events[0].arn
  policy = data.aws_iam_policy_document.email_events[0].json
}

# Only when the API already runs with EMAIL_EVENTS_TOPIC_ARN: it has to answer SNS once, or this fails after 5 minutes
resource "aws_sns_topic_subscription" "email_events" {
  count     = local.ses && var.messaging.api_hostname != null ? 1 : 0
  topic_arn = aws_sns_topic.email_events[0].arn
  protocol  = "https"
  endpoint  = "https://${var.messaging.api_hostname}/email-events"

  raw_message_delivery            = false # the signature is only in the full message
  endpoint_auto_confirms          = true
  confirmation_timeout_in_minutes = 5

  # Once again at once, and then every 5 minutes. AWS allows an hour at most. By itself it gives up after a minute.
  delivery_policy = jsonencode({
    healthyRetryPolicy = {
      minDelayTarget     = 300
      maxDelayTarget     = 300
      numRetries         = 11
      numNoDelayRetries  = 1
      numMinDelayRetries = 0
      numMaxDelayRetries = 0
      backoffFunction    = "linear"
    }
  })
  redrive_policy = jsonencode({ deadLetterTargetArn = aws_sqs_queue.dead["email-events"].arn })

  depends_on = [aws_sqs_queue_policy.this]
}

# ---- 2. Reminders: they wait at EventBridge Scheduler, and come into a queue when they are due ----

# Deleting the group deletes the schedules in it
resource "aws_scheduler_schedule_group" "reminders" {
  count = local.reminders ? 1 : 0
  name  = "${local.name}-reminders"
}

resource "aws_sqs_queue" "reminders" {
  count = local.reminders ? 1 : 0
  name  = "${local.name}-reminders"

  # When a worker dies, another one gets its reminders after this time
  visibility_timeout_seconds = 120
  # Together with the pauses of the worker (apps/worker/src/reminder-queue.ts) that is about an hour
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.dead["reminders"].arn
    maxReceiveCount     = 14
  })
  sqs_managed_sse_enabled = true
}

data "aws_iam_policy_document" "scheduler_trust" {
  count = local.reminders ? 1 : 0
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["scheduler.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }
    # The group and never a single schedule: AWS allows nothing narrower here
    # https://docs.aws.amazon.com/scheduler/latest/UserGuide/cross-service-confused-deputy-prevention.html
    condition {
      test     = "StringEquals"
      variable = "aws:SourceArn"
      values   = [aws_scheduler_schedule_group.reminders[0].arn]
    }
  }
}

resource "aws_iam_role" "scheduler" {
  count              = local.reminders ? 1 : 0
  name               = "${local.name}-scheduler"
  assume_role_policy = data.aws_iam_policy_document.scheduler_trust[0].json
}

data "aws_iam_policy_document" "scheduler" {
  count = local.reminders ? 1 : 0
  statement {
    sid       = "PutRemindersIntoTheQueue"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.reminders[0].arn, aws_sqs_queue.dead["scheduler"].arn]
  }
}

resource "aws_iam_role_policy" "scheduler" {
  count  = local.reminders ? 1 : 0
  name   = "reminders"
  role   = aws_iam_role.scheduler[0].id
  policy = data.aws_iam_policy_document.scheduler[0].json
}

# ---- Queues for what nobody could deliver. Each has an alarm, and somebody has to look. ----

resource "aws_sqs_queue" "dead" {
  # email-events: SNS did not reach the API. reminders: the worker failed 14 times. scheduler: it did not reach SQS.
  for_each = toset(concat(local.ses ? ["email-events"] : [], local.reminders ? ["reminders", "scheduler"] : []))

  name                      = "${local.name}-${each.key}-dead"
  message_retention_seconds = 14 * 24 * 60 * 60 # the most that AWS allows
  sqs_managed_sse_enabled   = true
}

locals {
  queues = merge(
    { for name, queue in aws_sqs_queue.dead : "${name}-dead" => queue },
    { for queue in aws_sqs_queue.reminders : "reminders" => queue },
  )
}

# Without a statement that allows something, only roles of this account with the right for it get in
data "aws_iam_policy_document" "queue" {
  for_each = local.queues

  statement {
    sid       = "OnlyEncryptedConnections"
    effect    = "Deny"
    actions   = ["sqs:*"]
    resources = [each.value.arn]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }

  # SNS has no role, so its queue has to let it in
  dynamic "statement" {
    for_each = each.key == "email-events-dead" ? aws_sns_topic.email_events : []
    content {
      sid       = "OnlyOurTopic"
      actions   = ["sqs:SendMessage"]
      resources = [each.value.arn]
      principals {
        type        = "Service"
        identifiers = ["sns.amazonaws.com"]
      }
      condition {
        test     = "ArnEquals"
        variable = "aws:SourceArn"
        values   = [statement.value.arn]
      }
    }
  }
}

resource "aws_sqs_queue_policy" "this" {
  for_each  = local.queues
  queue_url = each.value.url
  policy    = data.aws_iam_policy_document.queue[each.key].json
}

# ---- 3. RabbitMQ (Amazon MQ). The expensive one. ----

# This password is in the state of Terraform, unlike the others: aws_mq_broker cannot take one that is not kept
# (https://github.com/hashicorp/terraform-provider-aws/issues/48180). Whoever has it still has to be inside of the
# network, and finds only numbers of emails there. For a new one: terraform apply -replace='...aws_mq_broker.this[0]'
# together with -replace='...random_password.rabbitmq[0]'. Emails that wait are in the database and are not lost.
resource "random_password" "rabbitmq" {
  count   = local.rabbitmq ? 1 : 0
  length  = 48
  special = false # it becomes a part of an address
}

resource "aws_security_group" "rabbitmq" {
  count       = local.rabbitmq ? 1 : 0
  name        = "${local.name}-rabbitmq"
  description = "RabbitMQ: only from the nodes"
  vpc_id      = module.vpc.vpc_id
  tags        = { Name = "${local.name}-rabbitmq" }
}

resource "aws_vpc_security_group_ingress_rule" "rabbitmq" {
  count                        = local.rabbitmq ? 1 : 0
  security_group_id            = aws_security_group.rabbitmq[0].id
  description                  = "Pods"
  referenced_security_group_id = module.eks.node_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 5671 # with TLS. Amazon MQ has no port without it.
  to_port                      = 5671
}

resource "aws_mq_broker" "this" {
  count       = local.rabbitmq ? 1 : 0
  broker_name = local.name

  engine_type    = "RabbitMQ"
  engine_version = "4.3"
  # The smallest that is left. mq.t3.micro cannot be made any more, and RabbitMQ 4 runs only on m7g.
  host_instance_type = "mq.m7g.medium"
  # One machine, also in production: when it is away, the worker finds the emails in the database. Three cost three times as much.
  deployment_mode = "SINGLE_INSTANCE"

  publicly_accessible = false
  subnet_ids          = [module.vpc.intra_subnets[0]]
  security_groups     = [aws_security_group.rabbitmq[0].id]

  auto_minor_version_upgrade = true # AWS insists
  apply_immediately          = var.disposable
  maintenance_window_start_time {
    day_of_week = "SUNDAY"
    time_of_day = "20:30" # Monday 2:00 in India
    time_zone   = "UTC"
  }

  user {
    username = "quickdraw"
    password = random_password.rabbitmq[0].result
  }
}

resource "aws_secretsmanager_secret" "rabbitmq" {
  count                   = local.rabbitmq ? 1 : 0
  name                    = "quickdraw/${var.environment}/rabbitmq"
  description             = "RABBITMQ_URL, written by Terraform. Copy it into http-backend and worker."
  kms_key_id              = aws_kms_key.data.arn
  recovery_window_in_days = var.disposable ? 0 : 14
}

resource "aws_secretsmanager_secret_version" "rabbitmq" {
  count     = local.rabbitmq ? 1 : 0
  secret_id = aws_secretsmanager_secret.rabbitmq[0].id
  secret_string = jsonencode({
    # The first address is amqps://<broker>:5671
    RABBITMQ_URL = replace(aws_mq_broker.this[0].instances[0].endpoints[0], "amqps://", "amqps://quickdraw:${random_password.rabbitmq[0].result}@")
  })
}

# ---- What the servers themselves may do ----
# Roles of their own, and not those of app_secrets.tf: those are for External Secrets and can read all settings of an
# app. EKS gives these to the pods by the name of their service account, and before the role in its annotation. A right
# without anything to use it on is left out, so without the three parts above there are no roles.

locals {
  send_emails = {
    sid       = "SendEmails"
    actions   = ["ses:SendEmail"]
    resources = concat(aws_sesv2_email_identity.this[*].arn, aws_sesv2_configuration_set.this[*].arn)
  }

  app_rights = {
    http-backend = [for right in [
      local.send_emails,
      {
        sid     = "MakeReminders"
        actions = ["scheduler:CreateSchedule"]
        # The address of a schedule, not of the group: AWS checks only that one
        resources = [for group in aws_scheduler_schedule_group.reminders : "arn:aws:scheduler:${var.region}:${var.aws_account_id}:schedule/${group.name}/*"]
      },
      {
        sid       = "LetTheSchedulerUseItsRole"
        actions   = ["iam:PassRole"]
        resources = aws_iam_role.scheduler[*].arn
        condition = [{ test = "StringEquals", variable = "iam:PassedToService", values = ["scheduler.amazonaws.com"] }]
      },
    ] : right if length(right.resources) > 0]

    worker = [for right in [
      local.send_emails,
      {
        sid       = "TakeReminders"
        actions   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:ChangeMessageVisibility"]
        resources = aws_sqs_queue.reminders[*].arn
      },
    ] : right if local.worker && length(right.resources) > 0]
  }
}

module "pod_identity_apps" {
  source   = "terraform-aws-modules/eks-pod-identity/aws"
  version  = "2.12.0"
  for_each = { for app, rights in local.app_rights : app => rights if length(rights) > 0 }

  name            = "${local.name}-pod-${each.key}"
  use_name_prefix = false

  attach_custom_policy = true
  policy_name_prefix   = "${local.name}-pod-"
  policy_statements    = each.value

  associations = {
    this = {
      cluster_name    = module.eks.cluster_name
      namespace       = "quickdraw"
      service_account = each.key
    }
  }
  tags = local.tags
}

# ---- Alarms ----

locals {
  dead_queue = { namespace = "AWS/SQS", metric = "ApproximateNumberOfMessagesVisible", statistic = "Maximum", from = 1, minutes = 5, missing = "notBreaching" }
  reputation = { namespace = "AWS/SES", dimensions = {}, statistic = "Average", minutes = 60, missing = "ignore" }

  alarms = { for name, alarm in {
    email-events-dead = merge(local.dead_queue, {
      on   = local.ses, dimensions = { QueueName = "${local.name}-email-events-dead" }
      text = "The API did not hear that an email came back. The message in this queue says which address must be blocked."
    })
    # Numbers of the whole account, because AWS stops the whole account. The limits are those that AWS recommends.
    emails-bounced = merge(local.reputation, {
      on   = local.ses, metric = "Reputation.BounceRate", from = 0.02
      text = "2% of our emails come back. AWS stops an account that goes on like that."
    })
    emails-unwanted = merge(local.reputation, {
      on   = local.ses, metric = "Reputation.ComplaintRate", from = 0.001
      text = "0.1% of our emails were reported as spam. AWS stops an account that goes on like that."
    })
    reminders-dead = merge(local.dead_queue, {
      on   = local.reminders, dimensions = { QueueName = "${local.name}-reminders-dead" }
      text = "The worker could not send a reminder in 14 tries. Its log says why."
    })
    scheduler-dead = merge(local.dead_queue, {
      on   = local.reminders, dimensions = { QueueName = "${local.name}-scheduler-dead" }
      text = "EventBridge Scheduler could not put a reminder into the queue."
    })
    # Messages that nobody takes never reach a queue for dead ones
    reminders-waiting = {
      on        = local.reminders, namespace = "AWS/SQS", metric = "ApproximateAgeOfOldestMessage", dimensions = { QueueName = "${local.name}-reminders" }
      statistic = "Maximum", from = 15 * 60, minutes = 5, missing = "notBreaching"
      text      = "Reminders are due, and no worker has taken care of them for 15 minutes."
    }
    # RabbitMQ 4 on Amazon MQ gives no numbers for a single queue, only for all together. Emails that wait are gone in
    # seconds, so what stays for half an hour lies in quickdraw.emails.failed, or no worker runs. Failed ones stay for 14 days.
    emails-waiting = {
      on        = local.rabbitmq, namespace = "AWS/AmazonMQ", metric = "MessageReadyCount", dimensions = { Broker = local.name }
      statistic = "Minimum", from = 1, minutes = 30, missing = "notBreaching"
      text      = "An email was given up (quickdraw.emails.failed), or no worker runs."
    }
  } : name => alarm if alarm.on }
}

resource "aws_cloudwatch_metric_alarm" "messaging" {
  for_each          = local.alarms
  alarm_name        = "${local.name}-${each.key}"
  alarm_description = each.value.text

  namespace           = each.value.namespace
  metric_name         = each.value.metric
  dimensions          = each.value.dimensions
  statistic           = each.value.statistic
  comparison_operator = "GreaterThanOrEqualToThreshold"
  threshold           = each.value.from
  period              = each.value.minutes * 60
  evaluation_periods  = 1
  treat_missing_data  = each.value.missing

  alarm_actions = [aws_sns_topic.alarms[0].arn]
}

resource "aws_sns_topic" "alarms" {
  count             = local.messaging ? 1 : 0
  name              = "${local.name}-alarms"
  kms_master_key_id = aws_kms_key.data.arn
}

data "aws_iam_policy_document" "alarms" {
  count = local.messaging ? 1 : 0
  statement {
    sid       = "OnlyOurAlarms"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.alarms[0].arn]
    principals {
      type        = "Service"
      identifiers = ["cloudwatch.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }
    condition {
      test     = "ArnLike"
      variable = "aws:SourceArn"
      values   = ["arn:aws:cloudwatch:${var.region}:${var.aws_account_id}:alarm:${local.name}-*"]
    }
  }
}

resource "aws_sns_topic_policy" "alarms" {
  count  = local.messaging ? 1 : 0
  arn    = aws_sns_topic.alarms[0].arn
  policy = data.aws_iam_policy_document.alarms[0].json
}

# AWS sends one email with a link first, and nothing before somebody has clicked on it
resource "aws_sns_topic_subscription" "alarms" {
  count     = local.messaging ? 1 : 0
  topic_arn = aws_sns_topic.alarms[0].arn
  protocol  = "email"
  endpoint  = var.messaging.alarm_email
}

# ---- The key ----
# SES and CloudWatch write into topics that are encrypted with our key, so the key has to let them. AWS writes it without
# a condition for these two, and the topics themselves let in only our account. The first statement is what every key has by itself. When all parts are off again, Terraform puts only that one back.

data "aws_iam_policy_document" "data_key" {
  count = local.messaging ? 1 : 0

  statement {
    sid       = "RolesOfThisAccount"
    actions   = ["kms:*"]
    resources = ["*"]
    principals {
      type        = "AWS"
      identifiers = ["arn:aws:iam::${var.aws_account_id}:root"]
    }
  }
  statement {
    sid       = "WriteIntoOurTopics"
    actions   = ["kms:GenerateDataKey*", "kms:Decrypt"]
    resources = ["*"]
    principals {
      type        = "Service"
      identifiers = concat(["cloudwatch.amazonaws.com"], local.ses ? ["ses.amazonaws.com"] : [])
    }
  }
}

resource "aws_kms_key_policy" "data" {
  count  = local.messaging ? 1 : 0
  key_id = aws_kms_key.data.key_id
  policy = data.aws_iam_policy_document.data_key[0].json
}

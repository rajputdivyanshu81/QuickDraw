# Emails, reminders and RabbitMQ. Runs without an AWS account: every AWS answer is made up. terraform test

mock_provider "aws" {
  source = "../../testing"
}

# Otherwise all queues have the same made-up address, and a mix-up would not be seen
override_resource {
  target = aws_sqs_queue.reminders[0]
  values = { arn = "arn:aws:sqs:ap-south-1:123456789012:reminders", url = "https://sqs.ap-south-1.amazonaws.com/123456789012/reminders" }
}
override_resource {
  target = aws_sqs_queue.dead["reminders"]
  values = { arn = "arn:aws:sqs:ap-south-1:123456789012:reminders-dead" }
}
override_resource {
  target = aws_sqs_queue.dead["scheduler"]
  values = { arn = "arn:aws:sqs:ap-south-1:123456789012:scheduler-dead" }
}
override_resource {
  target = aws_sqs_queue.dead["email-events"]
  values = { arn = "arn:aws:sqs:ap-south-1:123456789012:email-events-dead" }
}
override_resource {
  target = aws_sns_topic.email_events[0]
  values = { arn = "arn:aws:sns:ap-south-1:123456789012:email-events" }
}
override_resource {
  target = aws_iam_role.scheduler[0]
  values = { arn = "arn:aws:iam::123456789012:role/scheduler" }
}

variables {
  # The longest name that an environment can have
  environment               = "production"
  aws_account_id            = "123456789012"
  region                    = "ap-south-1"
  disposable                = false
  vpc_cidr                  = "10.20.0.0/16"
  zone_count                = 2
  cluster_admin_arns        = ["arn:aws:iam::123456789012:user/owner"]
  cluster_api_allowed_cidrs = []
  system_nodes              = { instance_types = ["t4g.medium"], count = 2 }
  database                  = { instance_class = "db.t4g.micro" }
  cache                     = { node_type = "cache.t4g.micro" }
  daily_backup              = { enabled = false }

  messaging = {
    ses_domain   = "mail.example.com"
    api_hostname = "api.example.com"
    reminders    = true
    rabbitmq     = true
    alarm_email  = "owner@example.com"
  }
}

run "off_makes_nothing" {
  variables {
    messaging = {}
  }
  assert {
    condition = 0 == length(concat(
      aws_sesv2_configuration_set.this, aws_sesv2_email_identity.this, aws_sesv2_configuration_set_event_destination.email_events,
      aws_sns_topic.email_events, aws_sns_topic_policy.email_events, aws_sns_topic_subscription.email_events,
      aws_sns_topic.alarms, aws_sns_topic_policy.alarms, aws_sns_topic_subscription.alarms,
      aws_scheduler_schedule_group.reminders, aws_iam_role.scheduler, aws_iam_role_policy.scheduler, aws_sqs_queue.reminders,
      random_password.rabbitmq, aws_security_group.rabbitmq, aws_vpc_security_group_ingress_rule.rabbitmq, aws_mq_broker.this,
      aws_secretsmanager_secret.rabbitmq, aws_secretsmanager_secret_version.rabbitmq, aws_kms_key_policy.data,
      values(aws_sqs_queue.dead), values(aws_sqs_queue_policy.this), values(aws_cloudwatch_metric_alarm.messaging),
    ))
    error_message = "Something is made that nobody turned on."
  }
  assert {
    condition     = length(module.pod_identity_apps) == 0 && !contains(keys(aws_iam_role.app), "worker") && !contains(keys(aws_secretsmanager_secret.app), "worker")
    error_message = "A server gets rights or a secret that it does not need."
  }
  assert {
    condition     = length(output.app_settings.http-backend) + length(output.app_settings.worker) == 0 && length(output.email_dns) == 0 && output.size.rabbitmq_nodes == 0
    error_message = "The outputs name something that is not there."
  }
}

# ---- Who may do what: exactly this, and nothing more ----

run "servers_may_do_only_this" {
  assert {
    condition = jsonencode(local.app_rights) == jsonencode({
      http-backend = [
        { sid = "SendEmails", actions = ["ses:SendEmail"], resources = [aws_sesv2_email_identity.this[0].arn, aws_sesv2_configuration_set.this[0].arn] },
        { sid = "MakeReminders", actions = ["scheduler:CreateSchedule"], resources = ["arn:aws:scheduler:ap-south-1:123456789012:schedule/quickdraw-production-reminders/*"] },
        {
          sid       = "LetTheSchedulerUseItsRole", actions = ["iam:PassRole"], resources = ["arn:aws:iam::123456789012:role/scheduler"]
          condition = [{ test = "StringEquals", variable = "iam:PassedToService", values = ["scheduler.amazonaws.com"] }]
        },
      ]
      worker = [
        { sid = "SendEmails", actions = ["ses:SendEmail"], resources = [aws_sesv2_email_identity.this[0].arn, aws_sesv2_configuration_set.this[0].arn] },
        {
          sid       = "TakeReminders", actions = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:ChangeMessageVisibility"]
          resources = ["arn:aws:sqs:ap-south-1:123456789012:reminders"]
        },
      ]
    })
    error_message = "A server may do more or less than its code needs."
  }
  assert {
    condition = { for app, role in module.pod_identity_apps : app => [for link in role.associations : "${link.namespace}/${link.service_account}"] } == {
      http-backend = ["quickdraw/http-backend"]
      worker       = ["quickdraw/worker"]
    }
    error_message = "The names of the service accounts are agreed with infra/helm."
  }
}

run "the_scheduler_may_only_fill_its_queues" {
  assert {
    condition = jsonencode([for s in data.aws_iam_policy_document.scheduler[0].statement : [sort(s.actions), sort(s.resources)]]) == jsonencode([
      [["sqs:SendMessage"], ["arn:aws:sqs:ap-south-1:123456789012:reminders", "arn:aws:sqs:ap-south-1:123456789012:scheduler-dead"]]
    ])
    error_message = "The role of the scheduler may do something else."
  }
  assert {
    condition = jsonencode([for s in data.aws_iam_policy_document.scheduler_trust[0].statement : {
      who = [for p in s.principals : p.identifiers], when = sort([for c in s.condition : "${c.test} ${c.variable} ${join(",", c.values)}"])
      }]) == jsonencode([{
      who  = [["scheduler.amazonaws.com"]]
      when = ["StringEquals aws:SourceAccount 123456789012", "StringEquals aws:SourceArn ${aws_scheduler_schedule_group.reminders[0].arn}"]
    }])
    error_message = "Somebody else could take the role of the scheduler."
  }
}

run "topics_and_queues_refuse_others" {
  assert {
    condition = jsonencode([for s in data.aws_iam_policy_document.email_events[0].statement : {
      who = [for p in s.principals : p.identifiers], what = s.actions, when = sort([for c in s.condition : "${c.test} ${c.variable} ${join(",", c.values)}"])
      }]) == jsonencode([{
      who  = [["ses.amazonaws.com"]], what = ["sns:Publish"]
      when = ["StringEquals aws:SourceAccount 123456789012", "StringEquals aws:SourceArn ${aws_sesv2_configuration_set.this[0].arn}"]
    }])
    error_message = "Not only our SES can tell the API that an address is bad."
  }
  assert {
    condition = jsonencode([for s in data.aws_iam_policy_document.alarms[0].statement : {
      who = [for p in s.principals : p.identifiers], what = s.actions, when = sort([for c in s.condition : "${c.test} ${c.variable} ${join(",", c.values)}"])
      }]) == jsonencode([{
      who  = [["cloudwatch.amazonaws.com"]], what = ["sns:Publish"]
      when = ["ArnLike aws:SourceArn arn:aws:cloudwatch:ap-south-1:123456789012:alarm:quickdraw-production-*", "StringEquals aws:SourceAccount 123456789012"]
    }])
    error_message = "Not only our alarms can send emails to the owner."
  }
  # Every queue refuses connections without encryption. The only one that lets somebody in is the one for SNS.
  assert {
    condition = { for name, policy in data.aws_iam_policy_document.queue : name => [
      for s in policy.statement : join(" ", concat([coalesce(s.effect, "Allow")], flatten([for p in s.principals : p.identifiers]), tolist(s.actions), flatten([for c in s.condition : [c.test, c.variable, c.values]])))
      ] } == {
      reminders         = ["Deny * sqs:* Bool aws:SecureTransport false"]
      reminders-dead    = ["Deny * sqs:* Bool aws:SecureTransport false"]
      scheduler-dead    = ["Deny * sqs:* Bool aws:SecureTransport false"]
      email-events-dead = ["Deny * sqs:* Bool aws:SecureTransport false", "Allow sns.amazonaws.com sqs:SendMessage ArnEquals aws:SourceArn arn:aws:sns:ap-south-1:123456789012:email-events"]
    }
    error_message = "A queue lets in somebody else."
  }
  assert {
    condition     = toset(keys(aws_sqs_queue_policy.this)) == toset(keys(data.aws_iam_policy_document.queue))
    error_message = "A queue has no policy."
  }
}

run "the_broker_is_private" {
  assert {
    condition     = !aws_mq_broker.this[0].publicly_accessible && toset(aws_mq_broker.this[0].subnet_ids) == toset([module.vpc.intra_subnets[0]])
    error_message = "RabbitMQ can be reached from the internet, or can reach it."
  }
  assert {
    condition = (
      aws_mq_broker.this[0].security_groups == toset([aws_security_group.rabbitmq[0].id])
      && length(aws_vpc_security_group_ingress_rule.rabbitmq) == 1
      && aws_vpc_security_group_ingress_rule.rabbitmq[0].referenced_security_group_id == module.eks.node_security_group_id
      && aws_vpc_security_group_ingress_rule.rabbitmq[0].cidr_ipv4 == null
      && aws_vpc_security_group_ingress_rule.rabbitmq[0].from_port == 5671 && aws_vpc_security_group_ingress_rule.rabbitmq[0].to_port == 5671
    )
    error_message = "Not only the nodes reach RabbitMQ, or they reach it without encryption."
  }
  assert {
    condition     = can(regex("^amqps://quickdraw:[A-Za-z0-9]{48}@b-made-up.mq.ap-south-1.on.aws:5671$", jsondecode(aws_secretsmanager_secret_version.rabbitmq[0].secret_string).RABBITMQ_URL))
    error_message = "The servers cannot use this address."
  }
}

# ---- Nothing gets lost quietly ----

run "emails_that_come_back_reach_the_api" {
  assert {
    condition     = toset(aws_sesv2_configuration_set_event_destination.email_events[0].event_destination[0].matching_event_types) == toset(["BOUNCE", "COMPLAINT"])
    error_message = "The API does not hear of bounces or complaints."
  }
  assert {
    condition     = length(aws_sesv2_configuration_set.this[0].suppression_options) == 1 && length(aws_sesv2_configuration_set.this[0].suppression_options[0].suppressed_reasons) == 0
    error_message = "SES keeps a list of its own, and nobody cleans it."
  }
  assert {
    condition = (
      aws_sns_topic.email_events[0].signature_version == 2 && !aws_sns_topic_subscription.email_events[0].raw_message_delivery
      && aws_sns_topic_subscription.email_events[0].endpoint == "https://api.example.com/email-events"
    )
    error_message = "The API refuses these messages (apps/http-backend/src/email-events.ts)."
  }
  assert {
    condition     = jsondecode(aws_sns_topic_subscription.email_events[0].redrive_policy).deadLetterTargetArn == "arn:aws:sqs:ap-south-1:123456789012:email-events-dead"
    error_message = "What the API does not take is lost."
  }
  # AWS refuses more than an hour
  assert {
    condition     = [for p in [jsondecode(aws_sns_topic_subscription.email_events[0].delivery_policy).healthyRetryPolicy] : p.numRetries * p.maxDelayTarget][0] <= 3600
    error_message = "AWS allows an hour for all tries together."
  }
}

run "reminders_are_tried_long_enough" {
  assert {
    condition = (
      aws_sqs_queue.reminders[0].visibility_timeout_seconds == 120
      && jsondecode(aws_sqs_queue.reminders[0].redrive_policy) == { deadLetterTargetArn = "arn:aws:sqs:ap-south-1:123456789012:reminders-dead", maxReceiveCount = 14 }
    )
    error_message = "The pauses of the worker (apps/worker/src/reminder-queue.ts) are made for these numbers."
  }
  assert {
    condition     = alltrue([for queue in concat(values(aws_sqs_queue.dead), aws_sqs_queue.reminders) : queue.sqs_managed_sse_enabled]) && alltrue([for queue in aws_sqs_queue.dead : queue.message_retention_seconds == 1209600])
    error_message = "A queue is not encrypted, or forgets before somebody can look."
  }
}

run "somebody_hears_of_it" {
  assert {
    condition = toset([for name, alarm in aws_cloudwatch_metric_alarm.messaging : "${alarm.namespace} ${alarm.metric_name} ${join(",", values(coalesce(alarm.dimensions, {})))} >= ${alarm.threshold}"]) == toset([
      "AWS/SQS ApproximateNumberOfMessagesVisible quickdraw-production-email-events-dead >= 1",
      "AWS/SQS ApproximateNumberOfMessagesVisible quickdraw-production-reminders-dead >= 1",
      "AWS/SQS ApproximateNumberOfMessagesVisible quickdraw-production-scheduler-dead >= 1",
      "AWS/SQS ApproximateAgeOfOldestMessage quickdraw-production-reminders >= 900",
      "AWS/SES Reputation.BounceRate  >= 0.02",
      "AWS/SES Reputation.ComplaintRate  >= 0.001",
      "AWS/AmazonMQ MessageReadyCount quickdraw-production >= 1",
    ])
    error_message = "An alarm is missing or looks at the wrong thing."
  }
  # An alarm for a queue that does not exist never rings
  assert {
    condition     = toset([for alarm in aws_cloudwatch_metric_alarm.messaging : alarm.dimensions.QueueName if alarm.namespace == "AWS/SQS"]) == toset([for queue in concat(values(aws_sqs_queue.dead), aws_sqs_queue.reminders) : queue.name])
    error_message = "A queue has no alarm, or an alarm has no queue."
  }
  assert {
    condition     = alltrue([for alarm in aws_cloudwatch_metric_alarm.messaging : alarm.alarm_actions == toset([aws_sns_topic.alarms[0].arn])]) && aws_sns_topic_subscription.alarms[0].endpoint == "owner@example.com"
    error_message = "An alarm tells nobody."
  }
  # Topics with our key stay silent when the key does not let these two write
  assert {
    condition = jsonencode([for s in data.aws_iam_policy_document.data_key[0].statement : { who = sort(flatten([for p in s.principals : p.identifiers])), may = sort(s.actions) }]) == jsonencode([
      { who = ["arn:aws:iam::123456789012:root"], may = ["kms:*"] },
      { who = ["cloudwatch.amazonaws.com", "ses.amazonaws.com"], may = ["kms:Decrypt", "kms:GenerateDataKey*"] },
    ])
    error_message = "SES or CloudWatch cannot write into the topics, or somebody else can use the key."
  }
}

run "settings_have_the_names_that_the_servers_read" {
  assert {
    condition = jsonencode({ for app, settings in output.app_settings : app => sort(keys(settings)) }) == jsonencode({
      http-backend = [
        "AWS_REGION", "EMAIL_EVENTS_TOPIC_ARN", "EMAIL_PROVIDER", "REMINDER_DEAD_QUEUE_ARN", "REMINDER_QUEUE_ARN", "REMINDER_ROLE_ARN", "REMINDER_SCHEDULE_GROUP", "SES_CONFIGURATION_SET",
      ]
      worker = ["AWS_REGION", "EMAIL_PROVIDER", "REMINDER_QUEUE_URL", "SES_CONFIGURATION_SET"]
    })
    error_message = "See apps/http-backend/.env.example and apps/worker/.env.example."
  }
  assert {
    condition     = output.app_settings.http-backend.REMINDER_DEAD_QUEUE_ARN == "arn:aws:sqs:ap-south-1:123456789012:scheduler-dead" && output.app_settings.http-backend.REMINDER_QUEUE_ARN == "arn:aws:sqs:ap-south-1:123456789012:reminders"
    error_message = "The API would send reminders into the wrong queue."
  }
  assert {
    condition     = output.email_dns["one._domainkey.mail.example.com"] == "one.dkim.amazonses.com" && length(output.email_dns) == 3
    error_message = "SES would never see that the domain is ours."
  }
  assert {
    condition     = output.secret_names.worker == "quickdraw/production/worker" && output.secret_names.rabbitmq == "quickdraw/production/rabbitmq" && aws_iam_role.app["worker"].name == "quickdraw-production-worker"
    error_message = "infra/helm looks for these names."
  }
}

run "names_are_not_too_long" {
  assert {
    condition = alltrue(concat(
      [for role in concat(values(aws_iam_role.app), aws_iam_role.scheduler) : length(role.name) <= 64],
      [for role in module.pod_identity_apps : length(role.iam_role_name) <= 64],
      [for queue in concat(values(aws_sqs_queue.dead), aws_sqs_queue.reminders) : length(queue.name) <= 80],
      [length(aws_mq_broker.this[0].broker_name) <= 50, length(aws_scheduler_schedule_group.reminders[0].name) <= 64, length(aws_sesv2_configuration_set.this[0].configuration_set_name) <= 64],
    ))
    error_message = "AWS refuses a name that is this long."
  }
}

# ---- Each part works alone ----

run "only_reminders" {
  variables {
    messaging = { reminders = true, alarm_email = "owner@example.com" }
  }
  assert {
    condition = { for app, rights in local.app_rights : app => rights[*].sid } == {
      http-backend = ["MakeReminders", "LetTheSchedulerUseItsRole"], worker = ["TakeReminders"]
    }
    error_message = "Rights for a part that is off."
  }
  assert {
    condition     = length(aws_mq_broker.this) == 0 && length(aws_sesv2_email_identity.this) == 0 && toset(keys(aws_sqs_queue.dead)) == toset(["reminders", "scheduler"]) && length(aws_cloudwatch_metric_alarm.messaging) == 3
    error_message = "Something is made that nobody turned on."
  }
}

run "only_emails" {
  variables {
    messaging = { ses_domain = "mail.example.com", alarm_email = "owner@example.com" }
  }
  assert {
    condition     = { for app, rights in local.app_rights : app => rights[*].sid } == { http-backend = ["SendEmails"], worker = [] } && toset(keys(module.pod_identity_apps)) == toset(["http-backend"])
    error_message = "There is no worker, so it needs no rights."
  }
  # The API has to know the topic before SNS asks it, so this comes with a second apply
  assert {
    condition     = length(aws_sns_topic_subscription.email_events) == 0 && length(aws_sns_topic.email_events) == 1
    error_message = "SNS asks an API that cannot answer yet, and the apply fails."
  }
  assert {
    condition     = sort(keys(output.app_settings.http-backend)) == tolist(["AWS_REGION", "EMAIL_EVENTS_TOPIC_ARN", "SES_CONFIGURATION_SET"])
    error_message = "Emails would go through SES before anybody hears of those that come back."
  }
}

run "only_rabbitmq" {
  variables {
    messaging = { rabbitmq = true, alarm_email = "owner@example.com" }
  }
  assert {
    condition     = length(module.pod_identity_apps) == 0 && contains(keys(aws_secretsmanager_secret.app), "worker") && toset(keys(aws_cloudwatch_metric_alarm.messaging)) == toset(["emails-waiting"])
    error_message = "RabbitMQ needs a secret for the worker, but no rights at AWS."
  }
}

# ---- Mistakes ----

run "nobody_to_tell" {
  command = plan
  variables {
    messaging = { reminders = true }
  }
  expect_failures = [var.messaging]
}

run "an_address_in_place_of_a_domain" {
  command = plan
  variables {
    messaging = { ses_domain = "mail.example.com", api_hostname = "https://api.example.com/", alarm_email = "owner@example.com" }
  }
  expect_failures = [var.messaging]
}

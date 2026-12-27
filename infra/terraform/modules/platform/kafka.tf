# Kafka for the history of the boards, on Amazon MSK. Why, and why not one of the others: docs/decisions/048-history-in-kafka.md
# Turned off, nothing of it is there. The drawing server is the only one that writes into it, and nothing reads it yet.

locals {
  kafka_username = "quickdraw"
}

# As for Valkey: made new on each run and never stored. AWS gets it only when password_version changes.
ephemeral "random_password" "kafka" {
  count   = var.kafka.enabled ? 1 : 0
  length  = 48
  special = false
}

resource "aws_security_group" "kafka" {
  count       = var.kafka.enabled ? 1 : 0
  name        = "${local.name}-kafka"
  description = "Kafka: only from the nodes"
  vpc_id      = module.vpc.vpc_id
  tags        = { Name = "${local.name}-kafka" }
}

resource "aws_vpc_security_group_ingress_rule" "kafka" {
  count                        = var.kafka.enabled ? 1 : 0
  security_group_id            = aws_security_group.kafka[0].id
  description                  = "Pods, with a password and TLS"
  referenced_security_group_id = module.eks.node_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 9096
  to_port                      = 9096
}

resource "aws_msk_cluster" "this" {
  count        = var.kafka.enabled ? 1 : 0
  cluster_name = local.name
  # Without .kraft it would get ZooKeeper, which Kafka 4 does not have any more. A cluster cannot be changed over later.
  kafka_version          = "3.9.x.kraft"
  number_of_broker_nodes = var.zone_count

  broker_node_group_info {
    instance_type   = "kafka.t3.small"
    client_subnets  = module.vpc.intra_subnets
    security_groups = [aws_security_group.kafka[0].id]
    storage_info {
      ebs_storage_info {
        volume_size = 20 # GiB for each broker. retention.bytes below makes sure that it does not fill up.
      }
    }
  }

  client_authentication {
    unauthenticated = false
    sasl {
      scram = true
    }
  }
  encryption_info {
    encryption_at_rest_kms_key_arn = aws_kms_key.data.arn
    encryption_in_transit {
      client_broker = "TLS"
      in_cluster    = true
    }
  }
}

# The server does not make the topic, because how long it is kept is a decision about people (ADR 048)
resource "aws_msk_topic" "board_events" {
  count              = var.kafka.enabled ? 1 : 0
  cluster_arn        = aws_msk_cluster.this[0].arn
  name               = "quickdraw.board-events" # agreed with apps/ws-backend/src/board-history-sender.mts
  partition_count    = 3
  replication_factor = var.zone_count

  configs = jsonencode({
    "cleanup.policy" = "delete"
    "retention.ms"   = tostring(30 * 24 * 60 * 60 * 1000)
    # Kafka deletes whole files, once the newest event in them is old enough. Without this, a file holds up to 7 days.
    "segment.ms" = tostring(24 * 60 * 60 * 1000)
    # For each partition. All three are on every broker, each with one more file of up to 1 GiB.
    "retention.bytes" = tostring(4 * 1024 * 1024 * 1024)
    # One broker may be away, and the others still take events
    "min.insync.replicas" = tostring(var.zone_count - 1)
  })
}

# ---- The login ----

resource "aws_secretsmanager_secret" "kafka" {
  count = var.kafka.enabled ? 1 : 0
  # MSK only takes a secret whose name starts like this, and that is encrypted with a key of our own
  name                    = "AmazonMSK_${local.name}"
  description             = "Login for Kafka, written by Terraform. Copy the password into ws-backend as KAFKA_PASSWORD."
  kms_key_id              = aws_kms_key.data.arn
  recovery_window_in_days = var.disposable ? 0 : 14
}

resource "aws_secretsmanager_secret_version" "kafka" {
  count                    = var.kafka.enabled ? 1 : 0
  secret_id                = aws_secretsmanager_secret.kafka[0].id
  secret_string_wo         = jsonencode({ username = local.kafka_username, password = ephemeral.random_password.kafka[0].result })
  secret_string_wo_version = var.kafka.password_version
}

data "aws_iam_policy_document" "kafka_secret" {
  count = var.kafka.enabled ? 1 : 0
  statement {
    sid       = "AWSKafkaResourcePolicy"
    actions   = ["secretsmanager:getSecretValue"]
    resources = [aws_secretsmanager_secret.kafka[0].arn]
    principals {
      type        = "Service"
      identifiers = ["kafka.amazonaws.com"]
    }
  }
}

# MSK adds this by itself. Without it here, Terraform would want to take it away again.
resource "aws_secretsmanager_secret_policy" "kafka" {
  count      = var.kafka.enabled ? 1 : 0
  secret_arn = aws_secretsmanager_secret.kafka[0].arn
  policy     = data.aws_iam_policy_document.kafka_secret[0].json
}

resource "aws_msk_scram_secret_association" "this" {
  count           = var.kafka.enabled ? 1 : 0
  cluster_arn     = aws_msk_cluster.this[0].arn
  secret_arn_list = [aws_secretsmanager_secret.kafka[0].arn]
  depends_on      = [aws_secretsmanager_secret_version.kafka, aws_secretsmanager_secret_policy.kafka]
}

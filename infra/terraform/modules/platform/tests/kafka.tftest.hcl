# Kafka for the history of the boards. Runs without an AWS account: every AWS answer is made up. terraform test

mock_provider "aws" {
  source = "../../testing"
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

  kafka = { enabled = true }
}

run "off_makes_nothing" {
  variables {
    kafka = {}
  }
  assert {
    condition = 0 == length(concat(
      aws_msk_cluster.this, aws_msk_topic.board_events, aws_msk_scram_secret_association.this, aws_security_group.kafka, aws_vpc_security_group_ingress_rule.kafka,
      aws_secretsmanager_secret.kafka, aws_secretsmanager_secret_version.kafka, aws_secretsmanager_secret_policy.kafka,
    ))
    error_message = "Something is made that nobody turned on."
  }
  assert {
    condition     = output.kafka == null
    error_message = "The output names something that is not there."
  }
}

run "kafka_is_private" {
  assert {
    condition = (
      toset(aws_msk_cluster.this[0].broker_node_group_info[0].client_subnets) == toset(module.vpc.intra_subnets)
      && toset(aws_msk_cluster.this[0].broker_node_group_info[0].security_groups) == toset([aws_security_group.kafka[0].id])
    )
    error_message = "Kafka can reach the internet, or is not behind its own firewall."
  }
  assert {
    condition = (
      length(aws_vpc_security_group_ingress_rule.kafka) == 1
      && aws_vpc_security_group_ingress_rule.kafka[0].referenced_security_group_id == module.eks.node_security_group_id
      && aws_vpc_security_group_ingress_rule.kafka[0].cidr_ipv4 == null
      && aws_vpc_security_group_ingress_rule.kafka[0].from_port == 9096 && aws_vpc_security_group_ingress_rule.kafka[0].to_port == 9096
    )
    error_message = "Not only the nodes reach Kafka, or on a port without a login."
  }
  assert {
    condition = (
      !aws_msk_cluster.this[0].client_authentication[0].unauthenticated && aws_msk_cluster.this[0].client_authentication[0].sasl[0].scram
      && aws_msk_cluster.this[0].encryption_info[0].encryption_in_transit[0].client_broker == "TLS"
      && aws_msk_cluster.this[0].encryption_info[0].encryption_in_transit[0].in_cluster
    )
    error_message = "Somebody gets in without a login, or it can be read on the way."
  }
  assert {
    condition = jsonencode([for s in data.aws_iam_policy_document.kafka_secret[0].statement : { who = flatten([for p in s.principals : p.identifiers]), may = s.actions }]) == jsonencode([
      { who = ["kafka.amazonaws.com"], may = ["secretsmanager:getSecretValue"] }
    ])
    error_message = "Somebody else can read the password."
  }
}

run "events_are_gone_after_a_month" {
  assert {
    condition = jsondecode(aws_msk_topic.board_events[0].configs) == {
      "cleanup.policy" = "delete", "retention.ms" = "2592000000", "segment.ms" = "86400000", "retention.bytes" = "4294967296", "min.insync.replicas" = "1"
    }
    error_message = "ADR 048 says 30 days and one more, and the privacy page has to say the same."
  }
  # All partitions are on every broker, and each can be one file of 1 GiB over its limit
  assert {
    condition = (
      aws_msk_topic.board_events[0].partition_count * (tonumber(jsondecode(aws_msk_topic.board_events[0].configs)["retention.bytes"]) / pow(1024, 3) + 1)
      < aws_msk_cluster.this[0].broker_node_group_info[0].storage_info[0].ebs_storage_info[0].volume_size
    )
    error_message = "The disk can fill up, and then Kafka stops."
  }
}

run "one_broker_in_each_zone" {
  variables {
    zone_count = 3
  }
  assert {
    condition = (
      aws_msk_cluster.this[0].number_of_broker_nodes == 3 && aws_msk_topic.board_events[0].replication_factor == 3
      && jsondecode(aws_msk_topic.board_events[0].configs)["min.insync.replicas"] == "2"
    )
    error_message = "When one zone fails, Kafka takes no events."
  }
}

run "settings_have_the_names_that_the_server_reads" {
  assert {
    condition = output.kafka == {
      KAFKA_BROKERS  = "b-1.made-up.kafka.ap-south-1.amazonaws.com:9096,b-2.made-up.kafka.ap-south-1.amazonaws.com:9096"
      KAFKA_USERNAME = "quickdraw"
      secret_name    = "AmazonMSK_quickdraw-production"
    }
    error_message = "See apps/ws-backend/.env.example. And MSK takes no secret with another beginning."
  }
  assert {
    condition     = length(aws_msk_cluster.this[0].cluster_name) <= 64
    error_message = "AWS refuses a name that is this long."
  }
}

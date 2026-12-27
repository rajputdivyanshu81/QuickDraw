# Runs without an AWS account: every AWS answer is made up. terraform test

mock_provider "aws" {
  source = "../../testing"
}

variables {
  aws_account_id            = "123456789012"
  cluster_admin_arns        = ["arn:aws:iam::123456789012:user/owner"]
  cluster_api_allowed_cidrs = ["203.0.113.7/32"]
}

run "lean_is_the_default" {
  assert {
    condition = module.platform.size == {
      zones = 2, nat_gateways = 1, database_standby = false, database_copies = 0, cache_nodes = 1, rabbitmq_nodes = 0
    }
    error_message = "Without extra settings production must be the cheap version."
  }
  assert {
    condition     = module.platform.kafka == null
    error_message = "Kafka is on, and nobody turned it on."
  }
  assert {
    condition     = module.platform.safety.protected && !module.platform.safety.last_backup_skipped && !module.platform.safety.full_buckets_deleted
    error_message = "Production could be deleted by accident."
  }
  assert {
    condition     = module.platform.safety.secret_names_kept >= 7 && module.platform.safety.backup_vaults == 1
    error_message = "Deleted secrets or backups could not be brought back."
  }
}

run "versions_stay_as_they_are" {
  assert {
    condition     = module.platform.versions == { kubernetes = "1.36", postgresql = "17" }
    error_message = "Another version by default. That changes what is already running."
  }
}

run "versions_can_be_chosen" {
  variables {
    kubernetes_version     = "1.35"
    database_major_version = "16"
  }
  assert {
    condition     = module.platform.versions == { kubernetes = "1.35", postgresql = "16" }
    error_message = "A version does not reach the module."
  }
}

run "a_read_replica_can_be_turned_on" {
  variables {
    database = { instance_class = "db.t4g.medium", read_replica_count = 1 }
  }
  assert {
    condition     = module.platform.size.database_copies == 1 && length(module.platform.database.replica_hosts) == 1
    error_message = "The setting does not reach the module."
  }
}

# The list of settings is written down here and in the module. Both have to know the same ones.
run "emails_and_reminders_can_be_turned_on" {
  variables {
    messaging = { ses_domain = "mail.example.com", api_hostname = "api.example.com", reminders = true, rabbitmq = true, alarm_email = "owner@example.com" }
  }
  assert {
    condition = (
      module.platform.size.rabbitmq_nodes == 1 && length(module.platform.email_dns) == 3
      && contains(keys(module.platform.app_settings.http-backend), "EMAIL_EVENTS_TOPIC_ARN") && contains(keys(module.platform.app_settings.worker), "REMINDER_QUEUE_URL")
    )
    error_message = "A setting does not reach the module."
  }
}

run "kafka_can_be_turned_on" {
  variables {
    kafka = { enabled = true }
  }
  assert {
    condition     = module.platform.kafka.KAFKA_USERNAME == "quickdraw"
    error_message = "The setting does not reach the module."
  }
}

# Runs without an AWS account: every AWS answer is made up. terraform test

mock_provider "aws" {
  source = "../../testing"
}

variables {
  aws_account_id            = "123456789012"
  cluster_admin_arns        = ["arn:aws:iam::123456789012:user/owner"]
  cluster_api_allowed_cidrs = ["203.0.113.7/32"]
}

run "staging_can_be_destroyed" {
  assert {
    condition     = !module.platform.safety.protected
    error_message = "The database refuses to be deleted."
  }
  assert {
    condition     = module.platform.safety.last_backup_skipped && module.platform.safety.old_backups_deleted
    error_message = "Backups would stay and cost money."
  }
  assert {
    condition     = module.platform.safety.full_buckets_deleted
    error_message = "A bucket with files in it would stop the delete."
  }
  assert {
    condition     = module.platform.safety.secret_names_kept == 0
    error_message = "The next staging could not use the same secret names."
  }
  assert {
    condition     = module.platform.safety.backup_vaults == 0
    error_message = "Staging does not need a backup vault."
  }
}

run "staging_is_small" {
  assert {
    condition = module.platform.size == {
      zones = 2, nat_gateways = 1, database_standby = false, database_copies = 0, cache_nodes = 1, rabbitmq_nodes = 0
    }
    error_message = "Staging got bigger. Check the cost table before you change this."
  }
  assert {
    condition     = module.platform.kafka == null
    error_message = "Kafka is on, and nobody turned it on."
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

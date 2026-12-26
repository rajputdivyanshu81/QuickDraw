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
      zones = 2, nat_gateways = 1, database_standby = false, database_copies = 0, cache_nodes = 1
    }
    error_message = "Without extra settings production must be the cheap version."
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

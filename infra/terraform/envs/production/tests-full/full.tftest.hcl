# Runs without an AWS account: every AWS answer is made up.
# terraform test -test-directory=tests-full -var-file=full.tfvars

mock_provider "aws" {
  source = "../../testing"
}

variables {
  aws_account_id            = "123456789012"
  cluster_admin_arns        = ["arn:aws:iam::123456789012:user/owner"]
  cluster_api_allowed_cidrs = ["203.0.113.7/32"]
}

run "full_survives_a_zone" {
  assert {
    condition = module.platform.size == {
      zones = 3, nat_gateways = 3, database_standby = true, database_copies = 0, cache_nodes = 2, rabbitmq_nodes = 0
    }
    error_message = "Something has no standby."
  }
  assert {
    condition     = module.platform.safety.backup_vaults == 2
    error_message = "There is no copy in the second region."
  }
}

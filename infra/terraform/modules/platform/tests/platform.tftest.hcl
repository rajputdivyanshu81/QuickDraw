# Runs without an AWS account: every AWS answer is made up. terraform test

mock_provider "aws" {
  source = "../../testing"
}

variables {
  environment               = "staging"
  aws_account_id            = "123456789012"
  region                    = "ap-south-1"
  disposable                = true
  deletion_protection       = false
  vpc_cidr                  = "10.30.0.0/16"
  zone_count                = 2
  cluster_admin_arns        = ["arn:aws:iam::123456789012:user/owner"]
  cluster_api_allowed_cidrs = ["203.0.113.7/32"]
  system_nodes              = { instance_types = ["t4g.medium"], count = 2 }
  database                  = { instance_class = "db.t4g.micro" }
  cache                     = { node_type = "cache.t4g.micro" }
  daily_backup              = { enabled = false }
}

run "nothing_is_public" {
  assert {
    condition     = !aws_db_instance.this.publicly_accessible
    error_message = "The database has a public address."
  }
  assert {
    condition = alltrue([
      for rule in [aws_vpc_security_group_ingress_rule.database, aws_vpc_security_group_ingress_rule.cache] :
      rule.referenced_security_group_id == module.eks.node_security_group_id && rule.cidr_ipv4 == null
    ])
    error_message = "Not only the nodes reach the database or the cache."
  }
  assert {
    condition     = alltrue([for block in aws_s3_bucket_public_access_block.observability : block.block_public_acls && block.block_public_policy && block.ignore_public_acls && block.restrict_public_buckets])
    error_message = "A bucket could become public."
  }
}

run "everything_is_encrypted" {
  assert {
    condition     = aws_db_instance.this.storage_encrypted && contains([for p in aws_db_parameter_group.this.parameter : "${p.name}=${p.value}"], "rds.force_ssl=1")
    error_message = "The database accepts connections without encryption."
  }
  assert {
    condition     = aws_elasticache_replication_group.this.transit_encryption_enabled && aws_elasticache_replication_group.this.transit_encryption_mode == "required"
    error_message = "The cache accepts connections without encryption."
  }
}

run "no_surprise_prices" {
  assert {
    condition     = aws_db_instance.this.engine_lifecycle_support == "open-source-rds-extended-support-disabled"
    error_message = "An old PostgreSQL would cost extra."
  }
}

run "names_agreed_with_helm" {
  assert {
    condition = toset([for secret in aws_secretsmanager_secret.app : secret.name]) == toset([
      for app in ["http-backend", "ws-backend", "ai-interviewer-agent", "pgbouncer", "migrations", "gateway", "monitoring"] : "quickdraw/staging/${app}"
    ])
    error_message = "infra/helm and infra/argocd look for these secrets."
  }
  assert {
    condition = toset([for role in aws_iam_role.app : role.name]) == toset([
      for app in ["http-backend", "ws-backend", "ai-interviewer-agent", "pgbouncer", "migrations", "gateway", "monitoring"] : "quickdraw-staging-${app}"
    ])
    error_message = "infra/helm and infra/argocd look for these roles."
  }
}

run "network_rules_are_followed" {
  assert {
    condition     = jsondecode(module.eks.cluster_addons["vpc-cni"].configuration_values).enableNetworkPolicy == "true"
    error_message = "The network rules of infra/helm do nothing, and Kubernetes does not say so. It has to be a text."
  }
}

# RDS cannot make read replicas of a PostgreSQL whose password it keeps itself
run "read_replicas_change_who_keeps_the_password" {
  variables {
    database = { instance_class = "db.t4g.medium", read_replica_count = 1 }
  }
  assert {
    condition     = length(aws_db_instance.replica) == 1 && aws_db_instance.this.manage_master_user_password == null && length(aws_secretsmanager_secret_version.database_admin) == 1
    error_message = "The replica cannot be made."
  }
}

# The chart reaches the copy like the database itself: the same doors, and an address that the output names
run "a_read_replica_is_as_closed_as_the_database" {
  variables {
    database = { instance_class = "db.t4g.medium", read_replica_count = 1 }
  }
  assert {
    condition = (
      !aws_db_instance.replica[0].publicly_accessible && aws_db_instance.replica[0].storage_encrypted
      && aws_db_instance.replica[0].vpc_security_group_ids == toset([aws_security_group.database.id])
      && aws_db_instance.replica[0].parameter_group_name == aws_db_parameter_group.this.name
    )
    error_message = "The copy is open to more than the nodes, or takes connections without encryption."
  }
  assert {
    condition     = output.database.replica_hosts[0] == aws_db_instance.replica[0].address
    error_message = "Nobody finds the address for database.copyHost in infra/helm/quickdraw."
  }
}

run "never_open_to_the_world" {
  command = plan
  variables {
    cluster_api_allowed_cidrs = ["0.0.0.0/0"]
  }
  expect_failures = [var.cluster_api_allowed_cidrs]
}

run "never_the_root_user" {
  command = plan
  variables {
    cluster_admin_arns = ["arn:aws:iam::123456789012:root"]
  }
  expect_failures = [var.cluster_admin_arns]
}

run "at_least_seven_days_of_backups" {
  command = plan
  variables {
    database = { instance_class = "db.t4g.micro", backup_days = 1 }
  }
  expect_failures = [var.database]
}

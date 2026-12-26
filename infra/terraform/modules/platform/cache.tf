# Valkey is the open successor of Redis: the apps notice no difference, and it costs a fifth less.
# Nothing here is the only copy of anything, so there are no backups.

# Made new on each run and never stored. AWS gets it only when password_version changes. If a run stops between the
# cache and the secret, raise password_version and apply again.
ephemeral "random_password" "redis" {
  length  = 64
  special = false # it becomes a part of a web address
}

resource "aws_security_group" "cache" {
  name        = "${local.name}-cache"
  description = "Valkey: only from the nodes"
  vpc_id      = module.vpc.vpc_id
  tags        = { Name = "${local.name}-cache" }
}

resource "aws_vpc_security_group_ingress_rule" "cache" {
  security_group_id            = aws_security_group.cache.id
  description                  = "Pods"
  referenced_security_group_id = module.eks.node_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 6379
  to_port                      = 6379
}

resource "aws_elasticache_subnet_group" "this" {
  name       = local.name
  subnet_ids = module.vpc.intra_subnets
}

resource "aws_elasticache_replication_group" "this" {
  replication_group_id = local.name
  description          = "Live messages between the servers of QuickDraw"

  engine         = "valkey"
  engine_version = var.cache.engine_version
  # Not split over several shards: the apps connect with new Redis(url), which cannot follow that
  parameter_group_name = "default.valkey${split(".", var.cache.engine_version)[0]}"
  node_type            = var.cache.node_type
  port                 = 6379

  num_cache_clusters         = var.cache.multi_az ? 2 : 1
  automatic_failover_enabled = var.cache.multi_az
  multi_az_enabled           = var.cache.multi_az

  subnet_group_name  = aws_elasticache_subnet_group.this.name
  security_group_ids = [aws_security_group.cache.id]

  transit_encryption_enabled = true
  transit_encryption_mode    = "required"
  at_rest_encryption_enabled = true
  kms_key_id                 = aws_kms_key.data.arn

  auth_token_wo              = ephemeral.random_password.redis.result
  auth_token_wo_version      = var.cache.password_version
  auth_token_update_strategy = "SET" # the old password stops working

  snapshot_retention_limit   = 0
  auto_minor_version_upgrade = true
  maintenance_window         = "sun:22:30-sun:23:30" # Monday 4:00 in India
  apply_immediately          = var.disposable
}

resource "aws_secretsmanager_secret_version" "redis" {
  secret_id = aws_secretsmanager_secret.redis.id
  secret_string_wo = jsonencode({
    REDIS_URL = "rediss://:${ephemeral.random_password.redis.result}@${aws_elasticache_replication_group.this.primary_endpoint_address}:6379"
  })
  secret_string_wo_version = var.cache.password_version
}

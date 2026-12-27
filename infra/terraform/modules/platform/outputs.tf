# Everything that the Helm side needs. No secrets in here.

output "cluster_name" {
  value = module.eks.cluster_name
}

output "cluster_endpoint" {
  value = module.eks.cluster_endpoint
}

output "account_id" {
  value = var.aws_account_id
}

output "region" {
  value = var.region
}

output "vpc_id" {
  value = module.vpc.vpc_id
}

output "data_subnet_cidrs" {
  description = "Where the database, the cache, RabbitMQ and Kafka live: databaseCidrs, redisCidrs, rabbitmqCidrs and kafkaCidrs under network in the chart."
  value       = module.vpc.intra_subnets_cidr_blocks
}

output "tags" {
  description = "For the nodes of Karpenter and for load balancers, so that they can be found and counted."
  value       = local.tags
}

output "karpenter" {
  value = {
    queue_name     = module.karpenter.queue_name
    node_role_name = module.karpenter.node_iam_role_name
    discovery_tag  = { "karpenter.sh/discovery" = local.name }
  }
}

output "app_role_arns" {
  description = "Only to look at: infra/argocd makes these from the number of the account."
  value       = { for app, role in aws_iam_role.app : app => role.arn }
}

output "platform_role_arns" {
  description = "Only to look at: Pod Identity links them already, so no annotation is needed."
  value = {
    aws-load-balancer-controller = module.pod_identity_load_balancer.iam_role_arn
    ebs-csi                      = module.pod_identity_ebs_csi.iam_role_arn
    karpenter                    = module.karpenter.iam_role_arn
    loki                         = module.pod_identity_observability["loki"].iam_role_arn
    tempo                        = module.pod_identity_observability["tempo"].iam_role_arn
    apps                         = { for app, role in module.pod_identity_apps : app => role.iam_role_arn }
  }
}

output "observability_buckets" {
  value = { for key, bucket in aws_s3_bucket.observability : key => bucket.id }
}

output "secret_names" {
  value = merge(
    { for app, secret in aws_secretsmanager_secret.app : app => secret.name },
    { redis = aws_secretsmanager_secret.redis.name },
    { for secret in aws_secretsmanager_secret.rabbitmq : "rabbitmq" => secret.name },
  )
}

output "app_settings" {
  description = "For the secrets of http-backend and worker (or config in the chart), once you want to use these parts. Empty: turned off."
  value = {
    http-backend = merge(local.ses_settings, { for topic in aws_sns_topic.email_events : "EMAIL_EVENTS_TOPIC_ARN" => topic.arn }, local.reminders ? {
      AWS_REGION              = var.region
      REMINDER_SCHEDULE_GROUP = aws_scheduler_schedule_group.reminders[0].name
      REMINDER_QUEUE_ARN      = aws_sqs_queue.reminders[0].arn
      REMINDER_DEAD_QUEUE_ARN = aws_sqs_queue.dead["scheduler"].arn
      REMINDER_ROLE_ARN       = aws_iam_role.scheduler[0].arn
    } : {})
    worker = local.worker ? merge(local.ses_settings, local.reminders ? {
      AWS_REGION         = var.region
      REMINDER_QUEUE_URL = aws_sqs_queue.reminders[0].url
    } : {}) : {}
  }
}

output "kafka" {
  description = "For ws-backend, once you want to use it. The password is in this secret. null: turned off."
  value = var.kafka.enabled ? {
    KAFKA_BROKERS  = aws_msk_cluster.this[0].bootstrap_brokers_sasl_scram
    KAFKA_USERNAME = local.kafka_username
    secret_name    = aws_secretsmanager_secret.kafka[0].name
  } : null
}

output "email_dns" {
  description = "email_dns of this environment in cloudflare/terraform.tfvars. SES sends nothing before these three records are there."
  value       = { for token in flatten(aws_sesv2_email_identity.this[*].dkim_signing_attributes[*].tokens) : "${token}._domainkey.${var.messaging.ses_domain}" => "${token}.dkim.amazonses.com" }
}

output "database" {
  value = {
    host             = aws_db_instance.this.address
    name             = aws_db_instance.this.db_name
    admin_secret_arn = local.rds_keeps_password ? try(aws_db_instance.this.master_user_secret[0].secret_arn, null) : aws_secretsmanager_secret.database_admin[0].arn
    replica_hosts    = aws_db_instance.replica[*].address
  }
}

output "redis_host" {
  value = aws_elasticache_replication_group.this.primary_endpoint_address
}

output "safety" {
  description = "What would happen on terraform destroy, read from the things themselves. The tests look at it."
  value = {
    protected            = aws_db_instance.this.deletion_protection
    last_backup_skipped  = aws_db_instance.this.skip_final_snapshot
    old_backups_deleted  = aws_db_instance.this.delete_automated_backups
    full_buckets_deleted = alltrue([for bucket in aws_s3_bucket.observability : bucket.force_destroy])
    secret_names_kept    = max([for secret in aws_secretsmanager_secret.app : secret.recovery_window_in_days]...)
    backup_vaults        = length(aws_backup_vault.this) + length(aws_backup_vault.copy)
  }
}

output "versions" {
  value = {
    kubernetes = module.eks.cluster_version
    postgresql = aws_db_instance.this.engine_version
  }
}

output "size" {
  description = "What costs the most."
  value = {
    zones            = length(module.vpc.private_subnets)
    nat_gateways     = length(module.vpc.natgw_ids)
    database_standby = aws_db_instance.this.multi_az
    database_copies  = length(aws_db_instance.replica)
    cache_nodes      = aws_elasticache_replication_group.this.num_cache_clusters
    rabbitmq_nodes   = length(aws_mq_broker.this)
  }
}

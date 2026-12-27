locals {
  # RDS can keep the password itself, but then PostgreSQL cannot have read replicas. With replicas we keep it.
  rds_keeps_password = var.database.read_replica_count == 0
}

resource "aws_security_group" "database" {
  name        = "${local.name}-database"
  description = "PostgreSQL: only from the nodes"
  vpc_id      = module.vpc.vpc_id
  tags        = { Name = "${local.name}-database" }
}

resource "aws_vpc_security_group_ingress_rule" "database" {
  security_group_id            = aws_security_group.database.id
  description                  = "Pods"
  referenced_security_group_id = module.eks.node_security_group_id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}

resource "aws_db_subnet_group" "this" {
  name       = local.name
  subnet_ids = module.vpc.intra_subnets
}

resource "aws_db_parameter_group" "this" {
  name_prefix = "${local.name}-"
  family      = "postgres${var.database.major_version}"

  # Refuses connections that are not encrypted
  parameter {
    name  = "rds.force_ssl"
    value = "1"
  }

  lifecycle {
    create_before_destroy = true
  }
}

# Each last backup needs a name of its own
resource "random_id" "final_snapshot" {
  byte_length = 4
}

ephemeral "random_password" "database" {
  length  = 48
  special = false
}

resource "aws_db_instance" "this" {
  identifier     = local.name
  engine         = "postgres"
  engine_version = var.database.major_version # AWS picks the newest small version and keeps it up to date
  instance_class = var.database.instance_class
  db_name        = "quickdraw"

  # This account is for administration. The apps get their own, see the README: RDS changes this password every week.
  username                      = "quickdraw_admin"
  manage_master_user_password   = local.rds_keeps_password ? true : null
  master_user_secret_kms_key_id = local.rds_keeps_password ? aws_kms_key.data.arn : null
  password_wo                   = local.rds_keeps_password ? null : ephemeral.random_password.database.result
  password_wo_version           = local.rds_keeps_password ? null : var.database.password_version

  storage_type          = "gp3"
  allocated_storage     = var.database.storage_gib
  max_allocated_storage = var.database.max_storage_gib # grows by itself, but not without end
  storage_encrypted     = true
  kms_key_id            = aws_kms_key.data.arn

  multi_az               = var.database.multi_az
  publicly_accessible    = false
  db_subnet_group_name   = aws_db_subnet_group.this.name
  vpc_security_group_ids = [aws_security_group.database.id]
  parameter_group_name   = aws_db_parameter_group.this.name

  # Also allows going back to any second of these days
  backup_retention_period  = var.database.backup_days
  backup_window            = "20:00-21:00" # 1:30 at night in India
  maintenance_window       = "sun:21:30-sun:22:30"
  copy_tags_to_snapshot    = true
  delete_automated_backups = var.disposable

  auto_minor_version_upgrade = true
  # Refuses the paid support for versions that are too old. AWS updates the database instead.
  engine_lifecycle_support = "open-source-rds-extended-support-disabled"

  deletion_protection       = var.deletion_protection
  skip_final_snapshot       = var.disposable
  final_snapshot_identifier = var.disposable ? null : "${local.name}-final-${random_id.final_snapshot.hex}"
  apply_immediately         = var.disposable
}

resource "aws_db_instance" "replica" {
  count = var.database.read_replica_count

  identifier          = "${local.name}-replica-${count.index + 1}"
  replicate_source_db = aws_db_instance.this.identifier
  instance_class      = var.database.instance_class

  storage_type          = "gp3"
  max_allocated_storage = var.database.max_storage_gib
  storage_encrypted     = true

  publicly_accessible    = false
  vpc_security_group_ids = [aws_security_group.database.id]
  parameter_group_name   = aws_db_parameter_group.this.name

  auto_minor_version_upgrade = true
  engine_lifecycle_support   = "open-source-rds-extended-support-disabled"
  deletion_protection        = var.deletion_protection
  skip_final_snapshot        = true # a copy needs no last backup
  apply_immediately          = var.disposable
}

# Only with read replicas, see above
resource "aws_secretsmanager_secret" "database_admin" {
  count                   = local.rds_keeps_password ? 0 : 1
  name                    = "quickdraw/${var.environment}/database-admin"
  description             = "The database admin. Not for the apps."
  kms_key_id              = aws_kms_key.data.arn
  recovery_window_in_days = var.disposable ? 0 : 14
}

resource "aws_secretsmanager_secret_version" "database_admin" {
  count     = local.rds_keeps_password ? 0 : 1
  secret_id = aws_secretsmanager_secret.database_admin[0].id
  secret_string_wo = jsonencode({
    username = aws_db_instance.this.username
    password = ephemeral.random_password.database.result
  })
  secret_string_wo_version = var.database.password_version
}

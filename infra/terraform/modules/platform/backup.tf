# A copy of the database each day, in a safe place of its own, and one more in another region if you want.
# RDS deletes its own backups together with the database. These stay.

locals {
  backup = var.daily_backup.enabled ? 1 : 0
  copy   = var.daily_backup.enabled && var.daily_backup.copy_region != null ? 1 : 0
}

resource "aws_backup_vault" "this" {
  count         = local.backup
  name          = local.name
  kms_key_arn   = aws_kms_key.data.arn
  force_destroy = var.disposable
}

# A key works only in its own region, so the copy needs another. 1 USD a month.
resource "aws_kms_key" "backup_copy" {
  count                   = local.copy
  region                  = var.daily_backup.copy_region
  description             = "Copies of the backups of ${local.name}"
  enable_key_rotation     = true
  deletion_window_in_days = local.key_deletion_days
}

resource "aws_backup_vault" "copy" {
  count         = local.copy
  region        = var.daily_backup.copy_region
  name          = "${local.name}-copy"
  kms_key_arn   = aws_kms_key.backup_copy[0].arn
  force_destroy = var.disposable
}

data "aws_iam_policy_document" "backup_trust" {
  count = local.backup
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["backup.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "aws:SourceAccount"
      values   = [var.aws_account_id]
    }
  }
}

resource "aws_iam_role" "backup" {
  count              = local.backup
  name               = "${local.name}-backup"
  assume_role_policy = data.aws_iam_policy_document.backup_trust[0].json
}

resource "aws_iam_role_policy_attachment" "backup" {
  count      = local.backup
  role       = aws_iam_role.backup[0].name
  policy_arn = "arn:aws:iam::aws:policy/service-role/AWSBackupServiceRolePolicyForBackup"
}

resource "aws_backup_plan" "this" {
  count = local.backup
  name  = local.name

  rule {
    rule_name         = "daily"
    target_vault_name = aws_backup_vault.this[0].name
    schedule          = "cron(0 0 * * ? *)" # UTC. Hours away from the backup and the maintenance of RDS.
    start_window      = 60
    completion_window = 240

    lifecycle {
      delete_after = var.daily_backup.days
    }

    dynamic "copy_action" {
      for_each = aws_backup_vault.copy
      content {
        destination_vault_arn = copy_action.value.arn
        lifecycle {
          delete_after = var.daily_backup.copy_days
        }
      }
    }
  }
}

resource "aws_backup_selection" "database" {
  count        = local.backup
  name         = "database"
  plan_id      = aws_backup_plan.this[0].id
  iam_role_arn = aws_iam_role.backup[0].arn
  resources    = [aws_db_instance.this.arn]
}

# One key for the database, the cache and the secrets. 1 USD a month.
resource "aws_kms_key" "data" {
  description             = "Database, cache and secrets of ${local.name}"
  enable_key_rotation     = true
  deletion_window_in_days = local.key_deletion_days
}

resource "aws_kms_alias" "data" {
  name          = "alias/${local.name}-data"
  target_key_id = aws_kms_key.data.key_id
}

# ---- Files of Loki (logs) and Tempo (traces) ----

resource "aws_s3_bucket" "observability" {
  for_each      = toset(["loki", "tempo"])
  bucket        = "${local.name}-${each.key}-${var.aws_account_id}"
  force_destroy = var.disposable
}

resource "aws_s3_bucket_public_access_block" "observability" {
  for_each                = aws_s3_bucket.observability
  bucket                  = each.value.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Not our own key: Loki and Tempo ask for it so often that this would cost money
#trivy:ignore:AWS-0132
resource "aws_s3_bucket_server_side_encryption_configuration" "observability" {
  for_each = aws_s3_bucket.observability
  bucket   = each.value.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

resource "aws_s3_bucket_lifecycle_configuration" "observability" {
  for_each = aws_s3_bucket.observability
  bucket   = each.value.id
  rule {
    id     = "expire"
    status = "Enabled"
    filter {}
    expiration {
      days = var.observability_days
    }
    abort_incomplete_multipart_upload {
      days_after_initiation = 1
    }
  }
}

data "aws_iam_policy_document" "observability" {
  for_each = aws_s3_bucket.observability
  statement {
    sid       = "OnlyEncryptedConnections"
    effect    = "Deny"
    actions   = ["s3:*"]
    resources = [each.value.arn, "${each.value.arn}/*"]
    principals {
      type        = "*"
      identifiers = ["*"]
    }
    condition {
      test     = "Bool"
      variable = "aws:SecureTransport"
      values   = ["false"]
    }
  }
}

resource "aws_s3_bucket_policy" "observability" {
  for_each   = aws_s3_bucket.observability
  bucket     = each.value.id
  policy     = data.aws_iam_policy_document.observability[each.key].json
  depends_on = [aws_s3_bucket_public_access_block.observability]
}

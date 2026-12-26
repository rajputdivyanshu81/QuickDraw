# An empty box for the settings of each app, and a role that may open only this one box. You fill them in by hand
# (see the README), so no value is ever in the state of Terraform.
#
# External Secrets logs in with the role of the app whose settings it fetches. So a mistake in one app cannot show
# the settings of another. These roles may do nothing else. What the servers themselves may do at AWS (send emails,
# take reminders) is in messaging.tf, with other roles.

locals {
  apps = merge({
    http-backend         = { namespace = "quickdraw", service_account = "http-backend" }
    ws-backend           = { namespace = "quickdraw", service_account = "ws-backend" }
    ai-interviewer-agent = { namespace = "quickdraw", service_account = "ai-interviewer-agent" }
    pgbouncer            = { namespace = "quickdraw", service_account = "pgbouncer" }
    migrations           = { namespace = "quickdraw", service_account = "migrations" }
    gateway              = { namespace = "envoy-gateway-system", service_account = "gateway-secrets" }
    monitoring           = { namespace = "monitoring", service_account = "monitoring-secrets" }
    }, local.worker ? {
    worker = { namespace = "quickdraw", service_account = "worker" }
  } : {})
}

resource "aws_secretsmanager_secret" "app" {
  for_each = local.apps

  name        = "quickdraw/${var.environment}/${each.key}"
  description = "Settings of ${each.key}. Filled in by hand."
  kms_key_id  = aws_kms_key.data.arn
  # AWS keeps the name of a deleted secret for that long. With 0 the next staging can use it again at once.
  recovery_window_in_days = var.disposable ? 0 : 14
}

data "aws_iam_policy_document" "app_trust" {
  for_each = local.apps

  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [module.eks.oidc_provider_arn]
    }
    condition {
      test     = "StringEquals"
      variable = "${module.eks.oidc_provider}:sub"
      values   = ["system:serviceaccount:${each.value.namespace}:${each.value.service_account}"]
    }
    condition {
      test     = "StringEquals"
      variable = "${module.eks.oidc_provider}:aud"
      values   = ["sts.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "app" {
  for_each           = local.apps
  name               = "${local.name}-${each.key}"
  assume_role_policy = data.aws_iam_policy_document.app_trust[each.key].json
}

data "aws_iam_policy_document" "app" {
  for_each = local.apps

  statement {
    sid       = "ReadOwnSettings"
    actions   = ["secretsmanager:GetSecretValue", "secretsmanager:DescribeSecret"]
    resources = [aws_secretsmanager_secret.app[each.key].arn]
  }
  statement {
    sid       = "OpenThem"
    actions   = ["kms:Decrypt"]
    resources = [aws_kms_key.data.arn]
    # Not for the database or anything else that uses the same key
    condition {
      test     = "StringEquals"
      variable = "kms:ViaService"
      values   = ["secretsmanager.${var.region}.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "app" {
  for_each = local.apps
  name     = "own-settings"
  role     = aws_iam_role.app[each.key].id
  policy   = data.aws_iam_policy_document.app[each.key].json
}

# This one Terraform fills in, because it makes the password. No app may read it: you copy it.
resource "aws_secretsmanager_secret" "redis" {
  name                    = "quickdraw/${var.environment}/redis"
  description             = "REDIS_URL, written by Terraform. Copy it into http-backend and ws-backend."
  kms_key_id              = aws_kms_key.data.arn
  recovery_window_in_days = var.disposable ? 0 : 14
}

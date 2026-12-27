# GitHub Actions logs in with a short pass from GitHub, so no AWS key is ever stored there.

locals {
  repo_name = split("/", var.github_repository)
  # GitHub writes the same repository in two ways. Ours uses the first today, and the second after a rename.
  repo_subjects = [
    "repo:${var.github_repository}",
    "repo:${local.repo_name[0]}@${var.github_ids.owner}/${local.repo_name[1]}@${var.github_ids.repository}",
  ]
  push_subjects = [for pair in setproduct(local.repo_subjects, var.image_push_from) : join(":", pair)]
  plan_subjects = [for pair in setproduct(local.repo_subjects, var.plan_from) : join(":", pair)]
}

resource "aws_iam_openid_connect_provider" "github" {
  count          = var.github_login_exists ? 0 : 1
  url            = "https://token.actions.githubusercontent.com"
  client_id_list = ["sts.amazonaws.com"]
}

data "aws_iam_policy_document" "github_trust" {
  for_each = { push = local.push_subjects, plan = local.plan_subjects }

  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = ["arn:aws:iam::${var.aws_account_id}:oidc-provider/token.actions.githubusercontent.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # StringEquals and not StringLike: a * here would open the role to other branches
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = each.value
    }
  }
}

# ---- 1. May push images, and nothing else ----

# .github/workflows/publish-images.yml asks for it by this name
resource "aws_iam_role" "image_push" {
  name                 = "quickdraw-github-image-push"
  assume_role_policy   = data.aws_iam_policy_document.github_trust["push"].json
  max_session_duration = 3600
}

data "aws_iam_policy_document" "image_push" {
  statement {
    sid       = "Login"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"] # AWS allows no narrower choice for this one
  }
  statement {
    sid = "PushToOurRepositories"
    actions = [
      "ecr:BatchCheckLayerAvailability",
      "ecr:BatchGetImage",
      "ecr:CompleteLayerUpload",
      "ecr:DescribeImages",
      "ecr:GetDownloadUrlForLayer",
      "ecr:InitiateLayerUpload",
      "ecr:PutImage",
      "ecr:UploadLayerPart",
    ]
    resources = [for repository in aws_ecr_repository.app : repository.arn]
  }
}

resource "aws_iam_role_policy" "image_push" {
  name   = "push-images"
  role   = aws_iam_role.image_push.id
  policy = data.aws_iam_policy_document.image_push.json
}

# ---- 2. May look, for terraform plan ----
# It cannot write the lock file, so run: terraform plan -lock=false

resource "aws_iam_role" "plan" {
  name                 = "quickdraw-github-plan"
  assume_role_policy   = data.aws_iam_policy_document.github_trust["plan"].json
  max_session_duration = 3600
}

resource "aws_iam_role_policy_attachment" "plan_read" {
  role       = aws_iam_role.plan.name
  policy_arn = "arn:aws:iam::aws:policy/ReadOnlyAccess"
}

# ReadOnlyAccess may read far more than a plan needs. A deny always wins over it.
data "aws_iam_policy_document" "plan_deny" {
  statement {
    sid    = "NoSecretsAndNoPrivateData"
    effect = "Deny"
    actions = [
      "secretsmanager:GetSecretValue",
      "secretsmanager:BatchGetSecretValue",
      "ssm:GetParameterHistory",
      "kms:Decrypt",
      "sqs:ReceiveMessage",
      "logs:GetLogEvents",
      "logs:FilterLogEvents",
      "logs:StartQuery",
    ]
    resources = ["*"]
  }
  statement {
    # Not the state of cloudflare: the secret of Turnstile is in it. The password of RabbitMQ is in the state of an
    # environment that has it. A plan needs that state, and the password is of no use outside of the network.
    sid           = "NoFilesExceptTheStateOfAws"
    effect        = "Deny"
    actions       = ["s3:GetObject", "s3:GetObjectVersion"]
    not_resources = [for part in ["bootstrap", "staging", "production", "code-runner"] : "${aws_s3_bucket.state.arn}/${part}/*"]
  }
}

resource "aws_iam_role_policy" "plan_deny" {
  name   = "no-private-data"
  role   = aws_iam_role.plan.id
  policy = data.aws_iam_policy_document.plan_deny.json
}

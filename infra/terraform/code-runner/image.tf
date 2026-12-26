# The image of the MicroVMs is made from our container image (quickdraw/code-runner in ECR, see bootstrap).
#
# Terraform only prepares it, and ../scripts/runner-image.sh makes it. The provider (6.75) has aws_lambdamicrovms_image,
# but without the hooks, the memory and the log settings, and an update without them turns them off. When
# https://github.com/hashicorp/terraform-provider-aws/pull/49822 is in a release, use that and delete the script.

locals {
  image_arn = "arn:aws:lambda:${local.region}:${var.aws_account_id}:microvm-image:${local.name}"

  # Each update has to name everything, or AWS goes back to its own defaults
  image = {
    description  = "Runs one program of a stranger. ${var.runner_digest}"
    baseImageArn = "arn:aws:lambda:${local.region}:aws:microvm-image:al2023-1" # the system around the container, always the newest
    buildRoleArn = aws_iam_role.build.arn
    codeArtifact = { uri = "s3://${aws_s3_bucket.build.id}/${aws_s3_object.dockerfile.key}" }

    cpuConfigurations = [{ architecture = "X86_64" }]
    resources         = [{ minimumMemoryInMiB = 2048 }]
    # Rights inside of the machine only. The runner builds its walls with them.
    additionalOsCapabilities = ["ALL"]

    environmentVariables = { HOOK_PORT = "9000" }
    # AWS takes the picture of the memory when "ready" says yes. The runner says so when its compilers are warm and
    # its walls stand.
    hooks = {
      port              = 9000
      microvmImageHooks = { ready = "ENABLED", readyTimeoutInSeconds = 300, validate = "ENABLED", validateTimeoutInSeconds = 300 }
    }
    logging = { cloudWatch = { logGroup = aws_cloudwatch_log_group.build.name } }
  }
}

resource "aws_s3_bucket" "build" {
  bucket        = "${local.name}-${var.aws_account_id}"
  force_destroy = true # one small file, which Terraform can make again
}

resource "aws_s3_bucket_public_access_block" "build" {
  bucket                  = aws_s3_bucket.build.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# One line of text is in here, and nothing secret. An own key would cost 1 USD a month.
#trivy:ignore:AWS-0132
resource "aws_s3_bucket_server_side_encryption_configuration" "build" {
  bucket = aws_s3_bucket.build.id
  rule {
    apply_server_side_encryption_by_default {
      sse_algorithm = "AES256"
    }
  }
}

data "archive_file" "dockerfile" {
  type        = "zip"
  output_path = "${path.module}/.terraform/build/dockerfile.zip"
  source {
    filename = "Dockerfile"
    content  = "FROM ${var.aws_account_id}.dkr.ecr.${local.region}.amazonaws.com/quickdraw/code-runner@${var.runner_digest}\n"
  }
}

resource "aws_s3_object" "dockerfile" {
  bucket      = aws_s3_bucket.build.id
  key         = "${trimprefix(var.runner_digest, "sha256:")}.zip"
  source      = data.archive_file.dockerfile.output_path
  source_hash = data.archive_file.dockerfile.output_base64sha256
}

# Only of the build. The machines themselves write no log: they have no role for it, and the code is private.
resource "aws_cloudwatch_log_group" "build" {
  name              = "/aws/lambda-microvms/${local.name}"
  retention_in_days = 14
}

data "aws_iam_policy_document" "lambda_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "build" {
  name               = "${local.name}-build"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
}

data "aws_iam_policy_document" "build" {
  statement {
    sid       = "ReadTheDockerfile"
    actions   = ["s3:GetObject"]
    resources = ["${aws_s3_bucket.build.arn}/*"]
  }
  statement {
    sid       = "FetchOurImage"
    actions   = ["ecr:BatchCheckLayerAvailability", "ecr:GetDownloadUrlForLayer", "ecr:BatchGetImage"]
    resources = ["arn:aws:ecr:${local.region}:${var.aws_account_id}:repository/quickdraw/code-runner"]
  }
  statement {
    sid       = "LogInToEcr"
    actions   = ["ecr:GetAuthorizationToken"]
    resources = ["*"] # AWS knows nothing narrower
  }
  statement {
    sid       = "WriteItsLog"
    actions   = ["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"] # the first is in the guide of AWS, although the group is there
    resources = [aws_cloudwatch_log_group.build.arn, "${aws_cloudwatch_log_group.build.arn}:*"]
  }
}

resource "aws_iam_role_policy" "build" {
  name   = "build"
  role   = aws_iam_role.build.id
  policy = data.aws_iam_policy_document.build.json
}

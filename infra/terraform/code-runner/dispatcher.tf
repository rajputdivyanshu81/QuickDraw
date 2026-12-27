# The door: a small function with an address of its own. It checks the secret, starts a machine, and throws it away.
#
# The address has no login of AWS, because the API sends a secret and may be outside of AWS. So anybody can call it, but
# without the secret nothing starts: the function answers 401 after some milliseconds. What that can cost is limited by
# programs_at_once: AWS lets through at most 10 requests a second for each of them, and refuses the rest. With 30, somebody
# who calls day and night costs up to 200 USD a month, nearly all of it for the number of requests. The emails about money
# come long before that. Such a person can also keep our own programs out. programs_at_once = 0 closes the door.
# https://docs.aws.amazon.com/lambda/latest/dg/urls-configuration.html

resource "aws_lambda_function" "dispatcher" {
  function_name = local.name
  role          = aws_iam_role.dispatcher.arn

  runtime       = "nodejs22.x"
  handler       = "with-secret.handler"
  architectures = ["arm64"] # a fifth cheaper. It runs none of the code, so it may differ from the machines.
  memory_size   = 256
  timeout       = 50 # it stops by itself after 43 seconds, and then needs up to 3 to end the machine

  filename         = data.archive_file.dispatcher.output_path
  source_code_hash = data.archive_file.dispatcher.output_base64sha256

  # AWS keeps 100 for all other functions. A new account often has fewer in total, and then this fails: ask for more.
  reserved_concurrent_executions = var.programs_at_once

  # Otherwise Lambda writes some lines for every call, also those of strangers, and that costs more than the calls
  logging_config {
    log_format            = "JSON"
    application_log_level = "WARN"
    system_log_level      = "WARN"
  }

  environment {
    variables = {
      RUNNER_IMAGE_ARN     = local.image_arn
      CLOSED_CONNECTOR_ARN = aws_lambdacore_network_connector.closed.arn
      SECRET_ID            = aws_secretsmanager_secret.dispatcher.arn
      # Changes when the secret does. Then AWS starts the function again, and it reads the new one.
      SECRET_VERSION = var.secret_version
    }
  }

  depends_on = [aws_iam_role_policy.dispatcher, aws_cloudwatch_log_group.dispatcher, aws_secretsmanager_secret_version.dispatcher]
}

resource "aws_lambda_function_url" "dispatcher" {
  function_name      = aws_lambda_function.dispatcher.function_name
  authorization_type = "NONE"
}

data "archive_file" "dispatcher" {
  type        = "zip"
  output_path = "${path.module}/.terraform/build/dispatcher.zip"

  dynamic "source" {
    for_each = setunion(fileset(var.dispatcher_folder, "index.mjs"), fileset(var.dispatcher_folder, "node_modules/**"))
    content {
      filename = source.value
      content  = file("${var.dispatcher_folder}/${source.value}")
    }
  }
  source {
    filename = "with-secret.mjs"
    content  = file("${path.module}/with-secret.mjs")
  }

  lifecycle {
    precondition {
      condition     = fileexists("${var.dispatcher_folder}/index.mjs")
      error_message = "The dispatcher is not packed yet. Run: pnpm --filter code-runner pack:dispatcher"
    }
  }
}

# ---- Its secret ----
# Not as a setting of the function: everybody with the right to look at the account could read it there, and it would
# be in the state of Terraform. Made new on each run, and AWS gets it only when secret_version changes.

ephemeral "random_password" "secret" {
  length  = 48
  special = false
}

resource "aws_secretsmanager_secret" "dispatcher" {
  name                    = "quickdraw/code-runner"
  description             = "CODE_RUNNER_SECRET, written by Terraform. Copy it into http-backend."
  recovery_window_in_days = 0 # a lost one is made again, so AWS does not have to keep the name
}

resource "aws_secretsmanager_secret_version" "dispatcher" {
  secret_id                = aws_secretsmanager_secret.dispatcher.id
  secret_string_wo         = ephemeral.random_password.secret.result
  secret_string_wo_version = var.secret_version
}

# ---- What it may do ----

resource "aws_cloudwatch_log_group" "dispatcher" {
  name              = "/aws/lambda/${local.name}"
  retention_in_days = 14
}

resource "aws_iam_role" "dispatcher" {
  name               = "${local.name}-dispatcher"
  assume_role_policy = data.aws_iam_policy_document.lambda_trust.json
}

data "aws_iam_policy_document" "dispatcher" {
  statement {
    sid       = "OneMachineForEachProgram"
    actions   = ["lambda:RunMicrovm", "lambda:GetMicrovm", "lambda:TerminateMicrovm", "lambda:CreateMicrovmAuthToken"]
    resources = [local.image_arn]
  }
  statement {
    # Needed by RunMicrovm. AWS cannot limit it to a connector. A machine with another one could reach the internet, but
    # it still would have no role, and only the code of the dispatcher chooses.
    # https://docs.aws.amazon.com/service-authorization/latest/reference/list_awslambda.html
    sid       = "GiveItTheClosedNetwork"
    actions   = ["lambda:PassNetworkConnector"]
    resources = ["*"]
  }
  statement {
    sid       = "ReadItsSecret"
    actions   = ["secretsmanager:GetSecretValue"]
    resources = [aws_secretsmanager_secret.dispatcher.arn]
  }
  statement {
    sid       = "WriteItsLog"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.dispatcher.arn}:*"]
  }
}

resource "aws_iam_role_policy" "dispatcher" {
  name   = "dispatcher"
  role   = aws_iam_role.dispatcher.id
  policy = data.aws_iam_policy_document.dispatcher.json
}

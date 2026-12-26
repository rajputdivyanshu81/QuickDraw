# Runs without an AWS account: every AWS answer is made up. terraform test

mock_provider "aws" {
  source = "../testing"
}

override_resource {
  target = aws_iam_role.build
  values = { arn = "arn:aws:iam::123456789012:role/build" }
}

variables {
  aws_account_id    = "123456789012"
  runner_digest     = "sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
  dispatcher_folder = "tests/dispatcher"
}

run "the_network_leads_nowhere" {
  assert {
    condition     = length(aws_security_group.closed.ingress) == 0 && length(aws_security_group.closed.egress) == 0
    error_message = "The firewall lets something through."
  }
  assert {
    condition     = !aws_vpc.closed.enable_dns_support && length(aws_default_route_table.closed.route) == 0 && length(aws_default_network_acl.closed.egress) == 0 && length(aws_default_network_acl.closed.ingress) == 0
    error_message = "A program could talk to somebody, or carry data out in the names that it looks up."
  }
  assert {
    condition = (
      toset(aws_lambdacore_network_connector.closed.configuration[0].vpc_egress_configuration[0].subnet_ids) == toset(aws_subnet.closed[*].id)
      && toset(aws_lambdacore_network_connector.closed.configuration[0].vpc_egress_configuration[0].security_group_ids) == toset([aws_security_group.closed.id])
    )
    error_message = "The connector leads into another network."
  }
}

run "roles_may_do_only_this" {
  assert {
    condition = { for s in data.aws_iam_policy_document.dispatcher.statement : s.sid => { may = sort(s.actions), on = tolist(s.resources) } } == {
      OneMachineForEachProgram = {
        may = tolist(["lambda:CreateMicrovmAuthToken", "lambda:GetMicrovm", "lambda:RunMicrovm", "lambda:TerminateMicrovm"])
        on  = tolist(["arn:aws:lambda:ap-south-1:123456789012:microvm-image:quickdraw-code-runner"])
      }
      GiveItTheClosedNetwork = { may = tolist(["lambda:PassNetworkConnector"]), on = tolist(["*"]) }
      ReadItsSecret          = { may = tolist(["secretsmanager:GetSecretValue"]), on = tolist([aws_secretsmanager_secret.dispatcher.arn]) }
      WriteItsLog            = { may = tolist(["logs:CreateLogStream", "logs:PutLogEvents"]), on = tolist(["${aws_cloudwatch_log_group.dispatcher.arn}:*"]) }
    }
    error_message = "The dispatcher may do more or less than its code needs."
  }
  assert {
    condition = { for s in data.aws_iam_policy_document.build.statement : s.sid => { may = sort(s.actions), on = sort(s.resources) } } == {
      ReadTheDockerfile = { may = tolist(["s3:GetObject"]), on = tolist(["${aws_s3_bucket.build.arn}/*"]) }
      FetchOurImage = {
        may = tolist(["ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:GetDownloadUrlForLayer"])
        on  = tolist(["arn:aws:ecr:ap-south-1:123456789012:repository/quickdraw/code-runner"])
      }
      LogInToEcr = { may = tolist(["ecr:GetAuthorizationToken"]), on = tolist(["*"]) }
      WriteItsLog = {
        may = tolist(["logs:CreateLogGroup", "logs:CreateLogStream", "logs:PutLogEvents"])
        on  = sort([aws_cloudwatch_log_group.build.arn, "${aws_cloudwatch_log_group.build.arn}:*"])
      }
    }
    error_message = "The build may do more or less than AWS asks for."
  }
  assert {
    condition = { for s in data.aws_iam_policy_document.connector.statement : s.sid => { may = sort(s.actions), on = sort(s.resources), when = [for c in s.condition : "${c.variable} ${join(",", c.values)}"] } } == {
      ConnectOnlyTheClosedNetwork = {
        may  = tolist(["ec2:CreateNetworkInterface"])
        on   = sort(concat(["arn:aws:ec2:ap-south-1:123456789012:network-interface/*", aws_security_group.closed.arn], aws_subnet.closed[*].arn))
        when = []
      }
      MarkIt = {
        may  = tolist(["ec2:CreateTags"])
        on   = tolist(["arn:aws:ec2:ap-south-1:123456789012:network-interface/*"])
        when = ["ec2:ManagedResourceOperator network-connectors.lambda.amazonaws.com"]
      }
    }
    error_message = "The connector could be put into another network."
  }
  assert {
    condition = {
      functions = sort(flatten([for s in data.aws_iam_policy_document.lambda_trust.statement : [for p in s.principals : p.identifiers]]))
      connector = sort(flatten([for s in data.aws_iam_policy_document.connector_trust.statement : [for p in s.principals : p.identifiers]]))
      } == {
      functions = tolist(["lambda.amazonaws.com"])
      connector = tolist(["lambda.amazonaws.com", "network-connectors.lambda.amazonaws.com"])
    }
    error_message = "Somebody else than Lambda can take one of the roles."
  }
}

run "the_secret_is_in_no_setting" {
  assert {
    condition = toset(keys(aws_lambda_function.dispatcher.environment[0].variables)) == toset(["RUNNER_IMAGE_ARN", "CLOSED_CONNECTOR_ARN", "SECRET_ID", "SECRET_VERSION"])
    # A person with the right to look at the account can read all of these
    error_message = "Something new is in the settings of the function. It must not be a secret."
  }
  assert {
    condition     = aws_secretsmanager_secret_version.dispatcher.secret_string == null && aws_secretsmanager_secret_version.dispatcher.secret_string_wo_version == 1
    error_message = "The secret would be in the state of Terraform."
  }
}

run "strangers_cannot_cost_much" {
  assert {
    condition     = aws_lambda_function.dispatcher.reserved_concurrent_executions == 30 && aws_lambda_function.dispatcher.timeout == 50 && aws_lambda_function.dispatcher.logging_config[0].system_log_level == "WARN"
    error_message = "The brake on the costs is gone."
  }
}

# The names and values were compared by hand with the description of the interface of AWS
run "the_machine_is_right" {
  assert {
    condition = alltrue([
      for request in [output.create_image, output.update_image] :
      request.cpuConfigurations[0].architecture == "X86_64" && request.resources[0].minimumMemoryInMiB == 2048 && request.additionalOsCapabilities == ["ALL"]
      && request.environmentVariables == { HOOK_PORT = "9000" } && request.hooks.port == 9000
      && request.hooks.microvmImageHooks.ready == "ENABLED" && request.hooks.microvmImageHooks.validate == "ENABLED"
      && request.buildRoleArn == "arn:aws:iam::123456789012:role/build"
    ])
    error_message = "The runner needs all of this (ADR 040). An update without it takes it away."
  }
  assert {
    condition     = output.create_image.name == "quickdraw-code-runner" && endswith(output.update_image.imageIdentifier, ":microvm-image:${output.create_image.name}") && aws_lambda_function.dispatcher.environment[0].variables.RUNNER_IMAGE_ARN == output.update_image.imageIdentifier
    error_message = "The dispatcher starts another image than the one that is made."
  }
  assert {
    condition     = [for file in data.archive_file.dockerfile.source : file.content] == ["FROM 123456789012.dkr.ecr.ap-south-1.amazonaws.com/quickdraw/code-runner@sha256:0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef\n"]
    error_message = "Another image runs."
  }
}

run "the_function_is_complete" {
  assert {
    condition     = toset([for file in data.archive_file.dispatcher.source : file.filename]) == toset(["index.mjs", "with-secret.mjs"]) && aws_lambda_function.dispatcher.handler == "with-secret.handler"
    error_message = "The function does not start."
  }
}

run "a_tag_is_not_enough" {
  command = plan
  variables {
    runner_digest = "latest"
  }
  expect_failures = [var.runner_digest]
}

run "not_packed" {
  command = plan
  variables {
    dispatcher_folder = "tests"
  }
  expect_failures = [data.archive_file.dispatcher]
}

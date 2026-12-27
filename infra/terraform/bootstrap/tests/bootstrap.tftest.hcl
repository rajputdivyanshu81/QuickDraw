# Runs without an AWS account: every AWS answer is made up. terraform test

mock_provider "aws" {
  mock_data "aws_iam_policy_document" {
    defaults = { json = "{}" }
  }
  mock_resource "aws_s3_bucket" {
    defaults = { arn = "arn:aws:s3:::made-up" }
  }
  mock_resource "aws_iam_openid_connect_provider" {
    defaults = { arn = "arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com" }
  }
  mock_resource "aws_ce_anomaly_monitor" {
    defaults = { arn = "arn:aws:ce::123456789012:anomalymonitor/made-up" }
  }
  mock_resource "aws_ecr_repository" {
    defaults = { arn = "arn:aws:ecr:ap-south-1:123456789012:repository/made-up" }
  }
}

variables {
  aws_account_id    = "123456789012"
  alert_email       = "owner@example.com"
  monthly_limit_usd = 50
}

run "money_alerts" {
  assert {
    condition = toset([for n in aws_budgets_budget.usage.notification : "${n.notification_type} ${n.threshold}"]) == toset([
      "ACTUAL 50", "ACTUAL 80", "ACTUAL 100", "FORECASTED 100",
    ])
    error_message = "The four alerts of the monthly budget are not all there."
  }
  assert {
    condition     = alltrue([for n in aws_budgets_budget.usage.notification : contains(n.subscriber_email_addresses, "owner@example.com")])
    error_message = "An alert goes to nobody."
  }
  assert {
    condition     = !aws_budgets_budget.usage.cost_types[0].include_credit && !aws_budgets_budget.credits.cost_types[0].include_credit
    error_message = "With credits counted, the budgets stay at 0 until the credits are gone."
  }
  assert {
    condition     = aws_budgets_budget.own_bill.cost_types[0].include_credit && tonumber(aws_budgets_budget.own_bill.limit_amount) == 1
    error_message = "The budget for the own bill must count what is left after credits."
  }
  assert {
    condition     = length(aws_ce_anomaly_subscription.email.monitor_arn_list) == 1
    error_message = "Nothing watches for unusual spending."
  }
}

run "own_monitor_is_used" {
  variables {
    existing_anomaly_monitor_arn = "arn:aws:ce::123456789012:anomalymonitor/default"
  }
  assert {
    condition     = length(aws_ce_anomaly_monitor.services) == 0 && aws_ce_anomaly_subscription.email.monitor_arn_list[0] == var.existing_anomaly_monitor_arn
    error_message = "A second monitor would be made, and AWS refuses that."
  }
}

run "state_bucket_is_private" {
  assert {
    condition = alltrue([
      aws_s3_bucket_public_access_block.state.block_public_acls,
      aws_s3_bucket_public_access_block.state.block_public_policy,
      aws_s3_bucket_public_access_block.state.ignore_public_acls,
      aws_s3_bucket_public_access_block.state.restrict_public_buckets,
    ])
    error_message = "The state could become public."
  }
  assert {
    condition     = aws_s3_bucket_versioning.state.versioning_configuration[0].status == "Enabled" && aws_s3_bucket.state.force_destroy == false
    error_message = "The state could be lost."
  }
}

run "github_logins_are_exact" {
  assert {
    condition     = alltrue([for s in concat(local.push_subjects, local.plan_subjects) : startswith(s, "repo:rajputdivyanshu81") && endswith(s, ":ref:refs/heads/main") && !strcontains(s, "*")])
    error_message = "Another repository or branch could log in."
  }
  assert {
    condition     = alltrue([for r in aws_ecr_repository.app : r.image_tag_mutability == "IMMUTABLE" && r.image_scanning_configuration[0].scan_on_push])
    error_message = "Images could be swapped, or are not scanned."
  }
}

# A new machine could not load an image that was deleted, and nobody would see it before that day
run "images_of_production_stay" {
  assert {
    condition = alltrue([for policy in aws_ecr_lifecycle_policy.app : alltrue([
      for rule in jsondecode(policy.policy).rules : rule.rulePriority < one([
        for other in jsondecode(policy.policy).rules : other.rulePriority if other.selection.tagStatus == "any"
      ]) if contains(try(rule.selection.tagPrefixList, []), "production-")
    ])])
    error_message = "The rule for all images comes first, so it also deletes what production runs."
  }
  assert {
    condition = alltrue([for policy in aws_ecr_lifecycle_policy.app : one([
      for rule in jsondecode(policy.policy).rules : rule.selection.countNumber if contains(try(rule.selection.tagPrefixList, []), "production-")
    ]) >= 10])
    error_message = "Nothing keeps the last images of production."
  }
}

run "names_agreed_with_helm" {
  assert {
    condition = toset([for r in aws_ecr_repository.app : r.name]) == toset([
      for app in ["http-backend", "ws-backend", "ai-interviewer-agent", "migrate", "worker", "code-runner"] : "quickdraw/${app}"
    ])
    error_message = "infra/helm and the code runner take their images from these repositories."
  }
}

run "nobody_skips_the_limit" {
  command = plan
  variables {
    monthly_limit_usd = 0
  }
  expect_failures = [var.monthly_limit_usd]
}

run "no_wildcards_for_github" {
  command = plan
  variables {
    image_push_from = ["ref:refs/heads/*"]
  }
  expect_failures = [var.image_push_from]
}

run "no_pull_requests_for_github" {
  command = plan
  variables {
    plan_from = ["pull_request"]
  }
  expect_failures = [var.plan_from]
}

run "github_login_of_another_project_is_left_alone" {
  variables {
    github_login_exists = true
  }
  assert {
    condition     = length(aws_iam_openid_connect_provider.github) == 0
    error_message = "A second login for GitHub would be made, and AWS refuses that."
  }
}

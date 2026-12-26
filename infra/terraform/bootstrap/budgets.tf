# Emails about money. They warn, they do not stop anything, and AWS counts 8 to 12 hours late.

# What you use, as if there were no credits. With credits counted, everything would look like 0 until they are gone.
resource "aws_budgets_budget" "usage" {
  name         = "quickdraw-usage-per-month"
  budget_type  = "COST"
  time_unit    = "MONTHLY"
  limit_amount = format("%.2f", var.monthly_limit_usd)
  limit_unit   = "USD"

  cost_types {
    include_credit = false
    include_refund = false
  }

  dynamic "notification" {
    for_each = local.usage_alerts
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value.percent
      threshold_type             = "PERCENTAGE"
      notification_type          = notification.value.type
      subscriber_email_addresses = [var.alert_email]
    }
  }
}

# The whole credit, over a calendar year. It starts again at 0 each January, so also look at the credits page of AWS.
resource "aws_budgets_budget" "credits" {
  name         = "quickdraw-credits-per-year"
  budget_type  = "COST"
  time_unit    = "ANNUALLY"
  limit_amount = format("%.2f", var.credits_usd)
  limit_unit   = "USD"

  cost_types {
    include_credit = false
    include_refund = false
  }

  dynamic "notification" {
    for_each = [50, 80, 100]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "PERCENTAGE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.alert_email]
    }
  }
}

# What is left after credits: the bill that you pay yourself. It should always be 0.
resource "aws_budgets_budget" "own_bill" {
  name         = "quickdraw-own-bill"
  budget_type  = "COST"
  time_unit    = "MONTHLY"
  limit_amount = "1.00"
  limit_unit   = "USD"

  cost_types {
    include_credit = true
    include_refund = true
    include_tax    = true
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 0.01
    threshold_type             = "ABSOLUTE_VALUE"
    notification_type          = "ACTUAL"
    subscriber_email_addresses = [var.alert_email]
  }

  notification {
    comparison_operator        = "GREATER_THAN"
    threshold                  = 100
    threshold_type             = "PERCENTAGE"
    notification_type          = "FORECASTED"
    subscriber_email_addresses = [var.alert_email]
  }
}

locals {
  usage_alerts = {
    half     = { percent = 50, type = "ACTUAL" }
    most     = { percent = 80, type = "ACTUAL" }
    all      = { percent = 100, type = "ACTUAL" }
    forecast = { percent = 100, type = "FORECASTED" }
  }
}

resource "aws_ce_anomaly_monitor" "services" {
  count             = var.existing_anomaly_monitor_arn == null ? 1 : 0
  name              = "quickdraw-services"
  monitor_type      = "DIMENSIONAL"
  monitor_dimension = "SERVICE"
}

resource "aws_ce_anomaly_subscription" "email" {
  name = "quickdraw-unusual-spending"
  # Emails go out once a day at most. "IMMEDIATE" needs an SNS topic.
  frequency        = "DAILY"
  monitor_arn_list = [coalesce(var.existing_anomaly_monitor_arn, one(aws_ce_anomaly_monitor.services[*].arn))]

  subscriber {
    type    = "EMAIL"
    address = var.alert_email
  }

  threshold_expression {
    dimension {
      key           = "ANOMALY_TOTAL_IMPACT_ABSOLUTE"
      match_options = ["GREATER_THAN_OR_EQUAL"]
      values        = [tostring(var.anomaly_min_usd)]
    }
  }
}

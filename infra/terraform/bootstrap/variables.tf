variable "aws_account_id" {
  description = "Your 12-digit AWS account number. Terraform refuses to work in any other account."
  type        = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "An AWS account number has exactly 12 digits."
  }
}

variable "region" {
  description = "Region for the state, the images and the audit log."
  type        = string
  default     = "ap-south-1"
}

# ---- Money. No defaults, so nobody skips them. ----

variable "monthly_limit_usd" {
  description = "How much AWS usage per month is fine, in USD, before credits are taken off."
  type        = number

  validation {
    condition     = var.monthly_limit_usd > 0
    error_message = "The limit must be more than 0."
  }
}

variable "alert_email" {
  description = "Who gets the emails about money."
  type        = string

  validation {
    condition     = can(regex("^[^@ ]+@[^@ ]+\\.[^@ ]+$", var.alert_email))
    error_message = "This is not an email address."
  }
}

variable "credits_usd" {
  description = "AWS credits you have in total. A yearly budget warns at 50, 80 and 100 percent of it."
  type        = number
  default     = 100

  validation {
    condition     = var.credits_usd > 0
    error_message = "The credits must be more than 0."
  }
}

variable "anomaly_min_usd" {
  description = "Unusual spending below this many USD sends no email."
  type        = number
  default     = 5
}

variable "existing_anomaly_monitor_arn" {
  description = "AWS allows one monitor for all services, and may have made one for you (Default-Services-Monitor). Then put its ARN here."
  type        = string
  default     = null
}

# ---- GitHub ----

variable "github_login_exists" {
  description = "AWS allows one login for GitHub in each account. true: another project made it already, so it is used and never deleted from here."
  type        = bool
  default     = false
}

variable "github_repository" {
  description = "Only this repository can use the two roles."
  type        = string
  default     = "rajputdivyanshu81/QuickDraw"
}

variable "github_ids" {
  description = "Public ids of the owner and the repository. GitHub puts them into the login after a rename, or when you turn that on."
  type        = object({ owner = number, repository = number })
  default     = { owner = 169983594, repository = 925150448 }
}

variable "image_push_from" {
  description = "What may push images: a branch (ref:refs/heads/main) or a GitHub environment (environment:production)."
  type        = list(string)
  default     = ["ref:refs/heads/main"]

  validation {
    condition     = length(var.image_push_from) > 0 && alltrue([for s in var.image_push_from : can(regex("^(ref:refs/heads/|environment:)[A-Za-z0-9._/-]+$", s))])
    error_message = "Use ref:refs/heads/<branch> or environment:<name>. No *, and no pull requests: anybody's code could run in them."
  }
}

variable "plan_from" {
  description = "What may read the account for terraform plan. The same form as image_push_from."
  type        = list(string)
  default     = ["ref:refs/heads/main"]

  validation {
    condition     = length(var.plan_from) > 0 && alltrue([for s in var.plan_from : can(regex("^(ref:refs/heads/|environment:)[A-Za-z0-9._/-]+$", s))])
    error_message = "Use ref:refs/heads/<branch> or environment:<name>. No *, and no pull requests: anybody's code could run in them."
  }
}

# ---- Images ----

variable "image_repositories" {
  description = "worker and code-runner stay empty, and cost nothing, until somebody uses them."
  type        = set(string)
  default = [
    "quickdraw/http-backend", "quickdraw/ws-backend", "quickdraw/ai-interviewer-agent", "quickdraw/migrate",
    "quickdraw/worker", "quickdraw/code-runner",
  ]
}

variable "images_to_keep" {
  description = "Older images are deleted, because storage costs money. Each change of a server on main makes one. What production runs is kept in any case, but staging must not be older than this."
  type        = number
  default     = 50
}

variable "delete_images_on_destroy" {
  description = "Set to true just before you delete everything. Otherwise a repository with images stays."
  type        = bool
  default     = false
}

# ---- Audit ----

variable "enable_cloudtrail" {
  description = "Who did what in the account. The first copy of these events is free; S3 storage costs a little."
  type        = bool
  default     = true
}

variable "enable_guardduty" {
  description = "Looks for break-ins. Free for 30 days, then paid by the amount of events and network traffic. See the cost table."
  type        = bool
  default     = false
}

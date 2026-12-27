variable "aws_account_id" {
  type = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "An AWS account number has exactly 12 digits."
  }
}

variable "cluster_admin_arns" {
  description = "IAM users or roles that may do everything in the cluster."
  type        = list(string)
}

variable "cluster_api_allowed_cidrs" {
  description = "Your own address, as x.x.x.x/32. When it changes, kubectl stops working until you apply again."
  type        = list(string)
}

variable "kubernetes_version" {
  description = "One step at a time and never back, on staging first. See the rules about the price in the README."
  type        = string
  default     = "1.36"
}

variable "database_major_version" {
  description = "PostgreSQL 16, 17 or 18. When you move data here: the same as the old database. Choose before the first apply, a change later needs more than this line."
  type        = string
  default     = "17"
}

variable "messaging" {
  description = "Emails through SES, reminders and RabbitMQ. All off without it. Explained in modules/platform/variables.tf."
  type = object({
    ses_domain   = optional(string)
    api_hostname = optional(string)
    reminders    = optional(bool, false)
    rabbitmq     = optional(bool, false)
    alarm_email  = optional(string)
  })
  default = {}
}

variable "kafka" {
  description = "A history of the boards in Amazon MSK. Off without it. Explained in modules/platform/variables.tf."
  type = object({
    enabled          = optional(bool, false)
    password_version = optional(number, 1)
  })
  default = {}
}

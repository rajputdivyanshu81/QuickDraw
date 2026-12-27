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

# ---- Size ----
# The defaults are the lean version. The one with three zones and standbys: -var-file=full.tfvars

variable "zone_count" {
  type    = number
  default = 2
}

variable "nat_gateway_per_zone" {
  type    = bool
  default = false
}

variable "system_nodes" {
  type = object({
    instance_types = list(string)
    count          = number
  })
  default = { instance_types = ["t4g.large"], count = 2 }
}

variable "database" {
  description = "Without the version, which has a setting of its own: full.tfvars replaces all of this."
  type = object({
    instance_class     = string
    storage_gib        = optional(number, 20)
    max_storage_gib    = optional(number, 50)
    multi_az           = optional(bool, false)
    read_replica_count = optional(number, 0)
    backup_days        = optional(number, 7)
    password_version   = optional(number, 1)
  })
  default = { instance_class = "db.t4g.small" }
}

variable "cache" {
  type = object({
    node_type        = string
    multi_az         = optional(bool, false)
    password_version = optional(number, 1)
  })
  default = { node_type = "cache.t4g.micro" }
}

variable "daily_backup" {
  type = object({
    enabled     = bool
    days        = optional(number, 35)
    copy_region = optional(string)
    copy_days   = optional(number, 14)
  })
  default = { enabled = true }
}

variable "deletion_protection" {
  description = "Set to false and apply, just before you destroy production."
  type        = bool
  default     = true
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

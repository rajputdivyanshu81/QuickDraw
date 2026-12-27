variable "environment" {
  type = string

  validation {
    condition     = can(regex("^[a-z]{3,10}$", var.environment))
    error_message = "Use 3 to 10 small letters, for example staging."
  }
}

variable "aws_account_id" {
  type = string
}

variable "region" {
  type = string
}

variable "disposable" {
  description = "For an environment that is made for a few hours. Nothing is protected and no last backup is taken, so that terraform destroy works at once and leaves nothing behind."
  type        = bool
}

variable "deletion_protection" {
  description = "Protects the cluster and the database. To delete production: set this to false, apply, then destroy."
  type        = bool
  default     = true
}

# ---- Network ----

variable "vpc_cidr" {
  type = string

  validation {
    condition     = can(cidrhost(var.vpc_cidr, 0)) && endswith(var.vpc_cidr, "/16")
    error_message = "Use a /16, for example 10.20.0.0/16. The subnets are cut out of it."
  }
}

variable "zone_count" {
  description = "How many availability zones. EKS and the database need at least 2, Mumbai has 3."
  type        = number

  validation {
    condition     = contains([2, 3], var.zone_count)
    error_message = "2 or 3."
  }
}

variable "nat_gateway_per_zone" {
  description = "false: one NAT gateway for all zones. If its zone fails, nothing inside reaches the internet, but it costs a third."
  type        = bool
  default     = false
}

# ---- Cluster ----

variable "kubernetes_version" {
  description = "Must be in standard support. 1.36 is, until 2027-08-02. After that date AWS would take six times the price, but see upgrade_policy in eks.tf."
  type        = string
  default     = "1.36"
}

variable "cluster_admin_arns" {
  description = "IAM users or roles that may do everything in the cluster. Nobody else gets in, not even who created it."
  type        = list(string)

  validation {
    condition     = length(var.cluster_admin_arns) > 0 && alltrue([for arn in var.cluster_admin_arns : can(regex("^arn:aws:iam::[0-9]{12}:(user|role)/", arn))])
    error_message = "Give at least one arn:aws:iam::<account>:user/... or :role/... Not the root user, and not an assumed-role ARN from sts."
  }
}

variable "cluster_api_allowed_cidrs" {
  description = "Addresses that may talk to the Kubernetes API from outside, for example your own as 203.0.113.7/32. Empty: only from inside the VPC."
  type        = list(string)

  validation {
    condition     = alltrue([for range in var.cluster_api_allowed_cidrs : can(cidrhost(range, 0)) && tonumber(split("/", range)[1]) >= 24])
    error_message = "Give your own address as x.x.x.x/32. Ranges wider than /24 are refused, so never 0.0.0.0/0."
  }
}

variable "system_nodes" {
  description = "The fixed nodes, for Karpenter and the other system pods. Karpenter adds more nodes when pods need them."
  type = object({
    instance_types = list(string)
    ami_type       = optional(string, "AL2023_ARM_64_STANDARD")
    capacity_type  = optional(string, "ON_DEMAND")
    count          = number
    disk_gib       = optional(number, 30)
  })

  validation {
    condition     = var.system_nodes.count >= 2
    error_message = "Karpenter runs twice and needs 2 nodes."
  }
}

variable "log_days" {
  description = "How long the logs of the Kubernetes control plane stay in CloudWatch."
  type        = number
  default     = 7
}

variable "observability_days" {
  description = "How long Loki and Tempo files stay in S3. Set the retention of Loki and Tempo a little shorter."
  type        = number
  default     = 30
}

# ---- Database ----

variable "database" {
  type = object({
    instance_class     = string
    major_version      = optional(string, "17")
    storage_gib        = optional(number, 20)
    max_storage_gib    = optional(number, 50)
    multi_az           = optional(bool, false)
    read_replica_count = optional(number, 0)
    backup_days        = optional(number, 7)
    password_version   = optional(number, 1)
  })

  validation {
    condition     = var.database.backup_days >= 7 && var.database.backup_days <= 35
    error_message = "Keep backups for 7 to 35 days. Going back to any point in time needs them."
  }
  validation {
    condition     = contains(["16", "17", "18"], var.database.major_version)
    error_message = "PostgreSQL 16, 17 or 18."
  }
  validation {
    condition     = var.database.read_replica_count >= 0 && var.database.read_replica_count <= 3
    error_message = "0 to 3 read replicas. Each costs as much as the database itself."
  }
}

# ---- Redis (Valkey) ----

variable "cache" {
  type = object({
    node_type        = string
    engine_version   = optional(string, "8.2")
    multi_az         = optional(bool, false)
    password_version = optional(number, 1)
  })
}

# ---- Backup ----

variable "daily_backup" {
  description = "AWS Backup, on top of the backups of RDS itself. They stay when the database is deleted."
  type = object({
    enabled     = bool
    days        = optional(number, 35)
    copy_region = optional(string) # for example ap-south-2. Turn that region on in the account first.
    copy_days   = optional(number, 14)
  })
}

# ---- Emails, reminders and RabbitMQ ----

variable "messaging" {
  description = "Work in the background (messaging.tf). Without this there is nothing of it, and it costs nothing."
  type = object({
    # Turns on emails through Amazon SES. Each environment needs a domain of its own, for example mail-staging.example.com
    ses_domain = optional(string)
    # Where SES reports emails that came back. Only when the API already runs with EMAIL_EVENTS_TOPIC_ARN, see the README
    api_hostname = optional(string)
    # EventBridge Scheduler and a queue, in place of somebody who calls the API every hour
    reminders = optional(bool, false)
    # Amazon MQ: about 94 USD a month
    rabbitmq = optional(bool, false)
    # Who hears that an email or a reminder was given up
    alarm_email = optional(string)
  })
  default = {}

  validation {
    condition     = alltrue([for host in [var.messaging.ses_domain, var.messaging.api_hostname] : host == null || can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", host))])
    error_message = "Write domains like mail.example.com: small letters, no https:// and no /."
  }
  validation {
    condition     = var.messaging.api_hostname == null || var.messaging.ses_domain != null
    error_message = "api_hostname does nothing without ses_domain."
  }
  validation {
    condition = (
      var.messaging.alarm_email == null
      ? var.messaging.ses_domain == null && !var.messaging.reminders && !var.messaging.rabbitmq
      : can(regex("^[^@ ]+@[^@ ]+\\.[^@ ]+$", var.messaging.alarm_email))
    )
    error_message = "Set alarm_email to an email address. Otherwise emails get lost and nobody hears of it."
  }
}

# ---- Kafka ----

variable "kafka" {
  description = "Amazon MSK for the history of the boards (kafka.tf). It costs by the hour, also when nobody draws. Nothing reads it yet."
  type = object({
    enabled          = optional(bool, false)
    password_version = optional(number, 1)
  })
  default = {}
}

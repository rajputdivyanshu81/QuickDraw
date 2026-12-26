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

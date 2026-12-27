variable "aws_account_id" {
  type = string

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "An AWS account number has exactly 12 digits."
  }
}

variable "runner_digest" {
  description = "Which image of quickdraw/code-runner in ECR. A digest and not a tag, so that it is certain what runs."
  type        = string

  validation {
    condition     = can(regex("^sha256:[0-9a-f]{64}$", var.runner_digest))
    error_message = "Write sha256: and 64 characters. The README says how to ask for it."
  }
}

variable "dispatcher_folder" {
  description = "Made by: pnpm --filter code-runner pack:dispatcher"
  type        = string
  default     = "../../../apps/code-runner/dist/dispatcher"
}

variable "programs_at_once" {
  description = "How many programs may run at the same time, for everybody together. 0 turns the runner off. Also the brake on the costs, see dispatcher.tf."
  type        = number
  default     = 30 # what one copy of the API sends at most (apps/http-backend/src/run-code.ts)

  validation {
    condition     = var.programs_at_once >= 0 && var.programs_at_once <= 200
    error_message = "0 to 200. Each program is a machine that costs money."
  }
}

variable "secret_version" {
  description = "Raise it by one for a new secret. Copy that one to the API at once: the old one stops working."
  type        = number
  default     = 1
}

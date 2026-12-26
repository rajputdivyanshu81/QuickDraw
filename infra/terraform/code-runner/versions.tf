# Our own runner for Java and C++, see docs/decisions/040-own-code-runner.md. A folder of its own, for three reasons:
# it runs the code of strangers, so it shares no network and no role with anything else. It also works for an API that
# is not on AWS. And deleting staging does not take it away. There is one for all environments. No apply, no costs.

terraform {
  required_version = ">= 1.11, < 2.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
    random = {
      source  = "hashicorp/random"
      version = "~> 3.9"
    }
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.8"
    }
  }

  # The name of the bucket comes from backend.hcl: terraform init -backend-config=backend.hcl
  backend "s3" {
    key          = "code-runner/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region              = local.region
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = {
      Project     = "quickdraw"
      Environment = "code-runner"
      ManagedBy   = "terraform"
    }
  }
}

locals {
  region = "ap-south-1"
  name   = "quickdraw-code-runner"
}

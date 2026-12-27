terraform {
  # 1.11 brought write-only arguments and the S3 lock file. Tested with 1.17.3.
  required_version = ">= 1.11, < 2.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }
}

provider "aws" {
  region = var.region

  # Stops a wrong login from building this in someone else's account
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = {
      Project     = "quickdraw"
      Environment = "shared"
      ManagedBy   = "terraform"
    }
  }
}

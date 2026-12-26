terraform {
  required_version = ">= 1.11, < 2.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.75"
    }
  }

  # The name of the bucket comes from backend.hcl: terraform init -backend-config=backend.hcl
  backend "s3" {
    key          = "production/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }
}

provider "aws" {
  region              = "ap-south-1"
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = {
      Project     = "quickdraw"
      Environment = "production"
      ManagedBy   = "terraform"
    }
  }
}

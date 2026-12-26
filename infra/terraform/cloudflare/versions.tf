terraform {
  required_version = ">= 1.11, < 2.0"

  required_providers {
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.30"
    }
  }

  # The name of the bucket comes from backend.hcl: terraform init -backend-config=backend.hcl
  backend "s3" {
    key          = "cloudflare/terraform.tfstate"
    region       = "ap-south-1"
    encrypt      = true
    use_lockfile = true
  }
}

# Reads the token from CLOUDFLARE_API_TOKEN, so that it is in no file. The README says which rights it needs.
provider "cloudflare" {}

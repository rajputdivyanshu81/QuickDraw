locals {
  name = "quickdraw-${var.environment}"

  # The provider adds these to what Terraform makes. Nodes and disks are made by AWS from a template, so the
  # modules need them as well.
  tags = {
    Project     = "quickdraw"
    Environment = var.environment
    ManagedBy   = "terraform"
  }

  key_deletion_days = var.disposable ? 7 : 30
}

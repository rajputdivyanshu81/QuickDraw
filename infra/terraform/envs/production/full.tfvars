# Three zones, and a standby for everything that has one: any single zone can fail.
# terraform plan -var-file=full.tfvars   (terraform.tfvars is read as well)
# See the cost table in the README first.

zone_count           = 3
nat_gateway_per_zone = true

system_nodes = { instance_types = ["m7g.large"], count = 3 }

database = {
  instance_class  = "db.t4g.medium"
  max_storage_gib = 100
  multi_az        = true
  backup_days     = 14
}

cache = { node_type = "cache.t4g.small", multi_az = true }

# Turn on ap-south-2 (Hyderabad) in the account first, or this fails: Account > AWS Regions > Enable
daily_backup = { enabled = true, copy_region = "ap-south-2" }

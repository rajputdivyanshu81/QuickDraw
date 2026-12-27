# As cheap as it can be with the same design as production. Make it for a session, then destroy it.

module "platform" {
  source = "../../modules/platform"

  environment    = "staging"
  aws_account_id = var.aws_account_id
  region         = "ap-south-1"

  disposable          = true
  deletion_protection = false

  vpc_cidr   = "10.30.0.0/16"
  zone_count = 2

  kubernetes_version        = var.kubernetes_version
  cluster_admin_arns        = var.cluster_admin_arns
  cluster_api_allowed_cidrs = var.cluster_api_allowed_cidrs

  system_nodes = {
    instance_types = ["t4g.medium"]
    count          = 2
  }
  log_days           = 1
  observability_days = 3

  database     = { instance_class = "db.t4g.micro", major_version = var.database_major_version, max_storage_gib = 30 }
  cache        = { node_type = "cache.t4g.micro" }
  daily_backup = { enabled = false }
  messaging    = var.messaging
  kafka        = var.kafka
}

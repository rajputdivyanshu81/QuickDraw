module "platform" {
  source = "../../modules/platform"

  environment    = "production"
  aws_account_id = var.aws_account_id
  region         = "ap-south-1"

  disposable          = false
  deletion_protection = var.deletion_protection

  vpc_cidr             = "10.20.0.0/16"
  zone_count           = var.zone_count
  nat_gateway_per_zone = var.nat_gateway_per_zone

  kubernetes_version        = var.kubernetes_version
  cluster_admin_arns        = var.cluster_admin_arns
  cluster_api_allowed_cidrs = var.cluster_api_allowed_cidrs

  system_nodes = var.system_nodes
  database     = merge(var.database, { major_version = var.database_major_version })
  cache        = var.cache
  daily_backup = var.daily_backup
  messaging    = var.messaging
  kafka        = var.kafka
}

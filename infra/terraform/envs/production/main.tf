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

  cluster_admin_arns        = var.cluster_admin_arns
  cluster_api_allowed_cidrs = var.cluster_api_allowed_cidrs

  system_nodes = var.system_nodes
  database     = var.database
  cache        = var.cache
  daily_backup = var.daily_backup
  messaging    = var.messaging
  kafka        = var.kafka
}

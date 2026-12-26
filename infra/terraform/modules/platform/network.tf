data "aws_availability_zones" "all" {
  state = "available"
  # Without local zones: EKS cannot run its control plane there
  filter {
    name   = "opt-in-status"
    values = ["opt-in-not-required"]
  }
}

locals {
  zones = slice(sort(data.aws_availability_zones.all.names), 0, var.zone_count)
}

module "vpc" {
  source  = "terraform-aws-modules/vpc/aws"
  version = "6.9.0"

  name = local.name
  cidr = var.vpc_cidr
  azs  = local.zones

  # Fixed places for 3 zones, so going from 2 to 3 only adds subnets
  private_subnets = [for i in range(var.zone_count) : cidrsubnet(var.vpc_cidr, 3, i)]       # nodes and pods, 8190 addresses each
  public_subnets  = [for i in range(var.zone_count) : cidrsubnet(var.vpc_cidr, 8, 128 + i)] # load balancer and NAT only
  intra_subnets   = [for i in range(var.zone_count) : cidrsubnet(var.vpc_cidr, 8, 144 + i)] # database and cache, with no way to the internet

  enable_nat_gateway     = true
  single_nat_gateway     = !var.nat_gateway_per_zone
  one_nat_gateway_per_az = var.nat_gateway_per_zone

  # A subnet is found by its tag: by the load balancer controller, and by Karpenter
  public_subnet_tags = { "kubernetes.io/role/elb" = "1" }
  private_subnet_tags = {
    "kubernetes.io/role/internal-elb" = "1"
    "karpenter.sh/discovery"          = local.name
  }

  tags = local.tags
}

# Free, and images from ECR come through S3. Without it they go through the NAT gateway, which costs per GB.
resource "aws_vpc_endpoint" "s3" {
  vpc_id            = module.vpc.vpc_id
  service_name      = "com.amazonaws.${var.region}.s3"
  vpc_endpoint_type = "Gateway"
  route_table_ids   = module.vpc.private_route_table_ids
  tags              = { Name = "${local.name}-s3" }
}

# The load balancer and its firewall (only Cloudflare may come in) are made by infra/helm/gateway

module "eks" {
  source  = "terraform-aws-modules/eks/aws"
  version = "21.31.0"

  name               = local.name
  kubernetes_version = var.kubernetes_version

  # STANDARD: when a version gets too old, AWS updates the cluster by itself. The default, EXTENDED, would keep the
  # old version and take 0.60 USD an hour in place of 0.10.
  upgrade_policy = { support_type = "STANDARD" }

  deletion_protection = var.deletion_protection

  vpc_id     = module.vpc.vpc_id
  subnet_ids = module.vpc.private_subnets

  # ---- Who gets in ----
  authentication_mode                      = "API"
  enable_cluster_creator_admin_permissions = false
  access_entries = {
    for arn in var.cluster_admin_arns : arn => {
      principal_arn = arn
      policy_associations = {
        admin = {
          policy_arn   = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
          access_scope = { type = "cluster" }
        }
      }
    }
  }

  endpoint_private_access      = true
  endpoint_public_access       = length(var.cluster_api_allowed_cidrs) > 0
  endpoint_public_access_cidrs = var.cluster_api_allowed_cidrs

  # Programs of the platform get their AWS rights through Pod Identity. External Secrets reads the secrets of each
  # app with the role of that app, and for that it needs the older way (IRSA). See app_secrets.tf.
  enable_irsa                     = true
  include_oidc_root_ca_thumbprint = false # AWS checks its own certificates now

  # ---- Secrets and logs ----
  create_kms_key                  = true
  kms_key_description             = "Kubernetes secrets of ${local.name}"
  kms_key_deletion_window_in_days = local.key_deletion_days
  encryption_config               = { resources = ["secrets"] }

  # Not "api": it writes the most and helps the least. CloudWatch takes money per GB.
  enabled_log_types                      = ["audit", "authenticator"]
  cloudwatch_log_group_retention_in_days = var.log_days

  # ---- Parts that every node needs ----
  # most_recent = false: the version that AWS recommends for this Kubernetes, which changes less often
  addons = {
    vpc-cni = {
      most_recent    = false
      before_compute = true # nodes are not ready without a network
      configuration_values = jsonencode({
        # Without this the network rules of infra/helm do nothing, and nobody notices. A text and not a true:
        # https://docs.aws.amazon.com/eks/latest/userguide/cni-network-policy-configure.html
        enableNetworkPolicy = "true"
        # Without this a t4g.medium runs only 17 pods
        env = { ENABLE_PREFIX_DELEGATION = "true", WARM_PREFIX_TARGET = "1" }
      })
    }
    eks-pod-identity-agent = { most_recent = false, before_compute = true }
    kube-proxy             = { most_recent = false }
    coredns                = { most_recent = false }
    metrics-server         = { most_recent = false } # for the autoscaler of pods
    aws-ebs-csi-driver = {
      most_recent = false
      pod_identity_association = [{
        role_arn        = module.pod_identity_ebs_csi.iam_role_arn
        service_account = "ebs-csi-controller-sa"
      }]
      # Disks made by Kubernetes get our tags too, so they can be found after a delete
      configuration_values = jsonencode({ controller = { extraVolumeTags = local.tags } })
    }
  }

  eks_managed_node_groups = {
    system = {
      ami_type       = var.system_nodes.ami_type
      instance_types = var.system_nodes.instance_types
      capacity_type  = var.system_nodes.capacity_type
      min_size       = var.system_nodes.count
      max_size       = var.system_nodes.count + 1
      desired_size   = var.system_nodes.count
      labels         = { "quickdraw/nodes" = "system" }

      block_device_mappings = {
        root = {
          device_name = "/dev/xvda"
          ebs = {
            volume_size           = var.system_nodes.disk_gib
            volume_type           = "gp3"
            encrypted             = true
            delete_on_termination = true
          }
        }
      }
    }
  }

  node_security_group_tags = { "karpenter.sh/discovery" = local.name }

  tags = local.tags
}

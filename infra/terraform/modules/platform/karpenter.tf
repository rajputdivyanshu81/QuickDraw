# What Karpenter needs in AWS. Karpenter itself, and its rules (on-demand for the drawing server, Spot for
# background work), are installed with Helm. The nodes that it makes are NOT known to Terraform.

module "karpenter" {
  source  = "terraform-aws-modules/eks/aws//modules/karpenter"
  version = "21.31.0"

  cluster_name    = module.eks.cluster_name
  namespace       = "karpenter"
  service_account = "karpenter"

  # The policy is close to the size limit of a normal one
  enable_inline_policy = true

  iam_role_name            = "${local.name}-karpenter"
  iam_role_use_name_prefix = false

  # Fixed names, because the Helm side has to write them down
  node_iam_role_name            = "${local.name}-karpenter-node"
  node_iam_role_use_name_prefix = false
  queue_name                    = "${local.name}-karpenter"

  tags = local.tags
}

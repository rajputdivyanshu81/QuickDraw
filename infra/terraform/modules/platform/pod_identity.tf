# One role for each program of the platform that talks to AWS. The names of the service accounts are agreed with
# infra/helm. The roles of our own servers are in app_secrets.tf and messaging.tf.

module "pod_identity_load_balancer" {
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "2.12.0"

  name            = "${local.name}-load-balancer"
  use_name_prefix = false

  # The policy of the controller itself. The one built into the module also allows Global Accelerator.
  # When you update the controller, take the file of that version.
  attach_custom_policy    = true
  policy_name_prefix      = "${local.name}-"
  source_policy_documents = [file("${path.module}/policies/aws-load-balancer-controller-v3.8.0.json")]

  associations = {
    this = {
      cluster_name    = module.eks.cluster_name
      namespace       = "kube-system"
      service_account = "aws-load-balancer-controller"
    }
  }
  tags = local.tags
}

# The add-on makes the link to its service account itself
module "pod_identity_ebs_csi" {
  source  = "terraform-aws-modules/eks-pod-identity/aws"
  version = "2.12.0"

  name                      = "${local.name}-ebs-csi"
  use_name_prefix           = false
  attach_aws_ebs_csi_policy = true
  aws_ebs_csi_policy_name   = "${local.name}-ebs-csi"
  tags                      = local.tags
}

module "pod_identity_observability" {
  source   = "terraform-aws-modules/eks-pod-identity/aws"
  version  = "2.12.0"
  for_each = aws_s3_bucket.observability

  name            = "${local.name}-${each.key}"
  use_name_prefix = false

  attach_custom_policy = true
  policy_name_prefix   = "${local.name}-"
  policy_statements = [
    {
      sid       = "FindFiles"
      actions   = ["s3:ListBucket"]
      resources = [each.value.arn]
    },
    {
      sid       = "UseFiles"
      actions   = ["s3:GetObject", "s3:PutObject", "s3:DeleteObject"]
      resources = ["${each.value.arn}/*"]
    },
  ]

  associations = {
    this = {
      cluster_name    = module.eks.cluster_name
      namespace       = "monitoring"
      service_account = each.key
    }
  }
  tags = local.tags
}

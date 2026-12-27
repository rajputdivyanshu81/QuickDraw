# A network that leads nowhere. Without a connector a MicroVM can reach the whole internet, so every machine gets this one.

data "aws_availability_zones" "this" {
  state = "available"
}

resource "aws_vpc" "closed" {
  cidr_block = "10.99.0.0/24"
  # The name server of AWS answers in every network, and no firewall rule stops it. Names could carry data out.
  enable_dns_support   = false
  enable_dns_hostnames = false
  tags                 = { Name = "${local.name}-closed" }
}

# No way to the internet, no NAT gateway, no endpoints and no connection to another network. Never add one here.
resource "aws_subnet" "closed" {
  count             = 2
  vpc_id            = aws_vpc.closed.id
  cidr_block        = cidrsubnet(aws_vpc.closed.cidr_block, 2, count.index)
  availability_zone = data.aws_availability_zones.this.names[count.index]
  tags              = { Name = "${local.name}-closed-${count.index}" }
}

# No rules: nothing in, nothing out. Terraform also takes away the one that AWS makes, which lets everything out.
resource "aws_security_group" "closed" {
  name        = "${local.name}-closed"
  description = "Lets nothing in and nothing out"
  vpc_id      = aws_vpc.closed.id
  tags        = { Name = "${local.name}-closed" }
}

# The same for what AWS makes with every network. A second wall, in case the first one is changed by mistake.
resource "aws_default_security_group" "closed" {
  vpc_id = aws_vpc.closed.id
}

resource "aws_default_network_acl" "closed" {
  default_network_acl_id = aws_vpc.closed.default_network_acl_id
  subnet_ids             = aws_subnet.closed[*].id
}

resource "aws_default_route_table" "closed" {
  default_route_table_id = aws_vpc.closed.default_route_table_id
  route                  = []
}

resource "aws_lambdacore_network_connector" "closed" {
  name          = "${local.name}-closed"
  operator_role = aws_iam_role.connector.arn

  configuration {
    vpc_egress_configuration {
      associated_compute_resource_types = ["MicroVm"]
      network_protocol                  = "IPv4"
      subnet_ids                        = aws_subnet.closed[*].id
      security_group_ids                = [aws_security_group.closed.id]
    }
  }

  depends_on = [aws_iam_role_policy.connector]
}

# ---- What AWS needs to put the connector into the network ----
# https://docs.aws.amazon.com/lambda/latest/dg/microvms-networking.html

data "aws_iam_policy_document" "connector_trust" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type = "Service"
      # The guide of AWS names the first, the tests of the Terraform provider the second. Not tried which one it is.
      identifiers = ["lambda.amazonaws.com", "network-connectors.lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "connector" {
  name               = "${local.name}-connector"
  assume_role_policy = data.aws_iam_policy_document.connector_trust.json
}

data "aws_iam_policy_document" "connector" {
  statement {
    sid     = "ConnectOnlyTheClosedNetwork"
    actions = ["ec2:CreateNetworkInterface"]
    resources = concat(
      ["arn:aws:ec2:${local.region}:${var.aws_account_id}:network-interface/*", aws_security_group.closed.arn],
      aws_subnet.closed[*].arn,
    )
  }
  statement {
    sid       = "MarkIt"
    actions   = ["ec2:CreateTags"]
    resources = ["arn:aws:ec2:${local.region}:${var.aws_account_id}:network-interface/*"]
    condition {
      test     = "StringEquals"
      variable = "ec2:ManagedResourceOperator"
      values   = ["network-connectors.lambda.amazonaws.com"]
    }
  }
}

resource "aws_iam_role_policy" "connector" {
  name   = "closed-network"
  role   = aws_iam_role.connector.id
  policy = data.aws_iam_policy_document.connector.json
}

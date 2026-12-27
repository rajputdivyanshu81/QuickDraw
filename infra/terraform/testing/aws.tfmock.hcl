# Made-up answers of AWS for the tests. The checks of the provider want them to look real.

mock_data "aws_availability_zones" {
  defaults = { names = ["ap-south-1a", "ap-south-1b", "ap-south-1c"] }
}
mock_data "aws_iam_policy_document" {
  defaults = { json = "{}" }
}
mock_data "aws_partition" {
  defaults = { partition = "aws", dns_suffix = "amazonaws.com" }
}
mock_data "aws_caller_identity" {
  defaults = { account_id = "123456789012", arn = "arn:aws:iam::123456789012:user/owner" }
}
mock_data "aws_iam_session_context" {
  defaults = { issuer_arn = "arn:aws:iam::123456789012:user/owner" }
}
mock_data "aws_region" {
  defaults = { region = "ap-south-1" }
}
mock_resource "aws_iam_role" {
  defaults = { arn = "arn:aws:iam::123456789012:role/made-up" }
}
mock_resource "aws_iam_policy" {
  defaults = { arn = "arn:aws:iam::123456789012:policy/made-up" }
}
mock_resource "aws_kms_key" {
  defaults = { arn = "arn:aws:kms:ap-south-1:123456789012:key/made-up" }
}
mock_resource "aws_s3_bucket" {
  defaults = { arn = "arn:aws:s3:::made-up" }
}
mock_resource "aws_secretsmanager_secret" {
  defaults = { arn = "arn:aws:secretsmanager:ap-south-1:123456789012:secret:made-up" }
}
mock_resource "aws_db_instance" {
  defaults = { arn = "arn:aws:rds:ap-south-1:123456789012:db:made-up" }
}
mock_resource "aws_backup_vault" {
  defaults = { arn = "arn:aws:backup:ap-south-1:123456789012:backup-vault:made-up" }
}
mock_resource "aws_sqs_queue" {
  defaults = { arn = "arn:aws:sqs:ap-south-1:123456789012:made-up", url = "https://sqs.ap-south-1.amazonaws.com/123456789012/made-up" }
}
mock_resource "aws_eks_cluster" {
  defaults = {
    arn                   = "arn:aws:eks:ap-south-1:123456789012:cluster/made-up"
    certificate_authority = [{ data = "bWFkZS11cA==" }]
    identity              = [{ oidc = [{ issuer = "https://oidc.eks.ap-south-1.amazonaws.com/id/MADEUP" }] }]
  }
}
mock_resource "aws_iam_openid_connect_provider" {
  defaults = { arn = "arn:aws:iam::123456789012:oidc-provider/made-up" }
}
mock_resource "aws_launch_template" {
  defaults = { id = "lt-0123456789abcdef0" }
}
mock_data "aws_eks_addon_version" {
  defaults = { version = "v1.0.0-eksbuild.1" }
}
mock_resource "aws_sns_topic" {
  defaults = { arn = "arn:aws:sns:ap-south-1:123456789012:made-up" }
}
mock_resource "aws_scheduler_schedule_group" {
  defaults = { arn = "arn:aws:scheduler:ap-south-1:123456789012:schedule-group/made-up" }
}
mock_resource "aws_sesv2_configuration_set" {
  defaults = { arn = "arn:aws:ses:ap-south-1:123456789012:configuration-set/made-up" }
}
mock_resource "aws_sesv2_email_identity" {
  defaults = { arn = "arn:aws:ses:ap-south-1:123456789012:identity/made-up", dkim_signing_attributes = { tokens = ["one", "two", "three"] } }
}
mock_resource "aws_mq_broker" {
  defaults = { instances = [{ endpoints = ["amqps://b-made-up.mq.ap-south-1.on.aws:5671"] }] }
}
mock_resource "aws_msk_cluster" {
  defaults = {
    arn                          = "arn:aws:kafka:ap-south-1:123456789012:cluster/made-up/00000000-0000-0000-0000-000000000000-1"
    bootstrap_brokers_sasl_scram = "b-1.made-up.kafka.ap-south-1.amazonaws.com:9096,b-2.made-up.kafka.ap-south-1.amazonaws.com:9096"
  }
}

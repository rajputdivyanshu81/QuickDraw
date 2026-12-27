output "state_bucket" {
  description = "Goes into backend.hcl of the other parts."
  value       = aws_s3_bucket.state.id
}

output "github_image_push_role_arn" {
  description = "For aws-actions/configure-aws-credentials in the job that builds images."
  value       = aws_iam_role.image_push.arn
}

output "github_plan_role_arn" {
  value = aws_iam_role.plan.arn
}

output "image_repository_urls" {
  value = { for name, repository in aws_ecr_repository.app : name => repository.repository_url }
}

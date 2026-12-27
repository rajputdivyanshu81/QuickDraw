output "code_runner_url" {
  description = "CODE_RUNNER_URL of http-backend."
  value       = aws_lambda_function_url.dispatcher.function_url
}

output "secret_name" {
  description = "Where CODE_RUNNER_SECRET of http-backend is."
  value       = aws_secretsmanager_secret.dispatcher.name
}

# ---- For ../scripts/runner-image.sh ----

output "image_arn" {
  value = local.image_arn
}

output "create_image" {
  value = merge(local.image, { name = local.name, tags = { Project = "quickdraw", Environment = "code-runner", ManagedBy = "runner-image.sh" } })
}

output "update_image" {
  value = merge(local.image, { imageIdentifier = local.image_arn })
}

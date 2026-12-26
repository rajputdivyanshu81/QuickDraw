output "picture_buckets" {
  description = "R2_BUCKET for each environment."
  value       = { for name, bucket in cloudflare_r2_bucket.pictures : name => bucket.name }
}

output "r2_endpoint" {
  description = "R2_ENDPOINT, the same for all."
  value       = "https://${var.account_id}.r2.cloudflarestorage.com"
}

output "turnstile_site_key" {
  description = "Public, for the site."
  value       = cloudflare_turnstile_widget.site.sitekey
}

# The one secret that is in the state of Terraform: Cloudflare gives it back with the widget. That is why the
# bucket of the state is private.
output "turnstile_secret" {
  description = "For the API. terraform output -raw turnstile_secret"
  value       = cloudflare_turnstile_widget.site.secret
  sensitive   = true
}

output "access_audiences" {
  description = "To check the header Cf-Access-Jwt-Assertion in Envoy, as a second lock."
  value       = { for key, app in cloudflare_zero_trust_access_application.admin : app.domain => app.aud }
}

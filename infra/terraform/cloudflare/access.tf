# Grafana and Argo CD open only after a login with one of these email addresses. Free for up to 50 people.

resource "cloudflare_zero_trust_access_policy" "admins" {
  count            = local.has_zone && length(local.admin_hostnames) > 0 ? 1 : 0
  account_id       = var.account_id
  name             = "quickdraw admins"
  decision         = "allow"
  include          = [for email in var.admin_emails : { email = { email = email } }]
  session_duration = "8h"
}

resource "cloudflare_zero_trust_access_application" "admin" {
  for_each = local.has_zone ? local.admin_hostnames : {}

  zone_id                    = var.zone_id
  type                       = "self_hosted"
  name                       = "quickdraw ${each.key}"
  domain                     = each.value
  session_duration           = "8h"
  app_launcher_visible       = false
  http_only_cookie_attribute = true
  policies                   = [{ id = cloudflare_zero_trust_access_policy.admins[0].id, precedence = 1 }]
}

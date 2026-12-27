# The free plan has 5 own rules and 1 rule against too many requests. Cloudflare's free set of rules against known
# attacks is on by itself.

resource "cloudflare_ruleset" "custom" {
  count   = local.has_zone ? 1 : 0
  zone_id = var.zone_id
  name    = "quickdraw"
  kind    = "zone"
  phase   = "http_request_firewall_custom"

  rules = concat(
    [{
      ref               = "no_metrics"
      description       = "Numbers about the servers are only for us"
      expression        = "http.request.uri.path eq \"/metrics\""
      action            = "block"
      action_parameters = null
      logging           = null
    }],
    # The login token of the drawing server is in the address (?token=). Every firewall event keeps the request
    # that caused it, so no rule may run on that host. Envoy has to limit how often somebody connects.
    length(local.ws_hostnames) == 0 ? [] : [{
      ref         = "no_events_with_tokens"
      description = "No firewall events for the drawing server: its addresses hold login tokens"
      expression  = "http.host in ${local.ws_hosts_list}"
      action      = "skip"
      action_parameters = {
        ruleset  = "current"
        phases   = ["http_ratelimit", "http_request_firewall_managed"]
        products = ["bic", "hot", "securityLevel", "uaBlock", "zoneLockdown"]
      }
      logging = { enabled = false }
    }],
  )
}

# On the free plan a rule can look only at the path, not at the host, so it holds for the whole domain
resource "cloudflare_ruleset" "rate_limit" {
  count   = local.has_zone ? 1 : 0
  zone_id = var.zone_id
  name    = "quickdraw rate limit"
  kind    = "zone"
  phase   = "http_ratelimit"

  rules = [{
    ref         = "too_many_requests"
    description = "Too many requests from one address"
    expression  = "starts_with(http.request.uri.path, \"/\")"
    action      = "block"
    ratelimit = {
      characteristics     = ["cf.colo.id", "ip.src"]
      period              = 10
      requests_per_period = var.requests_per_10_seconds
      mitigation_timeout  = 10
    }
  }]
}

# Asks "are you a person?" without puzzles. Not used yet: the site would show it, and the API check the answer with the secret.
resource "cloudflare_turnstile_widget" "site" {
  account_id = var.account_id
  name       = "quickdraw"
  domains    = var.turnstile_domains
  mode       = "managed"
}

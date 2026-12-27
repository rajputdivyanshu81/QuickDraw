# Runs without a Cloudflare account: every answer is made up. terraform test

mock_provider "cloudflare" {}

variables {
  account_id        = "0123456789abcdef0123456789abcdef"
  zone_id           = "fedcba9876543210fedcba9876543210"
  turnstile_domains = ["example.com"]
  admin_emails      = ["owner@example.com"]
  environments = {
    production = {
      site_origins           = ["https://example.com"]
      api_hostname           = "api.example.com"
      ws_hostname            = "ws.example.com"
      grafana_hostname       = "grafana.example.com"
      argocd_hostname        = "argocd.example.com"
      load_balancer_hostname = "lb.example.net"
    }
    staging = {
      site_origins = ["https://staging.example.com"]
      disposable   = true
      api_hostname = "api.staging.example.com"
      ws_hostname  = "ws.staging.example.com"
    }
  }
}

run "pictures_are_private" {
  assert {
    condition     = alltrue([for domain in cloudflare_r2_managed_domain.pictures : !domain.enabled])
    error_message = "A bucket has a public address."
  }
  assert {
    condition     = cloudflare_r2_bucket_cors.pictures["production"].rules[0].allowed.origins == tolist(["https://example.com"]) && toset(cloudflare_r2_bucket_cors.pictures["production"].rules[0].allowed.methods) == toset(["GET", "PUT"])
    error_message = "Other sites could use the pictures."
  }
  assert {
    condition     = cloudflare_r2_bucket.pictures["staging"].force_destroy && !cloudflare_r2_bucket.pictures["production"].force_destroy
    error_message = "Staging must be deletable, production must not lose pictures by accident."
  }
}

run "no_events_with_login_tokens" {
  assert {
    condition = anytrue([
      for rule in cloudflare_ruleset.custom[0].rules :
      rule.action == "skip" && !rule.logging.enabled && rule.expression == "http.host in {\"ws.example.com\" \"ws.staging.example.com\"}" && contains(rule.action_parameters.phases, "http_ratelimit")
      if rule.logging != null
    ])
    error_message = "The firewall would keep addresses with login tokens."
  }
}

run "fits_the_free_plan" {
  assert {
    condition     = length(cloudflare_ruleset.custom[0].rules) <= 5 && length(cloudflare_ruleset.rate_limit[0].rules) == 1 && cloudflare_ruleset.rate_limit[0].rules[0].ratelimit.period == 10
    error_message = "The free plan allows 5 own rules, and 1 limit over 10 seconds."
  }
}

run "admin_pages_need_a_login" {
  assert {
    condition     = toset([for app in cloudflare_zero_trust_access_application.admin : app.domain]) == toset(["grafana.example.com", "argocd.example.com"])
    error_message = "Grafana or Argo CD is open to everyone."
  }
}

run "only_what_has_a_load_balancer_gets_an_address" {
  assert {
    condition     = length(cloudflare_dns_record.app) == 4 && alltrue([for record in cloudflare_dns_record.app : record.proxied])
    error_message = "Every address must go through Cloudflare."
  }
}

run "emails_can_be_checked" {
  variables {
    environments = {
      production = { site_origins = ["https://example.com"], email_dns = { "a._domainkey.mail.example.com" = "a.dkim.amazonses.com" } }
      staging    = { site_origins = ["https://staging.example.com"], email_dns = { "b._domainkey.mail-staging.example.com" = "b.dkim.amazonses.com" } }
    }
  }
  assert {
    condition = { for record in cloudflare_dns_record.email : record.name => "${record.type} ${record.content} ${record.proxied}" } == {
      "a._domainkey.mail.example.com"         = "CNAME a.dkim.amazonses.com false"
      "b._domainkey.mail-staging.example.com" = "CNAME b.dkim.amazonses.com false"
    }
    error_message = "SES cannot see that the domain is ours. Behind the proxy of Cloudflare nobody can."
  }
}

run "works_without_a_domain" {
  variables {
    zone_id = null
  }
  assert {
    condition     = length(cloudflare_dns_record.app) == 0 && length(cloudflare_dns_record.email) == 0 && length(cloudflare_ruleset.custom) == 0 && length(cloudflare_r2_bucket.pictures) == 2
    error_message = "Without a domain only the buckets and Turnstile should be made."
  }
}

run "no_wildcard_origins" {
  command = plan
  variables {
    environments = { production = { site_origins = ["https://*.example.com"] } }
  }
  expect_failures = [var.environments]
}

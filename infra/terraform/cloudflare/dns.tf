locals {
  has_zone = var.zone_id != null

  hostnames = merge([
    for name, env in var.environments : {
      for part in ["api", "ws", "grafana", "argocd"] :
      "${name}-${part}" => { hostname = env["${part}_hostname"], target = env.load_balancer_hostname }
      if env["${part}_hostname"] != null
    }
  ]...)

  ws_hostnames    = sort([for env in var.environments : env.ws_hostname if env.ws_hostname != null])
  admin_hostnames = { for key, host in local.hostnames : key => host.hostname if endswith(key, "-grafana") || endswith(key, "-argocd") }

  # In the language of the firewall: {"a.example.com" "b.example.com"}
  ws_hosts_list = "{${join(" ", [for host in local.ws_hostnames : "\"${host}\""])}}"
}

resource "cloudflare_dns_record" "app" {
  for_each = { for key, host in local.hostnames : key => host if local.has_zone && host.target != null }

  zone_id = var.zone_id
  type    = "CNAME"
  name    = each.value.hostname
  content = each.value.target
  proxied = true # hides the load balancer, which lets in only Cloudflare anyway
  ttl     = 1    # automatic
  comment = "quickdraw, made by terraform"
}

# Not through Cloudflare, which would answer in place of Amazon. Gmail and others read these to see that an email is ours.
resource "cloudflare_dns_record" "email" {
  for_each = local.has_zone ? merge([for env in var.environments : env.email_dns]...) : {}

  zone_id = var.zone_id
  type    = "CNAME"
  name    = each.key
  content = each.value
  proxied = false
  ttl     = 1
  comment = "quickdraw, made by terraform"
}

# strict: Cloudflare checks the certificate of Envoy, so nobody in between can read along
resource "cloudflare_zone_setting" "this" {
  for_each = local.has_zone && var.manage_zone_settings ? {
    ssl              = "strict"
    min_tls_version  = "1.2"
    always_use_https = "on"
    websockets       = "on"
  } : {}

  zone_id    = var.zone_id
  setting_id = each.key
  value      = each.value
}

# The certificate itself is uploaded by hand. Made here, its private key would be in the state.
resource "cloudflare_authenticated_origin_pulls_settings" "this" {
  count   = local.has_zone && var.origin_pulls ? 1 : 0
  zone_id = var.zone_id
  enabled = true
}

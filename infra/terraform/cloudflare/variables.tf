variable "account_id" {
  type = string

  validation {
    condition     = can(regex("^[0-9a-f]{32}$", var.account_id))
    error_message = "The account id has 32 characters. It is in the address of the dashboard."
  }
}

variable "zone_id" {
  description = "The zone of your domain. Leave it out while you have no domain: then only the buckets and Turnstile are made."
  type        = string
  default     = null
}

variable "environments" {
  description = "One root for all of them, because a zone has only one list of firewall rules."
  type = map(object({
    # Where people open the site. Only from there may a browser send and load pictures.
    site_origins = list(string)
    # Deletes the pictures too on destroy
    disposable = optional(bool, false)

    api_hostname = optional(string)
    ws_hostname  = optional(string)
    # Not used yet: our gateway has no way to them. They would also need a team name under Zero Trust, and a token that
    # may edit Access: Apps and Policies.
    grafana_hostname = optional(string)
    argocd_hostname  = optional(string)
    # The address that AWS gave the load balancer. Leave it out while there is none.
    load_balancer_hostname = optional(string)
    # Only with emails through SES: terraform output platform, in the environment. The proof that the domain is ours.
    email_dns = optional(map(string), {})
  }))

  validation {
    condition     = alltrue(flatten([for env in var.environments : [for origin in env.site_origins : can(regex("^https?://[^/*]+$", origin))]]))
    error_message = "Write each origin like https://example.com: no / at the end and no *."
  }
}

variable "turnstile_domains" {
  description = "Host names of the site where the Turnstile check is shown. At most 10 on the free plan."
  type        = list(string)

  validation {
    condition     = length(var.turnstile_domains) >= 1 && length(var.turnstile_domains) <= 10
    error_message = "1 to 10 host names."
  }
}

variable "admin_emails" {
  description = "Who may open Grafana and Argo CD, once these have an address."
  type        = list(string)

  validation {
    condition     = length(var.admin_emails) > 0 && alltrue([for email in var.admin_emails : can(regex("^[^@ ]+@[^@ ]+$", email))])
    error_message = "Give at least one email address."
  }
}

variable "requests_per_10_seconds" {
  description = "More than this from one address, and it is blocked for 10 seconds. A whole office can share one address."
  type        = number
  default     = 300
}

variable "origin_pulls" {
  description = "Cloudflare shows Envoy a certificate of ours, so that no other customer of Cloudflare can send us requests. Upload the certificate first (see the README), then set this to true."
  type        = bool
  default     = false
}

variable "manage_zone_settings" {
  description = "The settings for encryption hold for the whole domain. Set to false if other sites on it need something else."
  type        = bool
  default     = true
}

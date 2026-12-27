# Pictures on boards. A bucket belongs to one database: the API deletes pictures of rooms that it does not know.
#
# The key for the API is made by hand in the dashboard (R2 > Manage API tokens > Object Read & Write, this bucket
# only). Made here, it would be in the state.

resource "cloudflare_r2_bucket" "pictures" {
  for_each      = var.environments
  account_id    = var.account_id
  name          = "quickdraw-pictures-${each.key}"
  location      = "apac"
  storage_class = "Standard"
  force_destroy = each.value.disposable
}

# No public address. The browser gets a signed link for one picture, for two minutes.
resource "cloudflare_r2_managed_domain" "pictures" {
  for_each    = var.environments
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.pictures[each.key].name
  enabled     = false
}

resource "cloudflare_r2_bucket_cors" "pictures" {
  for_each    = var.environments
  account_id  = var.account_id
  bucket_name = cloudflare_r2_bucket.pictures[each.key].name
  rules = [{
    id = "site"
    allowed = {
      methods = ["GET", "PUT"]
      origins = each.value.site_origins
      headers = ["content-type"]
    }
    max_age_seconds = 3600
  }]
}

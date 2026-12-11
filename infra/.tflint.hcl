plugin "terraform" {
  enabled = true
  preset  = "recommended"
}

plugin "azurerm" {
  enabled = true
  version = "0.33.0"
  source  = "github.com/terraform-linters/tflint-ruleset-azurerm"
}

# Off on purpose: prevent_destroy would block `terraform destroy`, and this is a
# dev environment that must tear down cleanly. Board data is protected by blob
# versioning and 14-day soft delete instead (storage.tf).
rule "azurerm_resources_missing_prevent_destroy" {
  enabled = false
}

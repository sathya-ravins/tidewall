terraform {
  required_version = ">= 1.9"
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 5.15"
    }
  }
  # Remote state goes in a separate storage account once the subscription exists:
  # backend "azurerm" { resource_group_name = "...", storage_account_name = "...", container_name = "tfstate", key = "tidewall.tfstate", use_azuread_auth = true }
}

provider "azurerm" {
  features {}
  subscription_id = var.subscription_id
  # Shared keys are disabled on the storage account, so data-plane calls use Entra ID.
  storage_use_azuread = true
}

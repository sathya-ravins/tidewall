# Update logs (append blobs) and checkpoints (block blobs), one prefix per board.

# Two Semgrep rules are suppressed here, both checked by hand:
# - storage-allow-microsoft-service-bypass: bypass already lists AzureServices;
#   the rule's pattern only matches when another entry comes before it.
# - storage-queue-services-logging: the account holds no queues. Blob reads and
#   writes are logged through the diagnostic setting at the end of this file.
# nosemgrep: terraform.azure.security.storage.storage-allow-microsoft-service-bypass.storage-allow-microsoft-service-bypass, terraform.azure.security.storage.storage-queue-services-logging.storage-queue-services-logging
resource "azurerm_storage_account" "boards" {
  # Storage account names allow only 3-24 lower-case letters and digits.
  name                            = substr(replace("st${local.name}boards", "-", ""), 0, 24)
  resource_group_name             = azurerm_resource_group.main.name
  location                        = azurerm_resource_group.main.location
  account_tier                    = "Standard"
  account_replication_type        = "ZRS"
  min_tls_version                 = "TLS1_2"
  https_traffic_only_enabled      = true
  shared_access_key_enabled       = false
  allow_nested_items_to_be_public = false
  public_network_access           = "Enabled"
  default_to_oauth_authentication = true

  network_rules {
    default_action             = "Deny"
    bypass                     = ["AzureServices"]
    virtual_network_subnet_ids = [azurerm_subnet.app.id]
  }

  blob_properties {
    versioning_enabled = true
    delete_retention_policy {
      days = 14
    }
    container_delete_retention_policy {
      days = 14
    }
  }

  tags = local.tags
}

# Created through the management plane, so Terraform does not need a network
# path to the data plane that the rules above close off.
resource "azurerm_storage_container" "boards" {
  name                  = "boards"
  storage_account_id    = azurerm_storage_account.boards.id
  container_access_type = "private"
}

# Old versions are only there to recover from a bad write; keep them a month.
resource "azurerm_storage_management_policy" "boards" {
  storage_account_id = azurerm_storage_account.boards.id

  rule {
    name    = "expire-old-versions"
    enabled = true
    filters {
      blob_types = ["blockBlob", "appendBlob"]
    }
    actions {
      version {
        delete_after_days_since_creation = 30
      }
    }
  }
}

resource "azurerm_monitor_diagnostic_setting" "blobs" {
  name                       = "to-log-analytics"
  target_resource_id         = "${azurerm_storage_account.boards.id}/blobServices/default"
  log_analytics_workspace_id = azurerm_log_analytics_workspace.main.id

  enabled_log {
    category = "StorageRead"
  }
  enabled_log {
    category = "StorageWrite"
  }
  enabled_log {
    category = "StorageDelete"
  }
  enabled_metric {
    category = "Transaction"
  }
}

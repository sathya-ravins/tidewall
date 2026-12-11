resource "azurerm_container_registry" "main" {
  name                          = substr(replace("cr${local.name}", "-", ""), 0, 50)
  resource_group_name           = azurerm_resource_group.main.name
  location                      = azurerm_resource_group.main.location
  sku                           = "Basic"
  admin_enabled                 = false
  public_network_access_enabled = true
  tags                          = local.tags
}

resource "azurerm_service_plan" "main" {
  name                = "asp-${local.name}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  os_type             = "Linux"
  # B1 supports VNet integration and WebSockets. One instance: rooms live in
  # process memory, so a second instance needs Web PubSub first.
  sku_name     = "B1"
  worker_count = 1
  tags         = local.tags
}

resource "azurerm_linux_web_app" "main" {
  name                      = "app-${local.name}"
  resource_group_name       = azurerm_resource_group.main.name
  location                  = azurerm_resource_group.main.location
  service_plan_id           = azurerm_service_plan.main.id
  https_only                = true
  virtual_network_subnet_id = azurerm_subnet.app.id
  # Session affinity is irrelevant with one instance and misleading with more.
  client_affinity_enabled = false

  identity {
    type = "SystemAssigned"
  }

  site_config {
    always_on                               = true
    websockets_enabled                      = true
    ftps_state                              = "Disabled"
    http2_enabled                           = true
    minimum_tls_version                     = "1.2"
    vnet_route_all_enabled                  = true
    health_check_path                       = "/api/health"
    health_check_eviction_time_in_min       = 5
    container_registry_use_managed_identity = true

    # Restart a wedged process. Rooms are rebuilt from the update log when
    # clients reconnect, so a recycle costs at most one 250 ms batch.
    auto_heal_setting {
      action {
        action_type                    = "Recycle"
        minimum_process_execution_time = "00:05:00"
      }
      trigger {
        status_code {
          count             = 20
          interval          = "00:05:00"
          status_code_range = "500-599"
        }
      }
    }

    application_stack {
      docker_image_name   = "tidewall:${var.image_tag}"
      docker_registry_url = "https://${azurerm_container_registry.main.login_server}"
    }
  }

  app_settings = {
    PORT                    = "8080"
    HOST                    = "0.0.0.0"
    WEBSITES_PORT           = "8080"
    TIDEWALL_BLOB_ACCOUNT   = azurerm_storage_account.boards.primary_blob_endpoint
    TIDEWALL_BLOB_CONTAINER = azurerm_storage_container.boards.name
  }

  logs {
    detailed_error_messages = false
    failed_request_tracing  = false
    http_logs {
      file_system {
        retention_in_days = 7
        retention_in_mb   = 35
      }
    }
  }

  tags = local.tags
}

resource "azurerm_role_assignment" "app_pull" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_linux_web_app.main.identity[0].principal_id
}

# Scoped to the one container, not the whole account.
resource "azurerm_role_assignment" "app_blobs" {
  scope                = azurerm_storage_container.boards.id
  role_definition_name = "Storage Blob Data Contributor"
  principal_id         = azurerm_linux_web_app.main.identity[0].principal_id
}

resource "azurerm_monitor_diagnostic_setting" "app" {
  name                       = "to-log-analytics"
  target_resource_id         = azurerm_linux_web_app.main.id
  log_analytics_workspace_id = azurerm_log_analytics_workspace.main.id

  enabled_log {
    category = "AppServiceConsoleLogs"
  }
  enabled_log {
    category = "AppServiceHTTPLogs"
  }
  enabled_metric {
    category = "AllMetrics"
  }
}

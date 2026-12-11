# Scale-out path, off by default. With Web PubSub, browsers connect to the
# service and join a group per board; each app instance subscribes to the
# groups of the boards it is logging. See docs/architecture.md.

resource "azurerm_web_pubsub" "main" {
  count               = var.enable_web_pubsub ? 1 : 0
  name                = "wps-${local.name}"
  resource_group_name = azurerm_resource_group.main.name
  location            = azurerm_resource_group.main.location
  sku                 = "Standard_S1"
  capacity            = 1
  local_auth_enabled  = false

  identity {
    type = "SystemAssigned"
  }

  tags = local.tags
}

resource "azurerm_role_assignment" "app_pubsub" {
  count                = var.enable_web_pubsub ? 1 : 0
  scope                = azurerm_web_pubsub.main[0].id
  role_definition_name = "Web PubSub Service Owner"
  principal_id         = azurerm_linux_web_app.main.identity[0].principal_id
}

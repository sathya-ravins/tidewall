output "app_url" {
  value = "https://${azurerm_linux_web_app.main.default_hostname}"
}

output "registry_login_server" {
  value = azurerm_container_registry.main.login_server
}

output "storage_account" {
  value = azurerm_storage_account.boards.name
}

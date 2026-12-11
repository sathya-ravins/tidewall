variable "subscription_id" {
  type        = string
  description = "Azure subscription to deploy into."
}

variable "project" {
  type    = string
  default = "tidewall"
}

variable "environment" {
  type    = string
  default = "dev"
}

variable "location" {
  type    = string
  default = "uksouth"
}

variable "alert_email" {
  type        = string
  description = "Receives budget alerts."
}

variable "monthly_budget_gbp" {
  type    = number
  default = 30
}

variable "image_tag" {
  type        = string
  description = "Tag of the tidewall image in the registry, normally the git commit SHA."
}

variable "enable_web_pubsub" {
  type        = bool
  default     = false
  description = "Provision Web PubSub for running more than one app instance (see docs/architecture.md)."
}

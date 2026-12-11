# 5. Azure deploy shape: one App Service container, Blob Storage, no Cosmos DB

Date: 2026-12-11

## Status

Accepted (not applied: no Azure subscription yet)

## Context

The spec listed Web PubSub, App Service, Cosmos DB and Blob Storage. The app as built
keeps rooms in process memory and writes everything (log and checkpoints) to one
`LogStore`.

## Decision

- One Linux App Service (B1) running the container from `Dockerfile`, which serves the
  web app, the history API and the WebSocket rooms. WebSockets, HTTPS only, TLS 1.2,
  FTPS off, VNet integration with all outbound traffic routed through the VNet.
- Blob Storage for the log, reached with the app's managed identity
  (Storage Blob Data Contributor on the one container). Shared keys are disabled and
  the account only accepts traffic from the app subnet's service endpoint.
- Container Registry (Basic) with pull through the managed identity, no admin user.
- Cosmos DB is left out. Nothing in the app needs queries across boards. A board list
  or search page would be the reason to add it.
- Web PubSub is in `infra/pubsub.tf` behind `enable_web_pubsub` (default off). It is
  needed only to run more than one instance; see docs/architecture.md.
- A resource group budget with alerts at 50% actual and 100% forecast.

## Consequences

- One instance is a single point of failure. A restart drops every connection; the
  clients reconnect and reload from the log.
- A rough monthly cost in UK South: B1 plan, Basic registry, a few GB of ZRS blob
  storage and Log Analytics at under 1 GB a day. Check the Azure pricing calculator
  before applying; no figure is quoted here because none has been measured.

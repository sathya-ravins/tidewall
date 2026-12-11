# tidewall

A shared whiteboard you can rewind like a video and branch from any moment, with chat
threads pinned to places on the board.

![Two people on one board: strokes in three colours and the other person's named pixel cursor](docs/images/board.png)

*A real capture from the Playwright screenshot run: Turbo Koi's view, with Neon Otter's
cursor.*

## What it does

- **Live drawing.** Pen, eraser and move tools. Strokes are drawn with
  perfect-freehand and sync while they are being drawn, not at pointer-up. Each board
  is a Yjs document, so two people editing at once always end up with the same board.
- **Presence.** Everyone on the board sees each other's named pixel cursor and an
  avatar list, and hears a short chirp when someone joins (can be muted).
- **Rewind and fork.** Every change is kept in an update log. The rewind bar scrubs or
  plays the board through time, and "Fork from here" copies the board as it was at
  that point into a new board that records where it came from.
- **Anchored threads.** The comment tool pins a thread to a region of the board. The
  thread remembers which strokes were there. If someone later moves or erases them,
  the pin follows the strokes, the thread gets a "Shapes moved" or "Shapes erased"
  label and moves to a "Needs a look" list, so the discussion keeps its context.

![Rewind bar halfway through a board's history](docs/images/rewind.png)

![A thread flagged after its arrow was moved, with a reply](docs/images/threads.png)

## How it fits together

```mermaid
flowchart LR
  browser[SolidJS app<br/>Y.Doc] <-- "y-websocket protocol" --> room[Fastify room<br/>Y.Doc + presence]
  browser -- "timeline, state, fork" --> api[History API]
  room -- "250 ms batches" --> log[(Update log + checkpoints<br/>files or Blob Storage)]
  api --> log
```

- The server is a small y-websocket compatible relay written for this project
  ([ADR 0002](docs/decisions/0002-own-sync-server.md)). It drops presence states that
  fail validation, disconnects clients that fall more than 4 MB behind, and closes
  sockets that send malformed binary.
- Updates arriving within 250 ms are merged into one log entry, and every 200 entries a
  checkpoint of the whole board is written, so any past state is one checkpoint plus
  at most 199 entries ([ADR 0004](docs/decisions/0004-update-log-and-checkpoints.md)).
- The log store is a directory per board locally and Azure Blob Storage (append blob
  plus checkpoint blobs) in the cloud. The Blob store is tested against Azurite in CI.
- Azure design: one App Service container, Blob Storage through a managed identity and
  a service endpoint, Container Registry, a budget alert; Web PubSub is described as the
  scale-out path and kept off ([ADR 0005](docs/decisions/0005-azure-deploy-shape.md)).
  The Terraform validates and passes tflint and trivy but has not been applied.

More in [docs/architecture.md](docs/architecture.md), including how concurrent erase,
draw and move resolve and how this would scale past one instance.

## Running locally

Needs Node 24 or later.

```bash
npm ci
npm run dev:server     # board server on 127.0.0.1:8787, boards saved under server/.data/
npm run dev:web        # http://localhost:5173
```

Open the printed URL; it adds `?board=<id>` to the address. Open the same address in a
second window (or a private window, so it gets its own name) to see both sides.

To keep boards in Azurite instead of files:

```bash
npx -y -p azurite@3.38.0 azurite-blob --inMemoryPersistence
TIDEWALL_BLOB_CONNECTION=UseDevelopmentStorage=true npm run dev:server
```

Or as one container: `docker build -t tidewall . && docker run -p 8080:8080 tidewall`,
then http://localhost:8080.

## Tests

```bash
npm run lint           # ESLint (no warnings allowed) and Prettier
npm run typecheck
npm test               # Vitest: board model, server, web helpers
npx playwright install chromium && npm run test:e2e   # two browser contexts
```

The Blob store tests run when `AZURITE=1` is set and Azurite is listening on port 10000.

The last recorded run is in [docs/results/test-run-2026-12-11.md](docs/results/test-run-2026-12-11.md):
75 Vitest tests at 92.8% line coverage (with Azurite) and 4 Playwright paths.
[docs/results/update-log-2026-12-11.md](docs/results/update-log-2026-12-11.md) measures
what batching does to the log on a simulated drawing session.

## Deploying to Azure (not done yet)

Needs an Azure subscription and the Azure CLI signed in. Check the cost in the Azure
pricing calculator first; ADR 0005 lists what gets created.

```bash
cd infra
cp terraform.tfvars.example terraform.tfvars   # subscription_id, alert_email, image_tag
terraform init
terraform apply -target=azurerm_container_registry.main   # the registry must exist before the push
az acr login --name "$(terraform output -raw registry_login_server)"
docker build -t "$(terraform output -raw registry_login_server)/tidewall:<image_tag>" ..
docker push "$(terraform output -raw registry_login_server)/tidewall:<image_tag>"
terraform plan    # review, then
terraform apply
```

Teardown: `terraform destroy`. That deletes the storage account and every board in it; blob soft delete does not outlive the account.

## Known gaps

- No sign-in. Anyone with a board id can join, draw and fork it.
- The update log is never compacted, and a board's append blob fills after 50,000
  appends (about 3.5 hours of continuous drawing). Neither is handled yet.
- No pan or zoom: the board is the size of the window.
- Two people moving the same stroke at the same moment: one move is kept, not both
  (a unit test pins down which).
- One server instance only. Rooms are in memory, so a second instance needs routing
  by board or Web PubSub first.
- Nothing has been deployed to Azure.

## What I learned

### Technical

### Design decisions I'd revisit

### What surprised me

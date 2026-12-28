# Scaling

What scales in a Xynolog stack, what deliberately does not, and which signals tell you it is
time. Xynolog ships container images and selects behavior from config
([DEPLOYMENT.md](./DEPLOYMENT.md), [CONFIGURATION.md](./CONFIGURATION.md)); scheduling those
containers — and what that costs — is your platform's business, so this guide is written in
replicas and drivers, not instance types.

For real-time scaling signals, the OTel metrics described in
[Observability](./OBSERVABILITY.md) are the authoritative source —
particularly `xynolog.job.queue.size` (worker fan-out trigger),
`xynolog.inference.duration` (how long a model takes the worker and the librarian),
`xynolog.gather.degraded` (gathers the graph or the vector index was too far behind for), and
`xynolog.sse.subscribers` (concurrent client load).

## What scales, per service

| Service | Replicas | How, and why |
|---|---|---|
| gateway | N | Behind a load balancer, once the signal plane is broker-backed (`signal.type: nats`). No session affinity: reply ownership is shared across replicas, reconnect recovery answers from any of them, and replay reads the Archivist. Full requirements: [More than one gateway](./DEPLOYMENT.md#more-than-one-gateway). |
| worker | N | Workers claim jobs from the dispatcher over the bus, and the dispatcher gives each job to one holder at a time, however many workers compete. No clock takes a job back. A worker that is stopped gives back what it holds; one that is killed says so when it next starts, and until then nobody else gets its jobs, unless it is switched off, which gives them back. Each process needs an account of its own: a worker that starts ends what its account still holds, so a second process on one account would end the first one's jobs. The worker is the one service built to run off-host: no mount, no broker credential, only network addresses — the gateway, for the bus and for bytes, and an inference provider — so a pool can live on a GPU box the rest of the stack never shares, and a worker that is not yours joins by an account at the issuer ([Admitting a worker someone else runs](./AUTHENTICATION.md#admitting-a-worker-someone-else-runs)). On one machine, add a worker for each process ([Adding a worker](./CONFIGURATION.md#adding-a-worker)); each may take the memory `workers.yaml` states. More of them read no more PDFs, since only `local` does that. |
| archivist | 1 | The single writer of the git-backed record, which is the system of record. This is a design invariant, not a capacity limit. |
| weaver | 1 | Owns the graph projection: follows the record, a cursor for each resource's log and a sweep of the record at boot and on each reopened stream. Derived state — rebuildable, never authoritative. |
| smelter | 1 | Owns the vector projection, same shape as the weaver. |
| librarian | 1 | A reader over the indices the projectors maintain; it owns no store. |
| dispatcher | 1 | Owns the job queue and answers `job:*`. It subscribes to the bus as a fan-out client, so a second would answer every request a second time; the launcher runs one. |

The split is deliberate: everything on the request path (gateway, worker) replicates,
while the record, its projections, and the job queue each have exactly one writer. Write throughput to the
record scales vertically with the Archivist; read throughput scales with gateway replicas and
the projections.

## Infrastructure

- **PostgreSQL** — Keycloak's, holding the realm and nothing of Xynolog's; the gateway keeps no
  rows and opens no connection. Scale it with the issuer, or hand it to a managed service.
- **Neo4j and Qdrant** — the graph and vector indices. Derived state: sizeable, but
  rebuildable from the record. Managed equivalents work; durable volumes either way
  ([BACKUP.md](./BACKUP.md)).
- **NATS** — one server carries both broker primitives: JetStream streams for the dispatcher's
  job queue (durable `/data` volume) and core subjects for the gateway's signal plane. It needs failover more
  than it needs scale; a single server serves many gateway replicas.
- **Ollama** — local inference and embeddings. Inference concurrency, not user count, is its
  load; the anthropic Inference document moves LLM inference to the API and leaves embeddings local.
- **The KB working tree, with the event log under `.xynolog/`** — the system of record, mounted by the
  Archivist alone. Growth here is repository growth; it survives every container replacement.

## Scaling signals

- `xynolog.job.queue.size` climbing and staying up: add workers.
- `xynolog.sse.subscribers` per gateway replica approaching your tested ceiling: add gateway
  replicas (select the broker drivers first).
- `xynolog.inference.duration` p95 rising from `xynolog-librarian`: the model its searches and
  gathers ask is the bottleneck — give it more resources. The librarian reports no time of
  its own for a search or a gather.
- `xynolog.gather.degraded` rising with `projection` `graph` or `vectors`: the weaver or the
  smelter is not keeping up with the record. The smelter's `/health` says how it follows the
  record, under `following`: whether its sweep is done, how many resources' logs a failing
  event has stopped until the next sweep, and `streamDrops`, how many times its stream
  dropped, after each of which it sweeps the record for what it was not sent. The weaver's says
  the same under `following`, and how its reconcile ended; neither says how many events it has
  waiting.

## What adding replicas does not fix

- **Record write throughput** — one Archivist appends the event log. This is the system of
  record's integrity model.
- **Projection lag** — one weaver, one smelter. Lag is a rebuild/catch-up speed problem: faster
  storage and CPU for the projector and its index, not more copies of it.
- **Inference latency** — scale Ollama's hardware or use API inference.

## Cost

Xynolog's images are ordinary containers; cost is determined by the platform that schedules
them and the managed services you substitute. A laptop runs the whole stack; so does one VM
with Docker; so does a scheduler with the replica table above. Price the platform, not
Xynolog.

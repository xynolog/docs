# Troubleshooting

Diagnosing a Xynolog stack: reading logs, checking health, and resolving the failures that actually happen.

This guide is written for a stack the launcher runs. On [your own platform](DEPLOYMENT.md#your-own-platform) the failures are the same, and your platform's logs and probes stand in for the launcher's commands.

For protocol-level diagnostics — distributed traces across processes, RED metrics, the `busLog` grep timeline, and trace-correlated log fields — see [Observability](OBSERVABILITY.md). Every structured log line is auto-tagged with `trace_id` and `span_id` when an OTel exporter is configured, so you can filter by those fields to jump from a failing log line to the trace span tree.

## First three commands

Almost every investigation starts here:

```bash
xynolog status                     # What is up, and what is healthy
xynolog logs                       # Follow the Xynolog services
xynolog logs --service gateway     # Follow one
```

`xynolog status` reports each service's container state (running, exited or absent, across every installed runtime) and the result of [its health probe](../services/OVERVIEW.md#health). To use it as a gate in a script, name what you mean with `--root`, `--repo` or `--service`: those forms exit 0 only when what they name is healthy. The plain report covers every knowledge base here, and the services they share, and exits 0 whenever it ran.

`xynolog status --verbose` adds the launcher's own paths on this machine (its state, its log, the staged configs, the model cache), and each knowledge base's stores with what each takes on disk. Orphaned state is called out with the `clean` command that removes it.

`xynolog logs` follows the Xynolog services, each line prefixed with its service. With `--service` it follows any one of [the launcher's names](../services/OVERVIEW.md#the-launchers-names), infrastructure included. Ctrl-C stops the following, not the stack.

Containers run without `--rm`, deliberately: a crashed container stays inspectable and its logs survive. If a service shows as `exited`, its logs are still there.

## Reaching into a container

The launcher has no `exec` verb. Use your container engine. A knowledge base's containers are named `xynolog-<kb>-<product>`, where `<kb>` is its did:web domain made safe for a name; the shared ones, such as Keycloak, are `xynolog-<name>`, and a worker is `xynolog-worker-<name>` ([the launcher's names](../services/OVERVIEW.md#the-launchers-names)):

```bash
container exec -it xynolog-<kb>-gateway sh   # or docker exec / podman exec
container ps --all | grep xynolog
container inspect xynolog-<kb>-gateway
```

## Common failures

### The stack starts but nothing responds

```bash
xynolog status
```

Read which service is unhealthy before anything else. What looks like a fault of the application you work in is usually the gateway's or the issuer's.

If the gateway shows `exited`, read its logs — it starts no subprocesses of its own and has no database to reach, so the cause is in the server's own startup. Its `CMD` is the gateway binary and nothing else: no migration step, and nothing that can fail before the process begins.

```bash
xynolog logs --service gateway
```

### Gateway container exits immediately

Its startup contract is strict: each unmet requirement stops it before it listens, and the output names what is missing.

| Missing or wrong | What it says |
|---|---|
| `--config`, the document's path (the image passes `/etc/xynolog/gateway.json`) | `The gateway's configuration document is not named: start it with --config <path>` |
| The configuration document at that path | `Cannot read the gateway's configuration document at …` — the launcher writes it; check the mount |
| A member of that document | ``… is not a gateway configuration document (GatewayConfig): it has no `identity.subjectClaim` ``, or ``… its `port` is malformed``: the first fault found, by the way to its member |
| `JWT_SECRET`, or a key in it under 32 characters | `JWT_SECRET is not set …` / `JWT_SECRET must be at least 32 characters long …` |
| `XYNOLOG_OIDC_CLIENT_ID` / `XYNOLOG_OIDC_CLIENT_SECRET` | `… not set — this gateway has no service account …` — see below |
| A broker credential variable the document names (`signal.userEnv`, `signal.passwordEnv`) | `/signal/userEnv names the environment variable …, which is not set` |
| The broker, under `signal.type: nats` | `cannot connect to the NATS broker at …`, `The broker is unreachable …`, or `… it must run with JetStream enabled.` |
| Routes and spec in agreement (a build defect, not configuration) | `The gateway's routes are not its spec's operations:` followed by each difference |

See [CONFIGURATION.md](CONFIGURATION.md) for where each of these comes from.

### `xynolog start` refuses at the identity preflight

A start proves every account and every sign-in client at the issuer before it starts anything, and refuses rather than start services that cannot authenticate. In a realm the launcher runs it first brings Xynolog's own accounts up to date by itself ([At the issuer](AUTHENTICATION.md#at-the-issuer)), so a refusal there is about something a start leaves alone. It names the account, what is wrong, and the repair:

| What the start says | What to do |
|---|---|
| It could not bring the accounts up to date, or did not look | Keycloak's admin refused the launcher: see [the next section](#xynolog-start-xynolog-useradd-or-xynolog-identity-sync-is-refused-at-the-admin-login) |
| Keycloak holds a service's client with another secret, or disabled | Delete the client in the admin console, and start again: the start creates it |
| `xynolog-worker-<name>` holds a key this machine did not give it | Two machines that run one knowledge base each call its own worker `local`. If somebody else runs that worker, switch this machine's off here (`xynolog worker kb remove --worker <name>`) and add one with a name of its own ([Adding a worker](CONFIGURATION.md#adding-a-worker)). If it was this machine's, from before its key was made again, give the account the present key: `xynolog worker key --worker <name> > worker-key.json`, then `xynolog identity grant <name> --key worker-key.json` |
| A token does not say what this start has just set | Something else at the realm changes it: look for a client scope that does |
| The realm allows the implicit flow | `xynolog identity sync` |
| A warning, with which the start goes on: the realm will not redirect to a loopback address | `xynolog identity sync`. Until then no application can sign a person in. `xynolog login` can: it needs no redirect |

`xynolog identity sync` needs the shared Keycloak running, and its bootstrap admin password (`$KC_BOOTSTRAP_ADMIN_PASSWORD`, else the one the launcher keeps for the machine). It reaches launcher-run realms only. For your own issuer the refusal names the clients to create, and what their tokens must say.

### `xynolog start`, `xynolog useradd` or `xynolog identity sync` is refused at the admin login

Each signs in to Keycloak's own admin, in its `master` realm, from this machine. A start does so to create the knowledge base's realm, and to see whether its accounts are up to date. Where the realm exists and they are, a start that is refused warns and goes on. The error carries Keycloak's reason:

- **`Invalid user credentials`** — the bootstrap admin password is not the one the realms' database was created with. Keycloak creates that admin on its first boot only; the launcher keeps the password for the machine, in `shared/keycloak-admin-password` under its data home, and `$KC_BOOTSTRAP_ADMIN_PASSWORD` overrides it. If nobody has the first password any more, give the admin the one the launcher keeps, through a second admin made inside the running container. Open a shell there with your container engine:

  ```bash
  container exec -it xynolog-keycloak bash
  ```

  Then, in that shell. The first command makes the second admin and asks for a password of your choosing, the second asks for that password again, and the third asks for the new password of `admin`: give it the one in `shared/keycloak-admin-password`. The last deletes the second admin.

  ```bash
  cd /opt/keycloak/bin
  ./kc.sh bootstrap-admin user --username rescue
  ./kcadm.sh config credentials --server http://localhost:8080 --realm master --user rescue
  ./kcadm.sh set-password -r master --username admin
  ./kcadm.sh delete users/$(./kcadm.sh get users -r master -q username=rescue --fields id --format csv --noquotes) -r master
  ```

  No realm and no account is lost, and Keycloak keeps running.
- **`HTTPS required`** — the master realm accepts plain HTTP only from an address it counts as private, and some runtimes deliver this machine's connections from one it does not (Docker Desktop does). `xynolog start` lets the master realm answer plain HTTP, from inside the Keycloak container, every time it starts one, and warns when it cannot.

### A service never picks up work

Every service authenticates at the knowledge base's issuer as its own account (client credentials), and presents that token to the gateway. The issuer may refuse the grant (wrong or missing `XYNOLOG_OIDC_CLIENT_SECRET`, a worker key the realm does not hold, or a realm created without the client), or the gateway may refuse the token (another audience, or a realm whose clients do not carry the `kind` claim, which `xynolog start` refuses up front).

```bash
xynolog logs --service worker | grep -iE "token|auth|oidc|client"
```

A worker needs no role to take a job. Its account must not carry `xynolog-service`: a start takes that off in a realm the launcher runs, and refuses it at an issuer you run.

A job stays `running` with a worker that was killed, and no other worker gets it. Start that worker again: it ends what it held, and the job is tried again if it may be. If you don't want that worker back, and it is this machine's, switch it off here while the stack runs (`xynolog worker kb remove --worker <name>`): the launcher gives back what it held, and another worker can take it. If somebody else's worker is gone for good, ask for the job anew. The old one stays with that worker, and `xynolog status` goes on counting it.

A worker that takes no job, and logs `what the agent is called could not be said there`, is older than its account: a knowledge base's issuer says what a worker is called, and this one still tries to say it. Name the launcher's images release in the workers' document ([Upgrading a stack](MAINTENANCE.md#upgrading-a-stack)).

`xynolog start` runs an identity preflight that proves every service account against the realm before starting anything, so a fresh start names the failing client — and [the repair](#xynolog-start-refuses-at-the-identity-preflight) — up front.

`xynolog worker list` says where each worker is on: one that is off for a knowledge base takes no job there, and its account is locked. `xynolog logs --worker <name>` follows one worker, and `--service worker` every one.

A worker restarted with `xynolog start --worker <name>` is handed its key again and the same document, so it rejoins with nothing to recover. One started by hand must be given that key as `XYNOLOG_OIDC_CLIENT_KEY`; its document names the client it signs in as at each knowledge base.

### A scan has the wrong letters, or no text

A scanned PDF is read in the language its resource states, and in English where it states none. Which one it was read in is in the resource's description, in the entry whose `rel` is `anchored-text`: the version of `tesseract` there ends in the language data, such as `+deu-19d219bb` for German.

```bash
curl -H "Authorization: Bearer $TOKEN" -H 'Accept: application/ld+json' "$GATEWAY/resources/$RESOURCE_ID"
```

- **The wrong letters.** The resource states another language than the scan is in. That can't be changed: add a copy of the file, under another name, [with the right language](../../analyst/FEATURES.md#scans-and-the-language-they-are-in).
- **The right language, and still the wrong letters.** A worker's image from before scans were read by their language read it as English. A text that is there stays when the image is upgraded, so this too takes a copy. If the data named there is the right one, the scan itself is hard to read.
- **No text, and `language-not-taken`.** The worker has no data for that language, and doesn't read it as another. No setting changes that.
- **No text yet.** No worker has read it. [`local` reads the PDFs](CONFIGURATION.md#the-workers), so see whether it is on and running.

### Commands fail, or real-time updates stop

Suspect the broker. If it is down, the gateway keeps serving and **`/api/health` stays 200**, because it does not check the broker. But every emit is refused with 503, and open streams carry no frames.

```bash
container ps --all | grep xynolog-<kb>-nats
xynolog logs --service gateway | grep -iE "BROKER-DOWN|BROKER-RECONNECTED"
```

`[signal BROKER-DOWN]` with no later `[signal BROKER-RECONNECTED]` confirms the outage. Until it reconnects, the gateway refuses every emit with 503 rather than accepting frames it could not deliver; open streams stay open and carry frames again once it does. **Nothing restarts the broker for you** — it is a stock third-party image, outside the launcher's process supervision. Bring it back with `xynolog start --service messaging` (or start the container directly); the gateway reconnects on its own, no gateway restart. A gateway that has been up since before the broker returned recovers without intervention — the client retries indefinitely by design.

If `xynolog status` shows the stack green while emits still fail, the served-health/wedged-bus gap above is why; trust the `BROKER-DOWN` breadcrumb over the health line.

### Database connection failures

```bash
container ps --all | grep xynolog-postgres
container exec xynolog-postgres pg_isready -U postgres
xynolog logs --service identity-store
xynolog logs --service identity
```

The only thing that connects to this PostgreSQL is Keycloak, so a database failure shows as people being unable to sign in. A full `xynolog start` does not race the database: it waits for PostgreSQL to open its port and to be reachable from inside a container before it starts anything that depends on it, and prints the database's logs if that wait times out. So on a start the launcher manages, "Keycloak came up before the database was ready" is a bug worth reporting, not something to retry.

Two cases where you *are* on your own:

- **`xynolog start --service gateway`** restarts one service without re-checking its dependencies. The gateway itself needs no database, but it does need the issuer: restart it while Keycloak is down and it cannot verify a token.
- **A database somebody else runs** (`spec.database.external` in the issuer's document) is checked for reachability but never waited on. The launcher does not own its lifecycle.

Xynolog keeps no schema of its own here — this PostgreSQL is Keycloak's. See the [Database Guide](DATABASE.md).

### Port already in use

`xynolog start` checks the ports every role needs before it starts anything, and refuses rather than half-starting. The ports are in [the service catalog](../services/OVERVIEW.md), on the knowledge base's port block: 10 higher for each block after the first ([Ports](../LOCAL-XYNOLOG.md#ports)). To see what holds one:

```bash
lsof -i :4000
```

A stale container from a previous run is the most common squatter — and stopping via the *wrong* runtime is a silent no-op that leaves the real stack running. A bare `xynolog stop` sweeps every installed runtime, which is why it is the safe form:

```bash
xynolog stop                    # Sweeps every installed runtime
xynolog stop --runtime docker   # Only if you mean exactly that one
```

`xynolog settings keycloak-port` moves Keycloak's port.

### Graph or vectors unavailable

Neither is optional at start: the Weaver and the Librarian each connect to the graph when they start, the Smelter and the Librarian each connect to the vector store, and a service that cannot connect exits. When one becomes unavailable under a running stack, writes and Browse's reads of the record continue, and what the lost store answers does not:

- **Graph.** Graph queries fail: a search of resources by text, what refers to a resource, candidate search for a reference, and the graph neighborhood of a gathered context. The Weaver logs and counts each apply that fails, and catches up at its next start. See [the Librarian's waits](https://github.com/xynolog/protocol/blob/main/contract/LIBRARIAN.md#the-waits).
- **Vectors.** A search that matches nothing by text answers with nothing rather than with similar resources, Match ranks its candidates without semantic similarity, and a context gathered around an annotation comes without `semanticContext`; a context gathered around a resource fails. The Smelter logs each index write that fails, and reconciles the index against the catalog at its next start.

```bash
xynolog logs --service graph
curl -s http://localhost:7474                  # On port block 1: 7484
curl -s http://192.168.64.1:6330/readyz        # The shared Qdrant. A knowledge base's own: 6333, on port block 1 6343. Under Docker or Podman: localhost
```

### Qdrant refuses the smelter or the librarian

Qdrant answers `401` to a request that carries no key, or one that is neither its API key nor a token, and `403` to a token signed with another key or one whose claims do not cover the request: the librarian's reads its own knowledge base's collections and writes nothing ([Secrets](../services/SECRETS.md#values-the-launcher-keeps)). Its readiness, `/readyz`, needs neither, so a Qdrant that answers there can still refuse every service.

- **A key lost while the shared Qdrant runs.** When the machine's `qdrant-api-key` is deleted while the shared Qdrant runs, the next start generates a new key, and Qdrant, which booted with the old one and keeps no key in its store, refuses it. A start that would keep the shared Qdrant asks it with the machine's key first:
  - When no other knowledge base's stack is recorded on it, the start says so and runs it afresh under the new key.
  - When others are, the start is refused and names their roots, since their services hold tokens signed with the old key. Stop them, start this knowledge base, which runs the shared Qdrant afresh, then start each of them again:

  ```bash
  xynolog stop --root <path>       # Each knowledge base the refusal names
  xynolog start                    # This one
  xynolog start --root <path>      # Each of them again
  ```

  A knowledge base's own Qdrant restarts with its stack, so a `xynolog stop` and `xynolog start` there is enough.
- **Somebody else's Qdrant.** Its tokens are its operator's. A `403` means the token is not signed with that Qdrant's key, or does not claim what [`token_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/vectors/token_cases.ml) states for the service.

```bash
xynolog logs --service smelter | grep -iE "qdrant|401|403"
xynolog logs --service librarian | grep -iE "qdrant|401|403"
```

### Inference failures

With an Anthropic Inference document, the launcher must be able to find `ANTHROPIC_API_KEY`: exported, or registered with `xynolog settings secret set ANTHROPIC_API_KEY`. With an Ollama one, the model has to be present. An Ollama the stack runs in a container under Apple `container` answers at `192.168.64.1` rather than `localhost` ([Ports](../LOCAL-XYNOLOG.md#ports)):

```bash
curl -s http://localhost:11434/api/version
curl -s http://localhost:11434/api/tags        # Which models are present
xynolog logs --service worker | grep -iE "inference|model"
```

### Authentication and sign-in failures

Sign-in happens at the issuer, so a failed sign-in is in its logs, and the gateway is never contacted:

```bash
xynolog logs --service identity
```

A request the gateway refuses with 401 is in the gateway's:

```bash
xynolog logs --service gateway | grep -iE "401|token"
```

The usual causes of a 401, and what each looks like, are in [Authentication](AUTHENTICATION.md#troubleshooting). Accounts are created with `xynolog useradd`.

### "Missing documents" after a restart

Check the event log before concluding data was lost. It is [in the KB's git repo](../PROJECT-LAYOUT.md#the-event-log), and it is the system of record; the graph, the vector store, and the materialized views are all projections of it. Untracked event files are not disposable, and deleted ones are recoverable:

```bash
cd /path/to/kb
git status .xyno
git log --all -- .xyno
git restore --source=<commit> .xyno/<file>
```

A projection that disagrees with the event log is a bug in the projection, not missing data. The archivist rebuilds the views from the log every time it starts.

### The archivist refuses over events where no log is kept

The archivist exits as it starts, and `xynolog logs --service archivist` says why:

```
[fatal] The knowledge base at /kb holds events where no log is kept, in .xyno/resources/__system__/events-000001.jsonl. Nothing was changed. Move that log to its place, or delete it, and start again.
```

It starts only when every event file of the knowledge base is in [a stream's folder](../PROJECT-LAYOUT.md#the-event-log). Events anywhere else would be in no view and no answer, and nothing would say so. What to do depends on the file it names:

| The file is | What to do |
|---|---|
| In `events/`, or in `resources/__system__/` | Images 26.12.1 or older last ran this knowledge base. Follow [the steps for its record](MAINTENANCE.md#from-images-26121-or-older) from the first one. They save the vocabulary before they delete the folder |
| In a stream's folder that was moved or renamed | Put the folder back. `git status .xyno` shows where it was |
| A copy of a stream | Move the copy out of the knowledge base's folder |
| In a folder that the layout does not list | Newer images have run this knowledge base. Name their release in the stack's documents ([Upgrading a stack](MAINTENANCE.md#upgrading-a-stack)) |

### An image-version mismatch on start

`xynolog start` refuses to bring up a database whose persisted state was written by a different image version, and names the `xynolog clean` that clears it. That refusal is protecting you from a corrupt store — read it before reaching for the workaround.

The issuer's PostgreSQL is the one it most often names, and it keeps every knowledge base's realm here. Its clean is refused until no knowledge base runs and the issuer is stopped, and says which is still running:

```bash
xynolog stop                     # In each knowledge base here; the last stops the issuer
xynolog clean --shared --store identity-store --dry-run   # What would go, and how big
xynolog clean --shared --store identity-store
xynolog start
```

The issuer's passwords stay, so its next boot reuses them. Each knowledge base's next start creates its realm afresh, with no accounts in it; add them again with `xynolog useradd`.

The shared Qdrant's store is the other one every knowledge base here shares: a start that names another Qdrant image than the one that wrote it is refused. Its clean is refused until no knowledge base that names it runs and it is stopped; each one's next start indexes its resources again:

```bash
xynolog stop                     # In each knowledge base that names the shared Qdrant
xynolog stop --service vectors   # The shared Qdrant itself, when another knowledge base runs
xynolog clean --shared --store vectors --dry-run
xynolog clean --shared --store vectors
xynolog start
```

## Emergency procedures

### Full restart

```bash
xynolog stop
xynolog start
```

Every store survives this by design. To discard them all, which also removes the knowledge base's realm at the issuer, with its accounts, its index at the shared Qdrant, and the secrets the launcher kept:

```bash
xynolog stop
xynolog clean
xynolog start
```

The realm is deleted through the shared Keycloak, and the index, its three collections, through the shared Qdrant. While another knowledge base here runs, the clean uses those. With none running, the clean runs each for its delete, which takes as long as its boot, and stops it again. A server recorded as running that does not answer is refused, since it keeps the other knowledge bases' realms and indexes: stop it, and the clean runs one of its own.

Neither touches the event log.

### Restart one service

```bash
xynolog start --service gateway
```

`--service` takes exactly one name.

### Capturing state for a bug report

```bash
xynolog status --verbose > status.txt
container inspect xynolog-<kb>-gateway > gateway-inspect.json
xynolog logs --service gateway > gateway.log 2>&1     # Ctrl-C when you have enough
```

Scrub secrets before attaching any of it: `JWT_SECRET`, `XYNOLOG_OIDC_CLIENT_SECRET`, `ANTHROPIC_API_KEY`, and database passwords all live in container environments.

## Dry-run anything

`xynolog start --dry-run` prints the exact runtime commands a real run would execute, without executing them. When the question is "what is the launcher actually doing", that is the authoritative answer — better than inferring it from documentation, including this page.

## Related

- [Observability](OBSERVABILITY.md) — traces, metrics, and the `busLog` timeline
- [Database Guide](DATABASE.md) — the PostgreSQL Keycloak uses; Xynolog keeps no schema
- [Configuration Guide](CONFIGURATION.md) — where every setting comes from
- [Authentication](AUTHENTICATION.md) — the issuer, tokens and their lifetimes
- [Container Topology](../CONTAINER-TOPOLOGY.md) — which container talks to which
- [Services Overview](../services/OVERVIEW.md) — ports, health probes, dependencies
- [Container Images](IMAGES.md) — versions, tags, attestations
- [Maintenance](MAINTENANCE.md) — routine operations
- [launcher README](https://github.com/xynolog/cli/blob/main/README.md) — every verb and flag

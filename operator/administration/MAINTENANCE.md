# Maintenance

Routine care of a running stack. For diagnosing a failure, see [Troubleshooting](TROUBLESHOOTING.md).

A stack the launcher runs has no scheduled chores. What needs attention:

| Concern | When | Why |
|---|---|---|
| [The event log](#the-event-log-is-the-thing-to-protect) | Continuously | It is the system of record |
| [Upgrades](#upgrading-a-stack) | When a version ships | New images; Xynolog has no schema to migrate |
| [Secret rotation](#secret-rotation) | On compromise, or by policy | Rotating a secret invalidates what it signed |
| [Disk](#persistent-state-and-disk) | Occasionally | Stores grow, and orphaned ones accumulate |
| [Logs](#log-review) | On a symptom | |

## The event log is the thing to protect

The event log in the knowledge base's working tree ([its folders](../PROJECT-LAYOUT.md#the-event-log)), with the content and the texts of PDFs beside it, is the system of record. The graph, the vector store and the views are derived from it, and none of them is worth backing up.

So most of maintenance is git discipline:

```bash
cd /path/to/kb
git status .xyno                  # uncommitted events are unprotected
git add .xyno && git commit -m "events"
git push
```

With `git.sync: true` in [the project file](CONFIGURATION.md#the-project-file), the archivist stages each event-log write as it makes it; committing and pushing are yours. Once committed, git's object hashes make tampering evident. Untracked event files are not disposable. If events seem to be missing, check git history before concluding anything was lost ([Troubleshooting](TROUBLESHOOTING.md#missing-documents-after-a-restart)).

To copy a whole knowledge base out, or bring one back, see [Backup](BACKUP.md). The stack's PostgreSQL holds the issuer's accounts and nothing of the knowledge base: back it up separately ([Database](DATABASE.md)).

## Upgrading a stack

**A knowledge base last run by images 26.12.1 or older** needs [some work on its record](#from-images-26121-or-older) before it starts on newer ones.

**Documents that launcher 26.12.1 or older wrote** need [two changes by hand](#from-launcher-26121-or-older), together with the newer launcher.

There is no schema migration: the gateway holds no database, and Keycloak manages its own schema. Upgrading is naming newer images, then stopping and starting:

1. **Upgrade the launcher**: `brew upgrade xynolog`.
2. **Name the images release it goes with** in every document that names one of Xynolog's images. A document is written once, at the release of the launcher that wrote it, and a newer launcher leaves it as it is.
   - **The workers' document** is this machine's, and serves every knowledge base here: `spec.worker.image` in the file `xynolog settings worker --path` names ([The workers' document](CONFIGURATION.md#the-workers-document)). If you never changed it, delete it, and `xynolog settings worker` writes it again and shows it: the release it names is the one the launcher goes with. `xynolog worker add` changes it too, so don't delete it once you have added a worker: its `spec.workers` is where they are.
   - **The knowledge base's own**, [its stack's documents](CONFIGURATION.md#the-stacks-documents): write the same release into each Xynolog `image`.
3. **Stop and start**, in each knowledge base:

   ```bash
   xynolog stop
   xynolog start      # pulls the images the documents name
   ```

Then watch the stack come up:

```bash
xynolog status
xynolog logs --service gateway
```

Three things a start may do on an upgrade:

- **Clear and rebuild a derived store.** When the image behind the graph, the vectors or the views has changed, the launcher says it is clearing that store, and the service that owns it rebuilds it from the event log.
- **Refuse over the database.** PostgreSQL's data is never cleared for you. If the Issuer document names a different database image than the one that wrote the data, the start refuses and names the fix ([Troubleshooting](TROUBLESHOOTING.md#an-image-version-mismatch-on-start)).
- **Bring the realm's accounts up to date.** When what a service's or a worker's account must carry has changed, the start changes it in the realm the launcher runs, and says so. It needs Keycloak's admin password for that, which the launcher keeps for the machine. A start that is refused there says why ([Troubleshooting](TROUBLESHOOTING.md#xynolog-start-refuses-at-the-identity-preflight)). At an issuer you run, the accounts are yours to change ([At the issuer](AUTHENTICATION.md#at-the-issuer)).

Upgrade the workers with the launcher. The launcher makes a worker's account for the worker of its own release, and an older one may do no job. A worker on another machine that serves this knowledge base is upgraded before it, by whoever runs it: one older than the knowledge base may take no job from it. A start warns when the workers' document names an older release than the launcher's.

### From launcher 26.12.1 or older

Two of a knowledge base's own documents have another form in newer launchers. A newer launcher refuses the old form, and an older one the new. So change them when you upgrade the launcher and not before, and everybody who starts this knowledge base upgrades at the same time. Do it once for each knowledge base:

1. **Remove the store of PDFs' texts,** while you still have the older launcher. A newer one has no such store, and leaves the folder where it is.

   ```bash
   xynolog stop
   xynolog clean --store anchored-text
   ```

2. **Rename the knowledge base's folder, and the one in it that holds its resources' events:**

   ```bash
   cd /path/to/kb
   git mv .xynolog .xyno
   git mv .xyno/events .xyno/resources
   ```

3. **In its `stack/index.yaml`,** delete the line `pdfsAtOnce` under `spec.smelter`.
4. **In each document of its `stack/inference/`,** also those you do not start on, move the engine of `yield` one level down, under `resource`. The provider and the model stay as they are:

   ```yaml
   spec:
     engines:
       jobs:
         yield:
           resource: { provider: anthropic, model: claude-sonnet-4-5 }   # before, it was directly under yield
   ```

5. **Upgrade the launcher, name the newer images, and start** as [above](#upgrading-a-stack).

A start on a document in the old form is refused, and names the file, the line and the fields there are.

**The worker you had is called `local` from then on,** with the same account at each knowledge base and a new key. So the first start of each knowledge base is refused, and prints the two commands that give the account its new key. Run them, and start again.

The list of what `local` serves begins empty:

- **Each knowledge base of this machine** is served again from its own next start.
- **One that somebody else runs** has to be added again. See which there are while you still have the older launcher, with `xynolog worker kb list`. `local` can't serve them any more, so [add a worker](CONFIGURATION.md#adding-a-worker), have its key granted there under the name the old one had, which keeps the account, and [add the knowledge base to it](AUTHENTICATION.md#what-the-workers-owner-does-with-it).

**From the first start on, `local` reads every PDF once,** the newest first. A scanned page takes some seconds, so many long scans take hours. Until its turn a PDF opens as before and search still finds what was indexed of it, but nobody can mark a passage in it by hand. Each text is a file of its resource and belongs to the record: commit it with the rest.

### From images 26.12.1 or older

Those images kept the entity types, the tag schemas, and what each person and agent is called in a folder `__system__/` among the resources' events. Newer ones keep each in [a stream of its own](../PROJECT-LAYOUT.md#the-event-log), and the archivist refuses to start while that folder is there. Nothing moves its lines for you: save the vocabulary, delete the folder, and add the vocabulary again. Do it once for each knowledge base, in one clone:

1. **Let the jobs finish or cancel them, take [the launcher's first two steps](#from-launcher-26121-or-older), and commit the record as it is.** Newer images can't read the old job queue, so a job that still waits or is under way is lost, and has to be asked for again. `xynolog status` counts both. For about a day after the upgrade the dispatcher logs `A stored job record that does not decode` for each job of the old queue, finished ones too, and then deletes it. That needs nothing from you. From then on, only git's history says who first added each type and schema, and when.

   ```bash
   cd /path/to/kb
   git add .xyno && git commit -m "The record before the upgrade"
   ```

2. **Save the entity types and the tag schemas** outside the knowledge base, with [`jq`](https://jqlang.org/). A schema registered more than once is saved as it last was, and a line that is no JSON is passed over, as the archivist does.

   ```bash
   cat .xyno/resources/__system__/events-*.jsonl |
     jq -rR 'fromjson? | select(.type == "frame:entity-type-added") | .payload.entityType' > ~/my-kb-entity-types.txt
   cat .xyno/resources/__system__/events-*.jsonl |
     jq -cR 'fromjson? | select(.type == "frame:tag-schema-added") | .payload.schema' |
     jq -sc 'group_by(.id)[] | last' > ~/my-kb-tag-schemas.jsonl
   ```

   Look at both files before you go on. The first has an entity type on each line, and the second a tag schema. The second is empty only if none was ever registered.

3. **Convert the lines that say what made something.** Newer images read them in another form. The script for it, and what to look at before you let it write, are in images' [`convert-instruments.sh`](https://github.com/xynolog/images/blob/main/archivist/tools/README.md#convert-instrumentssh). It builds its program from source, so it needs a clone of images and one of the SDK, each with its submodules. Check out the SDK at the commit that images' `upstream.lock.json` names, and set `SDK_REPO` to its path. Come back here where the README says to delete `__system__`.

4. **Delete the folder,** look at `git diff`, and commit:

   ```bash
   rm -r .xyno/resources/__system__
   git add .xyno && git commit -m "The record as newer images read it"
   ```

5. **Upgrade** as [above](#upgrading-a-stack), with the [changes to the documents](#from-launcher-26121-or-older), **and clear the graph** before you start. The graph still holds what the old lines said, and the weaver fills it again from the record. The gateway, the archivist, the weaver and the smelter all have to be of the newer release.

   ```bash
   xynolog clean --store graph
   ```

6. **Add the vocabulary again,** before anyone delegates a job: one that names a type or a schema the knowledge base does not have is refused. The start has added the default entity types, and adding one that is there changes nothing, so the whole list can go in:

   ```bash
   xynolog login
   tr '\n' '\0' < ~/my-kb-entity-types.txt | xargs -0 -n1 xynolog frame --entity-type
   ```

   The launcher has no command that adds a tag schema. Run the script or the skill that registers yours, or write one: each line of `~/my-kb-tag-schemas.jsonl` is a schema as [`frame.addTagSchema`](../../builder/Usage.md#tag-schemas) takes it.

7. **Commit the record again, and push.** Every other clone pulls that before its next start, and starts on the newer images too: an older archivist would make the folder again.

What a person or an agent is called comes back by itself, the next time they write.

## Secret rotation

[Secrets](../services/SECRETS.md) lists every secret a stack has and where each is kept. Rotating one is never free:

**The token-signing key (`JWT_SECRET`)** signs the media tokens the gateway mints, and nothing else. People's and agents' tokens are the issuer's and are unaffected. Rotate it through its ring, new key first and old key behind it, so tokens already issued keep verifying until they expire: [Rotating `JWT_SECRET`](AUTHENTICATION.md#rotating-jwt_secret). Replacing it outright invalidates every media token in hand at once. Each key is at least 32 characters, and the gateway refuses to start on a shorter one.

**A service account's secret (`XYNOLOG_OIDC_CLIENT_SECRET_<SERVICE>`)** is that service's own credential at the issuer. Each service has its own, so rotating one means changing it at the issuer and in the knowledge base's secrets store, then restarting that one service.

**A worker's key (`XYNOLOG_OIDC_CLIENT_KEY`)** is that worker's, not a knowledge base's. Rotating it means deleting it under the launcher's data directory: `shared/worker-key-<name>`. The next start makes a new one and puts its public half on the worker's client in the realm of the knowledge base it starts; each other knowledge base's realm is given it by that one's next start, or by `xynolog identity sync` there, and refuses the worker until then. An issuer you run is given the new key by registering what `xynolog worker key --worker <name>` prints, and a knowledge base the launcher runs elsewhere by its operator granting it again under the same name (`xynolog identity grant`), which keeps the worker's account. The knowledge bases a worker serves (`shared/workers.json`, beside the keys) need nothing: each keeps its client id. Keep that file: it says which key this machine last gave each account, and without it a start that has a new key takes the account for someone else's.

**A daemon's password** (Neo4j, PostgreSQL, the broker) is tied to the data it initialized. Rotating one means deleting it from the secrets store and clearing that daemon's store: [Rotating a daemon's password](../services/SECRETS.md#values-the-launcher-keeps).

**A provider's API key** (`ANTHROPIC_API_KEY` and the like) is yours. Change it where it lives, and restart the services that use it: the librarian and the workers.

Cutting off one person is not a rotation. Disable their account at the issuer. That stops new tokens and the refresh grant at once, and the access token they hold works until it expires. There is no session to invalidate at the gateway, which stores nothing about a caller.

## Persistent state and disk

`xynolog stop` leaves every store in place so the next start reuses it. Over time, and across knowledge bases, that adds up:

```bash
xynolog status --verbose      # each knowledge base's stores, and what each takes on disk
```

The report calls out orphaned state, whose knowledge base's directory no longer exists, with the command that removes it. `xynolog clean` is the only command that deletes a store. It needs the stack stopped, and it never touches the knowledge base's own directory:

```bash
xynolog clean --dry-run              # what would go, and how big
xynolog clean --store vectors        # one store: identity-store, graph,
                                     #   vectors, messaging, state, gateway
                                     #   or librarian
xynolog clean --root <path|name|key> # another knowledge base's, including an orphan's
xynolog clean --shared --store identity-store
                                     # the issuer's PostgreSQL, every realm here
xynolog clean --shared --store vectors
                                     # the shared Qdrant, every index in it
```

An unscoped `xynolog clean` also deletes the secrets the launcher kept for the knowledge base. Clearing `identity-store` deletes the knowledge base's realm at the issuer, its accounts with it. Clearing `vectors` of a knowledge base naming the shared Qdrant deletes its collections there, with the API key the launcher keeps for it, and no other knowledge base's, and clearing `messaging` drops the jobs that were waiting. Each delete goes through the running server; with none running, the clean runs it for the delete and stops it again. The shared clean of `identity-store` removes every knowledge base's realm, and is refused until no knowledge base runs and the issuer is stopped. That of `vectors` removes the index of every knowledge base naming the shared Qdrant, and is refused until none of them runs and the shared Qdrant is stopped; each one's next start indexes it afresh.

The Ollama model cache is separate, and can be large:

```bash
xynolog start --clean-ollama         # remove the model cache and exit
```

### Rebuilding derived state

Views, the graph and the vectors are derived from the event log, and each recovers on its own when its service starts: see [where a knowledge base lives on disk](../../architecture/FILESYSTEM.md#rebuilding-what-is-derived). The archivist rebuilds every view at startup, so restarting it is the rebuild:

```bash
xynolog start --service archivist
```

To force a store to be rebuilt from nothing, clear it and start again:

```bash
xynolog stop
xynolog clean --store graph
xynolog start
```

## Log review

Services write structured JSON to their output. The container runtime holds it, and a crashed service's container is kept so its log survives:

```bash
xynolog logs                                    # the Xynolog services
xynolog logs --service gateway | grep -i error
```

Review on a symptom, not on a schedule. When something is wrong, [Troubleshooting](TROUBLESHOOTING.md) starts from `xynolog status`. For traces and metrics, and for following a log line to its trace, see [Observability](OBSERVABILITY.md).

## Related

- [Troubleshooting](TROUBLESHOOTING.md): diagnosing a failure
- [Backup](BACKUP.md): exporting a knowledge base and restoring it
- [Secrets](../services/SECRETS.md): every secret, and where it is kept
- [Container Images](IMAGES.md): versions and tags
- [Scaling](SCALING.md): which services replicate

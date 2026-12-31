# Developer Guide — building with the Xynos Logos SDK

Task-oriented recipes for building a real system on `@xynolog/sdk`, in roughly the order
you'll need them. Each recipe is a short description of the capability followed by the
lines of TypeScript that exercise it.

The same namespaces and methods are available in [Rust](https://github.com/xynolog/sdk/blob/main/rust/sdk/README.md),
[Python](https://github.com/xynolog/sdk/blob/main/python/sdk/README.md), [Go](https://github.com/xynolog/sdk/blob/main/go/README.md),
[Kotlin and Java](https://github.com/xynolog/sdk/blob/main/kotlin/sdk/README.md), [C#](https://github.com/xynolog/sdk/blob/main/csharp/sdk/README.md),
and [Swift](https://github.com/xynolog/sdk/blob/main/swift/sdk/README.md). Each SDK's README has examples in its own language.

The [Haskell SDK](https://github.com/xynolog/sdk/blob/main/haskell/sdk/README.md) follows the same contract
with `IO`, STM and scoped streams. Its README covers sign-in,
delegation, live queries, state units, workers and a registry.

This is the **how-to** doc. For the exhaustive per-namespace surface see
[Usage.md](./Usage.md) (reference); for *why* the surface is shaped the way it is —
the return shapes, and the three paths to the bus — see
[REACTIVE-MODEL.md](./REACTIVE-MODEL.md) (explanation). Recipes here link into both rather
than repeat them.

Throughout, the eight verb namespaces hang off `session.client` — `session.client.browse`,
`session.client.gather`, and so on.

For OCaml installation, sign-in, and live queries, see the [OCaml builder guide](./OCAML.md).

---

## 1. Connect — and stay connected

For anything longer than a one-shot script, use **`XynologSession`**: it refreshes the
bearer token in the background, so long-running work doesn't die at the token TTL (a raw
`XynologClient` does). A script keeps its sign-in in a `SignInKept` — a `MemorySignIn` for
the life of the process, `keptIn(storage, kb.id)` over a `SessionStorage`, or an entry of the
[`SignInStore`](./SIGN-IN.md#the-sign-in-store), the file a person's programs share; a browser app's is kept in the `XynologBrowser`'s
storage. A script's session over its kept sign-in comes with the client it was built with
(an `OpenedSession`), and `dispose()` on it ends both when done.

Every request waits the timing its caller gives: a `ClientTiming` for the client's bus
requests and a `TransportTiming` for its HTTP transport and the issuer. `@xynolog/core`'s
`DEFAULT_CLIENT_TIMING` and `DEFAULT_TRANSPORT_TIMING` are Protocol's table; build your own
from them (`{ ...DEFAULT_TRANSPORT_TIMING, httpRequestTimeoutMs: 5_000 }`). The SDK reads
neither itself. The snippets below call the two records `clientTiming` and
`transportTiming`.

```typescript
import { MemorySignIn, XynologSession, httpKb } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const clientTiming = DEFAULT_CLIENT_TIMING;
const transportTiming = DEFAULT_TRANSPORT_TIMING;
const kb = httpKb({ id: 'my-app', label: 'My KB', host: 'localhost', port: 4000, protocol: 'http' });
const kept = new MemorySignIn();
await XynologSession.signInDevice({
  kb,
  kept,
  transportTiming,
  onCode: ({ verificationUri, userCode }) => console.log(`Open ${verificationUri} and enter ${userCode}`),
});
const opened = await XynologSession.fromKept({ kb, kept, clientTiming, transportTiming });
const { session } = opened;

// … use session.client.{browse,gather,yield,mark,bind,match,frame,beckon} …

opened.dispose();   // the client it was built with, then the session
```

Sign-in happens at the knowledge base's identity provider, never at the gateway:
`XynologSession.signInDevice(...)` for a script (the device grant — it prints a URL, the person
approves in any browser, and the sign-in is kept where the script says) and
`XynologBrowser.beginSignIn` / `completeSignIn` for a browser app (authorization code with
PKCE). Each gives a session that refreshes at the issuer: a script's, built by
`XynologSession.fromKept(...)`, comes with the client it was built with, to end together, and a
browser app's is the `XynologBrowser`'s to end. `signOut(kept)` revokes a script's sign-in at
the issuer and forgets it.
`XynologClient` has no sign-in of its own: a bare token lives as long as the issuer says —
minutes — with nothing to renew it. Already hold an access and refresh pair? Keep it in a
`MemorySignIn` and open it with `XynologSession.fromKept(...)`. A bare JWT? The `fromHttp(...)`
variants.
→ [Usage § Setup](./Usage.md#setup).

## 2. Consume a call — `await`, `.subscribe`, `.fresh()`, and the `.run()` rule

Every method returns a `Promise<T>` (one value) or one of four Observable subclasses:
`StreamObservable` (progress streams), `DelegationObservable` (delegated jobs) and
`UploadObservable` (uploads) are **awaitable** — `await` gives the final value, and for a
delegated job that is the job once it is complete; `CacheObservable` (live queries) is **not** —
`.subscribe(...)` gives typed `CacheState` emissions kept live, and the one-shot network read
is spelled **`.fresh()`** (an `await` on a live query deliberately does not compile).

⚠️ Streams, delegations and uploads are **cold** — do **not** both `.subscribe()` *and* `await`
the same instance. Each consumption re-runs the producer; for a delegation that asks for the
job **twice**. To get progress *and* the terminal result from one execution, use **`.run(onNext)`**.

```typescript
const text = await session.client.browse.resourceContent(rId);          // one value (Promise)

const sub = session.client.browse.annotations(rId)                      // live query — states
  .subscribe((st) => { if (st.status === 'ready') render(st.value); });

const anns = await session.client.browse.annotations(rId).fresh();      // one-shot fresh read

const done = await session.client.mark.delegate(rId, { motivation: 'linking', entityTypes })
  .run((job) => { if (job.status === 'running') showProgress(job.progress); }); // progress + the complete job, ONE run
```

→ [REACTIVE-MODEL.md](./REACTIVE-MODEL.md) for the design of the shapes and consumption per method.

## 3. Read resources and annotations

`browse.*` reads from materialized views. The live queries return `CacheObservable` —
`.subscribe(...)` for the live view (`CacheState` emissions: `pending` → `ready`,
re-emitting on change), `.fresh()` for a one-shot fresh value. `resources(...)` takes
filters; text and binary content are one-shot `Promise` reads.

```typescript
const { resources: docs } = await session.client.browse.resources({ entityType: 'Concept', limit: 50 }).fresh();
const content = await session.client.browse.resourceContent(rId);          // Promise<string>
const types   = await session.client.browse.entityTypes().fresh();         // string[]

session.client.browse.annotations(rId).subscribe((st) => {
  if (st.status === 'ready') render(st.value);        // live, re-emits on change
  else if (st.status === 'failed') showLoadFailure(st.error);  // terminal load failure — see below
  // 'pending' — skeleton
});
```

**Handle the `failed` state.** A live query that has no loaded value yet delivers a
`{ status: 'failed', error }` EMISSION when the fetch chain is exhausted (the fetch plus
one bounded retry) — a lost or failing load surfaces in-band, never as `pending` forever,
and the stream itself never errors or terminates. Recovery is built in: a NEW subscription
to the failed key (e.g. a component remount) clears the marker and starts a fresh attempt
chain. A query that already holds a value never fails — stale-beats-error, the prior value
stays visible through a failed refetch. → [CACHE-SEMANTICS.md](https://github.com/xynolog/protocol/blob/main/contract/CACHE-SEMANTICS.md) (B14–B15).

**Read an annotation with the SDK's readers.** An annotation's `target` is a resource's id
or an object, its selector is one selector or a list, and its `body` is absent, one item or
a list. The readers answer what a script asks of one whichever shape each takes, so the
script checks none of them itself.

```typescript
import {
  getAnnotationExactText, getBodySource, getEntityTypes, getTargetSource,
  isResolvedReference, isStubReference,
} from '@xynolog/sdk';

const annotations = await session.client.browse.annotations(rId).fresh();
for (const ann of annotations) {
  const on = getTargetSource(ann.target);         // the resource it is on
  const quoted = getAnnotationExactText(ann);     // the text it covers: '' when it quotes none
  if (isResolvedReference(ann)) {
    console.log(`"${quoted}" in ${on} links to ${getBodySource(ann.body)}`);
  } else if (isStubReference(ann)) {
    console.log(`"${quoted}" in ${on} is not bound yet: ${getEntityTypes(ann).join(', ')}`);
  }
}
```

| To ask | Reader |
|---|---|
| Which resource it is on, and where in it | `getTargetSource`, `getTargetSelector` |
| The text it covers | `getAnnotationExactText`; of a selector, `getExactText` and `getTextQuoteSelector` |
| What it links to | `getBodySource`, `isBodyResolved`: the first resource its body names, which is the link the graph draws |
| Whether a reference is bound | `isResolvedReference`, `isStubReference` |
| What kind it is | `isHighlight`, `isReference`, `isAssessment`, `isComment`, `isTag` |
| What it says | `getEntityTypes`, `getCommentText`, `getTagCategory`, `getTagSchemaId` |

The other SDKs have the same readers (Rust's `xynolog::annotations`, Python's `xynolog.annotations`,
the Go package `annotations`, Kotlin's `xynolog.annotations`, C#'s `Xynolog.Annotations`,
Swift's `Xynolog` module and Haskell's `Xynolog.Annotations`), and one
table, [`reader_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/annotations/reader_cases.ml), holds them all to
the same answer for the same annotation.

Live subscriptions are how you get real-time updates: **freshness follows observation** —
subscribing to `browse.*(rId)` acquires that resource's event scope while observed and
releases it on the last unsubscribe. No separate "subscribe to resource" call. → [Usage § Bus Connection](./Usage.md#bus-connection).

## 4. Establish your vocabulary

Entity types are the backbone of enrichment and graph context; register the ones your system
uses (idempotent — re-adding is a no-op). Structured tagging additionally needs a registered
**tag schema**. Reads of either vocabulary stay on `browse`; `frame` owns the writes.

```typescript
await session.client.frame.addEntityTypes(['Person', 'Organization', 'Concept']);
await session.client.frame.addTagSchema(MY_TAG_SCHEMA);   // only if you'll delegate a 'tagging' pass
```

→ [Usage § Frame](./Usage.md#frame) for the tag-schema shape and conflict semantics.

## 5. Ingest a document

`yield.resource` creates a resource from uploaded bytes — any MIME type — and embeds it, so
it's retrievable immediately. `.run()` subscribes the cold upload once and forwards real
byte-progress; awaiting it resolves `{ resourceId }`.

```typescript
const { resourceId } = await session.client.yield.resource({
  name: 'Spec',
  file,                              // a browser File, or byteSourceOf(bytes) from @xynolog/sdk
  format: 'text/markdown',
  storageUri: 'file://docs/spec.md',
  entityTypes: ['Concept'],          // optional: stamped on the resource + biases later passes
}).run((ev) => {
  // `totalBytes` is stated only when the upload's source states its length.
  if (ev.phase === 'progress' && ev.totalBytes) setPct(ev.bytesUploaded / ev.totalBytes);
});
```

## 6. Enrich it — entity linking and tagging

`mark.delegate(resourceId, params)` runs an AI pass that writes annotations onto a resource.
The params state the `motivation` and what that motivation takes: `'linking'` extracts
entity references (the connections later retrieval reads as graph context), `'tagging'` applies
a tag schema, plus `'highlighting'`/`'assessing'`/`'commenting'`. Each motivation takes its own
params and no others — [the Mark flow](https://github.com/xynolog/protocol/blob/main/contract/flows/MARK.md#delegation) has the table. It's a long-running job —
`.run()` gives the job each time it changes. While somebody has it, its `progress` is what they
last reported, and carries a `message` CODE with typed params rather than
a sentence — the client owns the wording, so a browser localizes it and a CLI renders English
from the same value. `detecting-entities` names the entity type being worked on, and the last,
`complete-created`, states the count and the job's motivation.

```typescript
const done = await session.client.mark.delegate(resourceId, { motivation: 'linking', entityTypes: ['Person', 'Organization'] })
  .run((job) => {
    if (job.status !== 'running' || !('percentage' in job.progress)) return;
    const m = job.progress.message;
    if (m && 'entityType' in m) log(m.entityType);
  });

// `made` is what the knowledge base has recorded for the job, and `result` what whoever
// did it says of it: the counts every motivation reports, or a decline.
if (done.made && 'annotations' in done.made) log(done.made.annotations);
if (done.result && 'found' in done.result) log(done.result.found);

// structured tagging:
await session.client.mark.delegate(resourceId, { motivation: 'tagging', schemaId: 'legal-irac', categories: ['issue', 'rule', 'application', 'conclusion'] });
```

The resource's **own** classification — the `entityTypes` stamped at creation (§5) — can
also be changed after the fact. `mark.updateEntityTypes` is a **replace/diff** call: pass
the resource's *current* set and the desired *full* set (not just the additions); the
knowledge base records the difference in `resource.entityTypes`, so the change surfaces in
`browse.resources({ entityType })` filters and resource metadata. Awaitable and rejects on
failure, like `mark.delete`:

```typescript
const current = resource.entityTypes ?? [];
await session.client.mark.updateEntityTypes(rId, current, [...current, 'Person']);
```

(Don't confuse this with `frame.addEntityTypes` (§4), which grows the KB-wide *vocabulary*
— a different axis from one resource's tags.)

**What runs the work — the engines.** `browse.engines()` returns the engines the KB's
Inference document names, as `EngineWithLimits[]` — each entry an `engine`, a provider and a
model, and its `limits` once the service holding its key reports them (importable from
`@xynolog/core`). An engine is not a principal: a job is done by whoever takes it, under
their own account. The knowledge base names them as the `generator` of what they
make, and a worker says which engine it used, as the
[`instrument`](./Usage.md#instrument) of each act. A person who takes a job uses no engine. It's a
KB-wide live query like `entityTypes()`: cached for the client's lifetime and refreshed after
a connection gap (a knowledge base restarted with other engines always presents as
one).

```typescript
import type { EngineWithLimits } from '@xynolog/core';

const engines: EngineWithLimits[] = await session.client.browse.engines().fresh();
for (const { engine, limits } of engines) log(engine.provider, engine.model, limits);
```

Who takes which jobs, and with which engine, is `job.workers()`:
[recipe 12](#12-ask-for-a-job-or-take-one).

(In React, feed any live query to `useObservable` from `@xynolog/react-ui` — e.g.
`useObservable(useMemo(() => session.client.browse.engines(), [session]))` — and the engines
update in place.)

## 7. Gather context (retrieval)

`gather` assembles the context that grounds generation and search. **`gather.resource`** does
whole-resource, KB-wide retrieval and resolves a `GatheredContext` directly (a Promise — no
progress stream); **`gather.annotation`** anchors on a specific annotation and returns a
progress `StreamObservable` whose terminal carries the context. A `GatheredContext` bundles the
focus, a knowledge-graph slice, KB-wide semantic neighbors, and metadata.

```typescript
const context = await session.client.gather.resource(resourceId, {
  depth: 2,
  maxResources: 10,
  excludeEntityTypes: ['Question'],   // omit entity types from semantic recall
});

// anchored variant — the terminal event carries the GatheredContext on `.response`:
const ann = await session.client.gather.annotation(resourceId, annotationId, { contextWindow: 2000 });
```

`excludeEntityTypes` keys on the entity types **stamped on a resource** — the `entityTypes` you
pass to `yield.resource(...)` at creation (recipe 5), or give it later with
`mark.updateEntityTypes`, drawn from the vocabulary you registered
with `frame.addEntityTypes` (recipe 4). So a resource is a "Question" once it has that type;
excluding `'Question'` here then keeps prior questions out of a
new answer's recall. (This is the resource's own stamped type — distinct from the *tag
annotations* a delegated `'tagging'` pass writes, which `excludeEntityTypes` does not touch.)

## 8. Generate a derived resource

`yield.delegate(params)` synthesizes a **new resource** grounded in a
`GatheredContext`, which is `params.context` — the job names no resource of its own: the
context's `focus.kind` decides the shape
(resource focus mints source→derived provenance; annotation focus auto-binds the new
resource to the reference), and the job's ids are derived from the focus. `yields: 'resource'`, `title`,
`storageUri` and `context` are required. `outputMediaType` sets the result's format (default
`text/markdown`); under it, `task` carries the framing (`'resource' | 'answer' | 'summary'`,
or any custom string — used verbatim, with a worker-side warn) and `structure` the shape
(`'prose' | 'sections' | 'chat'`, or any custom string; **unset ⇒ no structure directive** —
the task framing and the model decide, and `maxTokens` is length only). `prompt` is a
refining instruction that composes with `task` (task = what, prompt = how): the role
belongs in `task`, not in `prompt`. On completion the worker mints a source→derived reference
annotation, so provenance is automatic. The generated resource's id is on the
complete job, as `made.resourceId`. The context excerpts embedded in the generation prompt are id-labelled
(`[<resourceId>]` / `[<resourceId>/<annotationId>]`), and `cite: true` turns that into
inline citations: the model wraps the words each source supports as `[[<id>: <claim>]]`,
and a bare `[[<id>]]` becomes the source's name. The worker takes the tokens out before
storage and mints each citation as a W3C linking annotation on the generated resource
(exactly the cited words → cited source) — citations arrive as ordinary navigable
references, not links in the text.

```typescript
const done = await session.client.yield.delegate({
  yields: 'resource',
  title: 'Summary',
  storageUri: 'file://generated/summary.md',
  context,
  task: 'summary',                           // the framing; 'answer' + structure: 'prose' is the Q&A recipe
  prompt: 'Ground every claim in the provided context.',
  entityTypes: ['Concept'],
  outputMediaType: 'text/markdown',
}).run((job) => { if (job.status === 'running') showProgress(job.progress); });

// `done` is the complete job. `made` is the resource made for it, and there is none
// where the job was declined. (`truncated` in its `result` says whether the model hit
// the maxTokens ceiling; a cut-off artifact should be reported as such.)
const newId = done.made && 'resourceId' in done.made ? done.made.resourceId : undefined;
```

(An annotation-anchored generation is the same call with an annotation-focus context
from `gather.annotation` — no extra ids to pass; the focus carries them.)

## 9. Create annotations and links directly

`mark.annotation` writes a W3C-shaped annotation. Anchor on a passage with a `selector`; for a
**whole-resource edge** (resource A links to resource B), give a `target` with `source` only
(no selector) and a `SpecificResource` body pointing at B. The returned `annotationId` is
branded — pass it straight to other methods.

```typescript
import { reconcile } from '@xynolog/sdk';

// passage anchor — position for speed, quote for robustness. `reconcile` finds
// the words in the text and answers a span of the text's own: its offsets, which
// count Unicode code points, and the text's own exact, prefix and suffix, so
// the anchor survives content drift and re-anchoring. `null`: the text does not
// have the words.
const span = reconcile(text, { exact: 'Marie Curie' });
if (span) {
  const { annotationId } = await session.client.mark.annotation({
    motivation: 'linking',
    target: {
      source: rId,
      selector: [
        { type: 'TextPositionSelector', start: span.start, end: span.end },
        { type: 'TextQuoteSelector', exact: span.exact,
          ...(span.prefix !== undefined ? { prefix: span.prefix } : {}),
          ...(span.suffix !== undefined ? { suffix: span.suffix } : {}) },
      ],
    },
    body: { type: 'SpecificResource', source: targetDocId, purpose: 'linking' }, // a resolved reference
  });
  console.log(`linked as ${annotationId}`);
}

// whole-resource edge: claim → source
await session.client.mark.annotation({
  motivation: 'linking',
  target: { source: claimId },                                  // no selector = the whole resource
  body: { type: 'SpecificResource', source: sourceDocId, purpose: 'linking' },
});
```

To add a reference body to an *existing* annotation, use `bind.body(resourceId, annotationId, ops)`.

**Find a passage, and build an annotation, with the SDK's builders.** A model names a
passage by quoting it, and may misquote it. `reconcile` is what finds the words in the text.
The other two build a whole annotation, with an id derived from what the annotation is, so
that building it again gives the same id. That is what a worker commits for a job it holds:
see the [worker skill](https://github.com/xynolog/sdk/blob/main/skills/xynolog-worker/SKILL.md).

| To do | Builder |
|---|---|
| Find the words a model quoted in a text | `reconcile(text, { exact, prefix, suffix })`: a span with its offsets and how it was found (`anchorMethod`), or `null` |
| Build the annotation of a span of a text, or of a PDF | `annotationOfSpan({ text, span, resourceId, motivation, body })`, with a PDF's `anchored` text in place of `text` |
| Build an annotation of a resource as a whole | `annotationOfResource({ resourceId, motivation, body })` |

A span that is not the text's is refused: `annotationOfSpan` throws a `SpanRefusedError`,
whose `code` names the refusal. `reconcile` is one way to find a model's words, with its own
tolerance for a misquote; a span found another way is built the same.

An annotation says neither who made it nor what with. The knowledge base names the maker from
the account that sent it, and what it was made with is the
[`instrument`](./Usage.md#instrument) of the call that sends it.

The other SDKs have the same three (Rust's `xynolog::annotations`, Python's `xynolog.annotations`,
the Go package `annotations`, Kotlin's `xynolog.annotations`, C#'s `Xynolog.Annotations`,
Swift's `Xynolog` module and Haskell's `Xynolog.Annotations`), and two
tables, [`reconcile_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/annotations/reconcile_cases.ml) and
[`builder_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/annotations/builder_cases.ml), hold them all to
the same answer.

## 10. Find link candidates (semantic search)

Given a `GatheredContext` for a reference, `match.search` returns scored candidate resources to
link to. It's a `StreamObservable` — `await` for the final ranked set.

```typescript
const result = await session.client.match.search(resourceId, referenceId, context, {
  limit: 10,
  useSemanticScoring: true,
});
```

## 11. React to live collaboration

Subscribing to `browse.*` live queries is the primary way to keep a UI current (recipe 3). For
arbitrary bus channels — presence, attention, custom signals — `session.client.bus.on(channel)`
is the sanctioned escape hatch; `beckon.*` emits attention signals other participants observe.

```typescript
const sub = session.client.browse.annotations(rId).subscribe(render);  // live updates
const focus = session.client.bus.on('beckon:focus').subscribe(highlight); // observe a raw channel
session.client.beckon.attention(resourceId, annotationId);             // emit an attention signal
// teardown: sub.unsubscribe(); focus.unsubscribe();
```

## 12. Ask for a job, or take one

A job has whoever asked for it and, once it is taken, whoever holds it. Anybody may take a job
that waits, a person as well as a worker, and whoever holds it ends it. `mark.delegate` and
`yield.delegate` ask for a job and follow it to its end. `job.create` asks for the same job and
follows nothing, which suits a job that may take somebody a while.

**Ask somebody by name.** Each of the three takes a DID last, and then nobody else can take the
job. `browse.profiles()` gives everybody the knowledge base knows by name.

```typescript
import { userId } from '@xynolog/sdk';

const everybody = await session.client.browse.profiles();
const reviewer = everybody.find((one) => one['@type'] === 'Person');   // your app lets its user choose
if (reviewer) {
  const asked = await session.client.job.create(
    { jobType: 'mark', resourceId: rId, params: { motivation: 'commenting' } },
    userId(reviewer['@id']),
  );
  log(asked.metadata.id, asked.status);   // it waits until the reviewer takes it
}
```

**Take one, and end it.** Coming too late is an answer: `accepted` is false, and the job beside
it says who has it. A job is yours from the moment you take it, for as long as you like. The
annotations and resources that name the job are what the complete job's `made` counts; one that
names no job is your own, made beside it. An app that shows somebody what waits for them watches
the queue's jobs, as in the last example here.

```typescript
const me = await session.client.auth!.me();
const { jobs } = await session.client.job.list({ limit: 100 });        // oldest first
const forMe = jobs.find((job) => job.status === 'pending' && job.metadata.askedOf === me.did);

if (forMe) {
  const { accepted, job } = await session.client.job.take(forMe);
  if (accepted && job.status === 'running') {
    // What you make for the job names it, and your attempt at it.
    await session.client.mark.annotation({
      motivation: 'commenting',
      target: { source: rId },
      body: { type: 'TextualBody', value: 'This contradicts the second paragraph.', purpose: 'commenting' },
      jobId: job.metadata.id,
      attempt: job.attempt,
    });
    // Then say that it is done.
    await session.client.job.complete(job);
    // or give it back, and it waits again: session.client.job.release(job)
  }
}
```

**See who works here.** `job.workers()` gives each account that runs workers, what each worker
takes, and the engine it does it with. It is what the account said last, and does not mean that
the worker is running.

```typescript
for (const { account, workers } of await session.client.job.workers()) {
  for (const { accepts, engine } of workers) log(account, accepts, engine?.model);
}
```

**Follow a job you have the id of,** one you were handed, say. Ask for it once, or watch the
queue's jobs change.

```typescript
import { createJobsStateUnit } from '@xynolog/sdk';

const job = await session.client.job.status(jobId);   // the job as the queue holds it; `job.status` is its state

const queue = createJobsStateUnit(session.client);    // every job the queue has, each as it changes
const sub = queue.state$.subscribe(({ jobs }) => log(jobs.find((j) => j.metadata.id === jobId)?.status));
// teardown: sub.unsubscribe(); queue.dispose();
```

**A lost message is handled for you.** The queue announces each change of a job, so a call that
follows one (`mark.delegate`, `yield.delegate`) learns its end even when the message that said
it was lost. When the stream drops and opens again, the call asks for the job's status. It follows
the job for as long as the job takes. A job that failed for good rejects as `JobFailedError`, and
one that was cancelled as `JobCancelledError`. To have a job stopped, call `job.cancel(jobId)`.

→ [Usage § Job](./Usage.md#job) for each call. To write a worker, start from the
[`xynolog-worker` skill](https://github.com/xynolog/sdk/blob/main/skills/xynolog-worker/SKILL.md).

## 13. Handle errors

Everything thrown through the SDK extends `XynologError`. Each error that carries a code
declares it, typed by its vocabulary: a `BusRequestError` a `BusRequestErrorCode`, a
`TransportError` a `TransportErrorCode`. Narrow by class and route on its `code`, or read any
SDK error's code with `errorCodeOf(e)`.

```typescript
import { BusRequestError, TransportError } from '@xynolog/sdk';

try {
  await session.client.mark.annotation(input);
} catch (e) {
  if (e instanceof BusRequestError && e.code === 'bus.timeout') retry();
  else if (e instanceof TransportError && e.code === 'unauthorized') reauthenticate();
  else throw e;
}
```

→ [Usage § Error Handling](./Usage.md#error-handling) for the full code vocabulary.

## 14. Tear down cleanly

Unsubscribe live queries and end what the sign-in gave when the work is done. **Don't
fire-and-forget SDK promises** — an unawaited call left in flight can reject with `bus.closed`
when the session is disposed. `await` or `.catch` every call you start.

```typescript
sub.unsubscribe();
opened.dispose();   // its client (the SSE connection and the bus), then the session (its refresh timer)
```

Disposal is terminal, in both directions:

- **Subscriptions you left attached complete cleanly** — your `complete` handlers fire,
  and a request still in flight at teardown dies quietly (no late error notification, no
  retry). Unsubscribe-before-dispose isn't needed for correctness; do it anyway for
  tidiness.
- **The ended client is unusable, loudly.** Any SDK call after `opened.dispose()` — a
  namespace method, a read of `session.client.bus` — **throws** (`destroyed bus`) rather than
  silently doing nothing. That throw is a lifecycle bug in the caller made visible: keep
  UI handlers and timers from outliving the session they capture.

## Hold a conversation

A conversation is turns, and each turn is a message: what is asked, what is answered, by
people and by models. The knowledge base keeps it, so your app needs no store of its own, and
another app can read it and go on with it. ([The idea](./INTRODUCTION.md#a-chat-turn-in-one-page),
with an answer that a worker writes.)

**Add a turn.** `yield.message` uploads a message and adds it in one request. The first turn
of an id nobody has used begins the conversation. You choose the ids, and what is sent again
under them is recorded once, so a call that got no answer is safe to repeat with the same ids.

```typescript
import { conversationId, turnId } from '@xynolog/sdk';

const talk = conversationId(crypto.randomUUID());
const asked = turnId(crypto.randomUUID());
await session.client.yield.message(talk, asked, {
  name: question,                      // the conversation's title, until you name it
  file: new File([question], 'question.md'),
  format: 'text/markdown',
});

// A document that is there already can be a turn too: a generated answer, say.
const answered = turnId(crypto.randomUUID());
await session.client.yield.turn(talk, answered, resourceId, asked);

await session.client.mark.nameConversation(talk, 'The harbour');
```

A turn says which turn it comes after, as `priorTurnId` in `yield.message` and as the fourth
argument of `yield.turn`. To ask again, add another turn after the same one: the two are branches, and
neither replaces the other. A message that `yield.message` uploaded is never rewritten.

**Run a model yourself, and record the run.** A *run* is one time a model is given the
conversation to answer. Record each step before you take it: what the model is given before you
ask it, and the tools it calls before you run them. Then what happened can be read later, also
where the run failed or your app stopped.

```typescript
import { ToolArgument, ToolArguments, callId, runId, turnId } from '@xynolog/sdk';

// The texts it is given beside the conversation. The same text is kept once.
const { resourceId: instructions } = await session.client.yield.givenText({
  madeAs: 'instructions',
  file: new File(['Answer in one sentence.'], 'instructions.txt'),
});
const { resourceId: tools } = await session.client.yield.givenText({
  madeAs: 'tool-definitions',
  file: new File([JSON.stringify(toolDefinitions)], 'tools.json'),
});

// Which turn it answers, and from which turn on it is shown the conversation.
const run = runId(crypto.randomUUID());
const instrument = [{ name: 'gemma3:27b', provider: 'ollama', settings: { temperature: 0.2 } }];
await session.client.conversation.startRun(talk, run, asked, asked, [instructions, tools], undefined, instrument);

// Each tool it calls, and then what came of the call: 'returned', 'failed', or
// 'declined' where the person said no.
const call = {
  callId: callId('call-1'),
  tool: 'search',
  arguments: ToolArguments({ text: ToolArgument('harbour') }),
};
await session.client.conversation.callTools(talk, run, [call]);
await session.client.conversation.returnTool(talk, run, call.callId, 'returned', await runTool(call));

// The turn that is its answer ends the run.
const concluded = turnId(crypto.randomUUID());
await session.client.yield.message(talk, concluded, {
  name: 'Where the harbour is',
  file: new File([answer], 'answer.md'),
  format: 'text/markdown',
  priorTurnId: asked,
  runId: run,
  instrument,
});
```

A run that gives no answer is ended with `conversation.endRun(talk, run, 'failed', reason)`, or
`'stopped'` where a person stopped it. Nothing else ends one, so an app that starts again
ends the runs it left open. `browse.conversation` gives a run that has not ended with the `state`
`'open'`. That may be another app's, still under way, so keep the ids of your own.

**Show it.** The list begins with the conversation that has the latest turn. A conversation gives its turns,
in the order they were recorded, and not their words: read each message as the document it is.

```typescript
const list = session.client.browse.conversations({ limit: 20 }).subscribe((st) => {
  if (st.status === 'ready') render(st.value.conversations.map(({ title }) => title));
});

// The way back from the newest turn to where the conversation began.
const { turns } = await session.client.browse.conversation(talk).fresh();
for (let turn = turns.at(-1); turn; turn = turns.find((one) => one.turnId === turn?.priorTurnId)) {
  log(turn.by.name, await session.client.browse.resourceContent(turn.message.resourceId));
}
// teardown: list.unsubscribe();
```

A message is in every list and search of documents, too. `browse.resources({ madeForConversation: false })`
leaves out what was made for a conversation: the messages uploaded to one, and the texts that models
were given. `gather` has no such switch. Add an entity type of your own to the vocabulary with
`frame.addEntityType('Message')`, give it to each message and each given text with
`mark.updateEntityTypes(id, [], ['Message'])`, and exclude it (recipe 7). What is linked to the
resource you gather around comes along all the same.

→ [Usage § Conversation](./Usage.md#conversation) for each call.

## Render a resource in the browser — the embeddable viewer (`@xynolog/react-ui`)

Everything above is transport- and UI-agnostic SDK. When the host *is* a browser app,
`@xynolog/react-ui` ships a **bring-your-own-session** `ResourceViewer`: it renders a
resource's content, with an annotation overlay (highlights, references, comments, tags) on a
text, an image or a PDF, and routes reference clicks back to your own navigation. No `XynologProvider`,
no cache or translation context — it consumes the same `XynologSession` you built in recipe 1.

Three hooks load from that session's client (each takes the bare `session.client`, not a
provider): `useResourceLoader` for the resource and its grouped annotations,
`useResourceContent` for a text, decoded, and `useMediaUrl` for the address of an image, a PDF,
audio or video, which it renews before it expires. The *content* is the host's to load, and is
handed to the viewer on the resource, so the viewer stays agnostic about how bytes arrive.

```tsx
import {
  ResourceViewer, useMediaUrl, useResourceContent, useResourceLoader, type AnnotationsCollection,
} from '@xynolog/react-ui';
import { resourceId, type XynologSession } from '@xynolog/sdk';
import {
  capabilitiesOf, getPrimaryMediaType, getPrimaryRepresentation, type ResourceDescriptor,
} from '@xynolog/core';

function ResourcePane({ session, id, onOpenResource }: {
  session: XynologSession;
  id: string;
  onOpenResource: (resourceId: string) => void;   // host-owned nav for a followed reference
}) {
  const { resource, annotations, loading, error } = useResourceLoader(session.client, resourceId(id));

  if (error) return <p role="alert">{error.message}</p>;
  if (loading || !resource) return <p>Loading…</p>;
  return (
    <LoadedResource session={session} resource={resource} annotations={annotations} onOpenResource={onOpenResource} />
  );
}

function LoadedResource({ session, resource, annotations, onOpenResource }: {
  session: XynologSession;
  resource: ResourceDescriptor;
  annotations: AnnotationsCollection;
  onOpenResource: (resourceId: string) => void;
}) {
  // A resource with no display has no media type, and nothing to load: the viewer says so.
  const mediaType = getPrimaryMediaType(resource);
  const render = mediaType === undefined ? 'none' : capabilitiesOf(mediaType)?.render ?? 'none';
  const byUrl = render !== 'text' && render !== 'none';

  // Load what the view reads: a text view takes the decoded text, a type with no preview takes
  // nothing, and every other view takes the address of the file it shows.
  const text = useResourceContent(render === 'text' ? session.client : null, resource['@id'], resource);
  const file = useMediaUrl(
    byUrl ? session.client : null, resource['@id'], getPrimaryRepresentation(resource)?.checksum,
  );

  // With no content the viewer shows the type and a download, so wait for what is on its way.
  if (text.loading || file.loading) return <p>Loading…</p>;
  return (
    <ResourceViewer
      locale="en"
      session={session}
      resource={{ ...resource, content: byUrl ? file.url : text.content }}
      annotations={annotations}
      onOpenResource={onOpenResource}
    />
  );
}
```

The viewer speaks the same bus as the rest of the SDK — annotation edits, hovers, and
reference navigations flow as `mark:*` / `browse:*` / `panel:open` events on `session`'s bus,
so an edit made elsewhere updates the open document live, with no refetch (recipe 11). Pass
`onOpenPanel` if your shell has side panels; omit it for a bare view. For annotate mode, the
overridable browse-renderer registry, and the batteries-included provider-based variant
(`ResourceViewerPage`), see `@xynolog/react-ui`.

**Mounting many viewers on one session** (a [conversation](#hold-a-conversation), whose messages
are each a resource, or a split-pane comparison) works on this same seam: in annotate mode each viewer emits its
creation signals scoped by `source` — the resource `'@id'` of the viewer the selection was
made in — so a host with N viewers routes each `mark:requested` to the right one by
`event.source === rid`, as data, not DOM heuristics.

## Headless (Node) vs. browser

The same code runs in both — only where the sign-in is kept differs: a `MemorySignIn`, your
own file-backed `SessionStorage` through `keptIn`, or the `SignInStore`, in Node; a
`localStorage`-backed `SessionStorage` in the browser.
The verb namespaces are identical either way.

Keep your orchestration framework-free (plain functions over the `session` / `session.client`
surface) and the same logic serves a browser app, a Node daemon, and a one-shot script.

---

## Cache persistence across reloads (B17)

Sessions built through `createHttpSessionFactory` persist their read caches through the
same `SessionStorage` adapter the session layer already uses — so a reloaded client
renders **last-seen data immediately** and reconciles in the background instead of
cold-starting every request. In the browser this is on by default (the react-ui
`XynologProvider` supplies `WebBrowserStorage`); a desktop or Node host gets it by
supplying its own `SessionStorage` — no other wiring.

What persists, per KB and per person (`<p>` is `personKey(did)` of the did the
gateway answers for the token, recorded on the stored sign-in once it answers):
- Five browse caches — the queries `refresh.json` marks `persisted`: `resource`,
  `annotations`, `annotation`, `entityTypes`, `tagSchemas` — under
  `xynolog.cache.<kbId>.<p>.<name>`. Lists, event histories, and the engines
  deliberately stay in-memory.
- The last **persisted** SSE event id PER SCOPE (a record under
  `xynolog.lastEventId.<kbId>.<p>`), written only alongside cache-document flushes
  so the bookmark can never claim more than the caches contain. Ephemeral
  (`e-*`) ids are never saved: they carry no replay meaning.

A session whose stored sign-in already names its person loads these as its client
is made; one whose gateway has not yet named the person keeps nothing until it does,
then attaches them. Forgetting the saved sign-in — signing out, removing the
knowledge base, signing in to it again, the issuer refusing a renewal, the gateway
refusing a renewed token — deletes every one of these keys of its person. A
session the SDK builds checks before each write that the sign-in it holds still
names its person: one whose sign-in is forgotten, or replaced with one that does
not name its person, here or in another tab, discards what it has not written and
writes nothing more. A client you assemble yourself, with a cache persistence you
make, writes unchecked. What two programs sharing one storage can still race on,
and what other code in the same program can, is in
[CACHE-SEMANTICS.md](https://github.com/xynolog/protocol/blob/main/contract/CACHE-SEMANTICS.md) (B17, item 6).

How reconciliation works — there is no reconcile code path, only the existing
contract: rehydrated entries serve immediately (plus one background
revalidation per observed key — B18); the SSE reconnect carries each scope's
persisted watermark on its subscribe-matrix entry; replayed events flow through
the normal handlers and invalidate exactly what changed (stale value stays
visible while the refetch runs); scoped `bus:resume-gap` blanket-invalidates
when replay can't cover. Failure states are never persisted, saves are
debounced with a flush on dispose, and stored documents are version-gated
(mismatch reads as empty).

Constructing a client directly (no factory)? Opt in explicitly:

```ts
import { XynologClient, HttpTransport, HttpContentTransport, baseUrl as brandBaseUrl, personKey } from '@xynolog/sdk';
import { BRIDGED_CHANNELS } from '@xynolog/core';

const raw = new HttpTransport({
  baseUrl: brandBaseUrl('http://localhost:4000'),
  channels: BRIDGED_CHANNELS,
  token$,
  timing: transportTiming,
});
const client = new XynologClient(raw, new HttpContentTransport(raw), raw, {
  timing: clientTiming,
  cachePersistence: { storage, kbId, personKey: personKey(did) },
});
```

Full behavioral contract: [CACHE-SEMANTICS.md](https://github.com/xynolog/protocol/blob/main/contract/CACHE-SEMANTICS.md) **B17**.

---

## Testing your consumer — `@xynolog/sdk/testing`

Test consumer behavior against the **real SDK pathway**, not a hand-rolled mock of it.
The SDK ships a contract double: a real `XynologClient` (real caches, real
`Bus.request`, real namespaces) over a scriptable transport.

```ts
import { createTestClient, refuseUnscriptedOperation } from '@xynolog/sdk/testing';

const { client, transport } = createTestClient({
  timing: clientTiming,   // a test that drives a timeout states its own, e.g. { ...clientTiming, busRequestTimeoutMs: 40 }
  transport: {
    makeResponse: (op) =>
      op === 'browse:entity-types-requested' ? { entityTypes: ['Person', 'Place'] } : refuseUnscriptedOperation(op),
  },
});
// Subscribe through the client; script the wire through the transport:
transport.queueReply('browse:resources-requested', pageOne, pageTwo); // sequenced replies
transport.state$.next('connecting');            // hold the attach gate
// FaultyTransport config also takes a fault schedule: drop / delay / duplicate / reject.
```

`queueReply` takes the `response`. A reply that names what it answers for beside
it, as a gathered context names its resource, takes that from the request, as a
gateway's does. `fail` reports a `TransportError` on the transport's `errors$`, as a
transport reports a request the gateway refused, so a session over it says the
failure on its own errors.

For state-unit factories — which take a `XynologSession` — `createTestSession({ timing,
transportTiming })` returns a real session over the same transport (`{ session, client, transport,
storage, token$ }`).

The content side is `inMemoryContent()`: the same in-memory `IContentTransport`
that backs `createTestClient`, exported for tests that drive content directly.
It stores what `putBinary` receives, and a read of something never stored throws,
as a real transport answers 404.

**Asserting what you sent.** `transport.requestLog` is the arrival-ordered record
of every request the wire saw — including the payload, so you never need a
hand-rolled per-channel listener to check an envelope:

```ts
await orchestrator.run();   // your code, driving the real client

const created = transport.requestLog.filter((e) => e.channel === 'mark:create-request');
expect(created).toHaveLength(1);
expect(created[0]!.payload).toMatchObject({ resourceId, request: { motivation: 'linking' } });
```

Entries carry `{ channel, action, correlationId, retryKey, payload }`: `action` is
what the fault schedule did to that emit (so a dropped or rejected request is still
logged — the ATTEMPT is visible), and `retryKey` is stable across re-issues of the
same logical request, which is how you assert retry budgets.

**The anti-pattern this replaces:** a hand-mocked transport encodes its author's model
of the contract, not the contract. A fixture can satisfy the type and still not behave as
a transport does, and a cast (`'connected' as never`, an inert `new Subject()`) hides the
difference from the compiler. If your test's subject is consumer behavior, start from
`createTestClient`; bespoke fixtures are for testing the transport contract itself.

Deterministic time: pass `busTimeoutMs` (e.g. `40`) when a test drives the cache's
retry/exhaustion path through timeouts. The cache's own breadcrumbs
(`[cache RETRY]`, `[cache IDLE]`) landing on `console.warn` are your proof the real
path ran. `invalidationWindowMs` is the same kind of knob for B19's window: a test that
sends a key two events passes a small value, and does not wait a second for the refetch the
window owes. `jobAskAgainMs` is the same for a followed job: how long `mark.delegate` or
`yield.delegate` waits before it asks for the job's status again, when asking failed.

---

## Where to go deeper

- **[Usage.md](./Usage.md)** — the per-namespace reference: every method, every option.
- **[REACTIVE-MODEL.md](./REACTIVE-MODEL.md)** — return shapes, await-vs-subscribe, the bus.
- **[STATE-UNITS.md](./STATE-UNITS.md)** — the state-unit pattern for reactive UIs.
- **[@xynolog/react-ui](https://github.com/xynolog/sdk/blob/main/typescript/react-ui/README.md)** — React components for browser UIs, including the embeddable `ResourceViewer` shown above.
- **[CACHE-SEMANTICS.md](https://github.com/xynolog/protocol/blob/main/contract/CACHE-SEMANTICS.md)** — the read-through cache contract behind `browse.*`.
- **[`protocol/contract/`](https://github.com/xynolog/protocol/blob/main/contract/README.md)** — the contract: the eight verbs, the bus, and what every SDK is held to.

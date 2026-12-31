# `@xynolog/sdk` Usage Guide

## Table of Contents

- [Orientation](#orientation)
- [Setup](#setup)
- Writing
  - [Yield — Resource Creation and Generation](#yield)
  - [Mark — Annotation CRUD and Delegation](#mark)
  - [Bind — Reference Linking](#bind)
  - [Frame — Schema Vocabulary](#frame)
  - [Instrument — What an Act Was Done With](#instrument)
- Reading
  - [Browse — Reading Resources and Annotations](#browse)
  - [Match — Search](#match)
  - [Gather — LLM Context Assembly](#gather)
- Directing attention
  - [Beckon — Attention Coordination](#beckon)
- [Auth — Authentication](#auth)
- [System — health and status](#system)
- [Job — Asking, Taking and Ending](#job)
- [Conversation — Turns, and a Model's Runs](#conversation)
- [Bus Connection](#bus-connection)
- [Debugging the bus](#debugging-the-bus)
- [Error Handling](#error-handling)
- [Logging](#logging)

## Orientation

Three framings hold the SDK's surface together. Skim them once and the per-namespace details below become predictable.

**Eight verbs.** Every operation belongs to one of eight flows that describe what a participant *does* with a shared corpus: four that write (*yield, mark, bind, frame*), three that read (*browse, match, gather*), and one that directs attention (*beckon*). Frame writes the vocabulary the other writing verbs draw on. Each flow is a namespace on `XynologClient`. The verb is the unit of mental model; methods belong to flows, not to nouns. The protocol-level definitions live in [`protocol/contract/flows`](https://github.com/xynolog/protocol/tree/main/contract/flows); the per-namespace examples in this guide track the same vocabulary.

**Six return shapes.** Method return types follow a predictable convention:

| Shape | Naming | When to reach for it |
|---|---|---|
| `Promise<T>` | past-tense or short noun (`mark.annotation`, `auth.me`) | atomic gateway ops — one round-trip, one value |
| `StreamObservable<T>` | plain verb (`gather.annotation`, `match.search`) | long-running progress streams — `await` for the final value, `.subscribe(...)` for every emit |
| `DelegationObservable` | `delegate` (`mark.delegate`, `yield.delegate`) | a job somebody else does — `await` for the job once it is complete, `.subscribe(...)` for the job each time it changes |
| `CacheObservable<T>` | plain noun (`browse.resource`, `browse.annotations`) | live queries — `.subscribe(...)` for `CacheState` emissions (`pending`/`ready`/`failed`, kept live), `.fresh()` for an explicit one-shot fetch |
| `void` | imperative verb (`beckon.hover`, `mark.request`) | local signals — fire-and-forget onto the client's own bus, coordinating one viewer's interface |
| `Promise<number \| undefined>` | imperative verb aimed at other participants (`beckon.openResource`, `beckon.sparkleAll`) | wire drives — beckon every other participant's viewer; resolves with the `/bus/emit` subscriber count, or `undefined` when the gateway cannot count, so a driver can tell an empty room from a full one |

Streams, delegations and uploads are thenable, so `await` works without learning RxJS. Live queries are deliberately NOT thenable — the one-shot network read is always spelled `.fresh()`, and subscribing yields typed states rather than `T | undefined`. Full design in [REACTIVE-MODEL.md](./REACTIVE-MODEL.md).

**Collaboration primitives.** The last row above, the wire drives (`beckon.attention`, `beckon.click`, `beckon.openResource`, `beckon.sparkleAll`), is the SDK's contribution to multi-participant coordination: each reaches every other participant's viewer. The `void` signals in the fifth row (`beckon.hover`, `bind.initiate`, `browse.click`) stay on the client's own bus. A human hovers; an AI agent reacts. An agent emits a sparkle; a human's UI lights up. This is *protocol-level* coordination on the same typed namespace surface as data operations. Observers reach the same signals via `client.bus.on(channel)` — see [`REACTIVE-MODEL.md` § Two paths to the bus](./REACTIVE-MODEL.md#two-paths-to-the-bus).

## Setup

There are three idiomatic construction shapes, by audience:

### Scripts: `XynologSession.signInDevice(...)`, then `XynologSession.fromKept(...)`

A script signs in at the knowledge base's identity provider with the device grant: `signInDevice` discovers the issuer from the gateway (RFC 9728), asks it for a code, hands the verification URL to `onCode`, and resolves once the person has approved in any browser, with the sign-in kept in the `SignInKept` it was given. `fromKept` then opens a session over that sign-in. `XynologClient` has no signIn factory: a bare token lives for minutes, as long as the issuer says, with nothing to renew it, so any script outliving that window would start failing in ways nothing surfaced. The session machinery is what makes tokens safe to hold: proactive refresh at the issuer, each renewal kept where the sign-in is, validation, lifecycle observables.

Where the sign-in is kept decides what a restart does: a `MemorySignIn` lives as long as the process; `keptIn(storage, kb.id)` keeps it in a `SessionStorage` under the knowledge base's `id`, so distinct scripts sharing one storage must use distinct `id`s; an entry of the `SignInStore` is a sign-in in the [file a person's programs share](./SIGN-IN.md#the-sign-in-store), renewed there for all of them. `signOut(kept)` revokes it at the issuer and forgets it.

Every request waits the timing its caller gives: a `ClientTiming` for the client's bus requests, and a `TransportTiming` for its HTTP transport and the issuer. `@xynolog/core`'s `DEFAULT_CLIENT_TIMING` and `DEFAULT_TRANSPORT_TIMING` are Protocol's table (`client/timing.json`); a caller that wants other bounds builds its own from them (`{ ...DEFAULT_TRANSPORT_TIMING, httpRequestTimeoutMs: 5_000 }`). The SDK reads neither itself. The snippets below call the two records `clientTiming` and `transportTiming`.

```typescript
import { MemorySignIn, XynologSession, type KnowledgeBase } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING, kbDid } from '@xynolog/core';

const clientTiming = DEFAULT_CLIENT_TIMING;
const transportTiming = DEFAULT_TRANSPORT_TIMING;
const kb: KnowledgeBase = {
  id: 'my-watcher',
  label: 'My Watcher',
  did: kbDid('my-watcher.example'),   // did:web:my-watcher.example
  endpoint: { kind: 'http', host: 'localhost', port: 4000, protocol: 'http' },
};

const kept = new MemorySignIn();
await XynologSession.signInDevice({
  kb,
  kept,
  transportTiming,
  onCode: ({ verificationUri, userCode }) => console.log(`Open ${verificationUri} and enter ${userCode}`),
});
const opened = await XynologSession.fromKept({ kb, kept, clientTiming, transportTiming });

// opened.session.client is the same XynologClient surface; the session
// manages the access-token lifecycle around it (proactive refresh,
// validation, each renewal kept in `kept`).

opened.dispose(); // when done: the client it was built with, then the session
```

`fromKept` gives an `OpenedSession`: the session and the client it was built with. A session only uses its client, so the two end together, and `opened.dispose()` is what ends them. `opened.session.dispose()` alone would leave the client's event stream open.

`KnowledgeBase` is a uniform shape regardless of transport kind. The transport-specific connection details live in the nested `endpoint` discriminated union (`{ kind: 'http', host, port, protocol }` for HTTP gateways, `{ kind: 'local', kbId }` for a transport with no wire). Code that doesn't construct transports never inspects `endpoint`.

The session refreshes at the issuer with the refresh token the grant returned. For non-standard flows (a service account's client-credentials grant, an interactive re-prompt), supply `refresh` to `XynologSession.fromHttp(...)` instead.

A browser app signs in with the authorization code grant instead: `XynologBrowser.beginSignIn` sends the person to the issuer and `completeSignIn` finishes on the callback page. Already hold an access and refresh pair from either grant? Keep it in a `MemorySignIn` and open it with `XynologSession.fromKept(...)`.

### Already-have-a-token: `XynologClient.fromHttp(...)` / `XynologSession.fromHttp(...)`

For consumers that already hold a JWT (CLI cached-token path, env-var token, embedded auth flow that produced one elsewhere), skip the auth round-trip:

```typescript
import { MemorySignIn, XynologClient, XynologSession } from '@xynolog/sdk';

// One-shot
const xynolog = XynologClient.fromHttp({
  baseUrl: 'http://localhost:4000',
  token: 'your-jwt',
  clientTiming,
  transportTiming,
});

// Long-running — supply your own refresh callback. Gives an OpenedSession.
const opened = XynologSession.fromHttp({
  kb: {
    id: 'local',
    label: 'Local Gateway',
      endpoint: { kind: 'http', host: 'localhost', port: 4000, protocol: 'http' },
  },
  // Nothing is kept: the token is on hand, and `refresh` renews it.
  kept: new MemorySignIn(),
  baseUrl: 'http://localhost:4000',
  token: 'your-jwt',
  clientTiming,
  transportTiming,
  // Given the token the session holds; return a new access token, or null.
  refresh: async (holding: string | null) => null,
});
await opened.session.ready;
```

The session factory owns the load-bearing "same `BehaviorSubject` instance flows into both transport and session" invariant for you — there is no separate `token$` to thread.

### Manual construction (advanced)

When you need direct control of `token$`, an alternate transport, or to inject a `tokenRefresher` callback at the transport level (it is told the token the gateway refused), construct each piece by hand. A transport assumes no channels of its own: a full client gives it `BRIDGED_CHANNELS`.

```typescript
import { XynologClient, HttpTransport, HttpContentTransport } from '@xynolog/sdk';
import { AccessToken, baseUrl } from '@xynolog/sdk';
import { BRIDGED_CHANNELS } from '@xynolog/core';
import { BehaviorSubject } from 'rxjs';

const token$ = new BehaviorSubject<AccessToken | null>(AccessToken('your-jwt'));
const transport = new HttpTransport({
  baseUrl: baseUrl('http://localhost:4000'),
  channels: BRIDGED_CHANNELS,
  token$,
  timing: transportTiming,
});
// HttpTransport implements both ITransport and IGatewayOperations; passing it
// as the third arg wires `client.auth` and `client.system`. Non-HTTP transports
// implement only ITransport — omit the third arg and `client.auth` / `.system`
// are `undefined`.
const xynolog = new XynologClient(transport, new HttpContentTransport(transport), transport, {
  timing: clientTiming,
});

// Update token from outside
token$.next(AccessToken(newToken));
```

`@xynolog/sdk` re-exports the common branded types and the functions that make them from `@xynolog/core`, for one-import convenience.

The four kinds of id are made by their constructors: `resourceId`, `annotationId`, `jobId`, `userId`. Each holds text to its kind's rule, which is the spec's ([`protocol/definitions/tables/identifiers/kinds.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/identifiers/kinds.ml)), and throws a `TypeError` for text the rule refuses: a resource's, an annotation's and a job's id is a name of 1 to 128 letters, digits, `_` and `-`, never a URI or a path, and whoever did something is named by a DID. One kind is not assignable to another, and what the knowledge base answers is typed already, so a constructor stands only where text enters: a URL, a form, a script's argument.

```ts
import { resourceId as makeResourceId } from '@xynolog/sdk';

function opened(href: string) {
  const id = makeResourceId(new URL(href).pathname.split('/').at(-1) ?? ''); // throws if it is not an id
  return xynolog.browse.resource(id);
}
```

`AccessToken`, `baseUrl` and `entityType` are casts: they brand and check nothing.

### Public bus access

The client does **not** expose `emit / on / stream` methods. All bus traffic flows through typed namespace methods (`xynolog.mark.archive(...)`, `xynolog.browse.resource(...)`, etc.). The sanctioned escape hatch for a channel read by name is the client's own bus, `xynolog.bus.on(channel)`, or the typed bus over its transport, `xynolog.wire` (`emit`, `frames`, `request`). A channel of a resource's scope is read on the wire for its resource, `xynolog.wire.frames(channel, resourceId)`, which holds the scope while it is read. See [`REACTIVE-MODEL.md` § Two paths to the bus](./REACTIVE-MODEL.md#two-paths-to-the-bus).

## Yield

```typescript
// File upload — UploadObservable: subscribe for the upload lifecycle
// (`started` → optional `progress` → `finished`); await for `{ resourceId }`.
const { resourceId } = await xynolog.yield.resource({
  name: 'My Document',
  file: new File([content], 'doc.md'),
  format: 'text/markdown',
  storageUri: 'file://docs/doc.md',
});

// `language` says which language the content is in, as a tag such as 'de'. The
// SDK fills in none. State it for a scanned PDF above all: a worker reads its
// letters in that language, in English where none is stated, and it can't be
// changed afterwards.
const { resourceId: scanId } = await xynolog.yield.resource({
  name: 'Brief, 1891',
  file: scan,
  format: 'application/pdf',
  language: 'de',
  storageUri: 'file://letters/brief-1891.pdf',
});

// A resource can hold several files. `file` is its display, the resource's
// content; `representations` are the others, sent in the same upload. The
// `rel` of each says what it is for: 'source', 'thumbnail', 'preview',
// 'optimized' or 'other'. If one is refused, so is the whole upload.
const { resourceId: sketchId } = await xynolog.yield.resource({
  name: 'Harbour',
  file: picture,
  format: 'image/png',
  storageUri: 'file://sketches/harbour.png',
  representations: [{
    file: drawing,
    format: 'application/vnd.apple.drawing',
    rel: 'source',
    storageUri: 'file://sketches/harbour.drawing',
  }],
});

// Add a file to a resource there is. It replaces none: a `storageUri` another
// file has is refused, with the code `conflict`. The answer is the file as the
// resource holds it. A resource holds the same bytes once, so for bytes it has
// already that is the file that has them, with its own `rel` and `storageUri`.
const { representation } = await xynolog.yield.representation(sketchId, {
  file: thumbnail,
  format: 'image/png',
  rel: 'thumbnail',
  storageUri: 'file://sketches/harbour-small.png',
});
console.log(representation.storageUri, representation.checksum);

// AI generation from a gathered context — DelegationObservable: subscribe for
// the job each time it changes, await for the job once it is complete. The
// params are one `yield` job's: `yields`, `title`, `storageUri` and `context`
// are required. A try that failed and is made again gives the job as `pending`,
// with how it ended in `lastAttempt`, on a stream that stays open; a failure
// that is final rejects, as `job.failed`. The optional
// `entityTypes` are stamped on the synthesized resource (so
// `browse.resources({ entityType: 'Character' })` finds it) and also
// fed into the LLM prompt as a topical bias.
xynolog.yield.delegate({
  yields: 'resource',
  title: 'Generated Summary',
  storageUri: 'file://generated/summary.md',
  context: gatheredContext,
  entityTypes: ['Character', 'Hero'],
}).subscribe({
  next: (job) => console.log(job.status, job),
  complete: () => console.log('Resource generated'),
});

// ONE generation entry point: the context's focus decides the shape.
// An annotation-focus context (from gather.annotation) auto-binds the new
// resource to the reference; a resource-focus context (from gather.resource)
// mints a source→derived provenance annotation. The job's ids derive from
// the focus — there are no id parameters to mismatch. `outputMediaType`
// sets the generated resource's media type — default `text/markdown`; the
// worker validates it.
//
// Output shape is caller-controlled:
//   task      — framing: 'resource' | 'answer' | 'summary', or ANY string (used
//               verbatim as the framing; the worker warns — loud, never silent).
//   structure — shape: 'prose' | 'sections' | 'chat', or any string (becomes a
//               freeform "organize as: …" directive + warn). UNSET ⇒ no structure
//               directive at all — task framing + model decide. maxTokens is
//               length only; it never implies structure.
//   prompt    — refines HOW (an authoritative Instruction under the framing);
//               task says WHAT. They compose.
// Every context excerpt the worker embeds is id-labelled ([<resourceId>], or
// [<resourceId>/<annotationId>] for annotation-derived passages), and
// `cite: true` makes that actionable: the model wraps the words each source
// supports as [[<id>: <claim>]], and a bare [[<id>]] becomes the source's
// name. The worker takes the tokens out before storage and mints each
// citation as a W3C linking annotation on the generated resource (target:
// exactly the cited words; body → the cited source). Citations arrive as
// ordinary references — navigable in a viewer — NOT inline links; ids
// absent from the context are dropped with a warn (hallucination guard).
// Composes with task/structure; a delegated 'linking' pass afterwards still
// works alongside it.
// The Q&A recipe: ask the question via `title`, then
xynolog.yield.delegate({
  yields: 'resource',
  title: 'What does the appendix say about retry budgets?',
  storageUri: 'file://generated/answer.md',
  context: resourceContext,
  task: 'answer',
  structure: 'prose',
  cite: true,
  prompt: 'Be terse.',
  outputMediaType: 'text/markdown',
}).subscribe({
  next: (job) => console.log(job.status, job),
  complete: () => console.log('Resource generated'),
});

// The OUTCOME. Awaiting gives the job once it is complete. `made` is what the
// knowledge base has recorded for it: the resource, or nothing where the job
// was declined. `result` is what whoever did the job says of it. One check
// narrows each without a cast.
const done = await xynolog.yield.delegate({
  yields: 'resource',
  title: 'Generated Summary',
  storageUri: 'file://generated/summary.md',
  context: gatheredContext,
});
if (done.made && 'resourceId' in done.made) {
  const { resourceId, resourceName } = done.made;
  // resourceId is SAFE TO LINK: the job is complete only once every
  // cite-minted citation annotation has attached — the ordering
  // guarantee documented in the Yield flow. (yield:create-ok fires earlier,
  // when the row exists, and answers only its own caller.)
  // truncated=true means the model stopped at the maxTokens ceiling — the
  // artifact is cut off, not complete. Say so; don't report a clean success.
  const truncated = done.result && 'truncated' in done.result && done.result.truncated;
  console.log(resourceName, resourceId, truncated ? '(truncated)' : '');
}

// Clone: a new resource, stored where you say, as an upload is
const { token } = await xynolog.yield.cloneToken(resourceId);
const source = await xynolog.yield.fromToken(token);
await xynolog.yield.createFromToken({
  token,
  name: 'Clone',
  content,
  storageUri: 'file://docs/clone.md',
});
```

A message of a conversation is a resource too, and is made by `yield.message`: see [Conversation](#conversation).

What the files of a resource are, and which one is its content, is in Protocol's [ARCHIVIST.md § What each event changes](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#what-each-event-changes).

## Mark

Commands return Promises that resolve when the knowledge base has recorded them. Results appear on the `browse` live queries. `mark.annotation` takes the W3C-shaped annotation directly — `target.source` is the resource the annotation is anchored on, and the resulting `annotationId` is already branded so you can pass it to other namespace methods (`bind.body`, `gather.annotation`, etc.) without a manual cast. An annotation you make for a job you hold names it, with `jobId` and `attempt`, as an upload does: [Developer Guide § Ask for a job, or take one](./DEVELOPER-GUIDE.md#12-ask-for-a-job-or-take-one).

Adding to the entity-type vocabulary is [Frame](#frame). Mark classifies a resource with types the vocabulary has.

```typescript
// Create an annotation. The wire layer derives `resourceId` from
// `input.target.source`.
const { annotationId } = await xynolog.mark.annotation({
  motivation: 'highlighting',
  target: {
    source: resourceId,
    selector: [
      { type: 'TextPositionSelector', start: 0, end: 11 },
      { type: 'TextQuoteSelector', exact: 'Hello World' },
    ],
  },
  // highlighting annotations carry no body — motivation + target is
  // the whole annotation per the W3C Web Annotation Model.
});

// Delete an annotation
await xynolog.mark.delete(resourceId, annotationId);

// Archive / unarchive
await xynolog.mark.archive(resourceId);
await xynolog.mark.unarchive(resourceId);

// Replace a resource's own entity-type classification — replace/diff:
// pass the current types and the desired full set; the difference is
// recorded as mark:entity-tag-added / -removed events, so the change
// surfaces in browse.resources({ entityType }). (Stamps the resource
// with types from the Frame vocabulary — defining the vocabulary
// itself is frame.addEntityTypes.)
await xynolog.mark.updateEntityTypes(resourceId, ['Draft'], ['Draft', 'Question']);

// A delegated annotation pass — DelegationObservable: subscribe for the job
// each time it changes, await for the job once it is complete. The params
// state the motivation and what that motivation takes.
xynolog.mark.delegate(resourceId, {
  motivation: 'linking',
  entityTypes: ['Person', 'Organization'],
}).subscribe({
  next: (job) => console.log(job.status, job),
  error: (err) => console.error('Failed:', err.message),
  complete: () => console.log('Done'),
});
```

Each motivation takes its own params and no others; [the Mark flow](https://github.com/xynolog/protocol/blob/main/contract/flows/MARK.md#delegation) lists them. The complete job says two things of its work. `made` is what the knowledge base has recorded for it: how many `annotations`. `result` is what whoever did the job says of it ([`MarkJobResult`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_result.ml)), one of two. Work that was done gives its counts, the same for every motivation: `found`, how many passages were proposed; and `errors`, how many of those could not be anchored in the text, absent when none. A resource whose text could not be read gives a decline, `{ declined: true, reason }`. A person who does a job may give no result.

A delegation asks anybody who takes such jobs. A last argument, `askedOf`, asks one person or agent by DID: [Developer Guide § Ask for a job, or take one](./DEVELOPER-GUIDE.md#12-ask-for-a-job-or-take-one).

## Bind

One method. The result arrives on `xynolog.browse.annotations()` via the enriched `mark:body-updated` event.

```typescript
await xynolog.bind.body(resourceId, annotationId, [
  { op: 'add', item: { type: 'SpecificResource', source: targetResourceId, purpose: 'linking' } },
]);
```

## Frame

The schema-layer flow. Frame operates on the KB's conceptual vocabulary — what *kinds* of things exist (entity types) and what structural-analysis taxonomies are recognized (tag schemas). Where the other seven flows act on content, Frame acts on the schema layer the content is expressed in. Live reads of either vocabulary stay on Browse (`browse.entityTypes()`, `browse.tagSchemas()`) — Frame owns writes; Browse owns reads.

### Entity types

```typescript
// Add a single entity type: gives `true` if the knowledge base did not have it
const isNew = await xynolog.frame.addEntityType('Person');

// Add multiple in one call: gives the ones that were new, in this order
const added = await xynolog.frame.addEntityTypes(['Location', 'Organization', 'Event']);

// Live-read the current vocabulary (lives on Browse, not Frame)
xynolog.browse.entityTypes().subscribe((types) => {
  console.log('Current vocabulary:', types);
});
```

Adding a type the vocabulary already has changes nothing: no event is recorded or published. So a script can add its types each time it starts, and goes by what the call gives rather than waiting for an event.

### Tag schemas

Tag schemas are structural-analysis frameworks (IRAC, IMRAD, Toulmin, custom). They're **runtime-registered per knowledge base** — the SDK ships the type, the KB owns the schema data and registers it via `frame.addTagSchema(...)` at session/skill startup. The dispatcher embeds the resolved schema in worker job params at job-creation time, so an unknown `schemaId` rejects synchronously with `Tag schema not registered: <id>`.

```typescript
import type { TagSchema } from '@xynolog/sdk';

// Define the schema (typically lives in your KB's `src/tag-schemas.ts`).
const LEGAL_IRAC_SCHEMA: TagSchema = {
  id: 'legal-irac',
  name: 'Legal Analysis (IRAC)',
  description: 'Issue / Rule / Application / Conclusion framework for legal reasoning',
  domain: 'legal',
  tags: [
    { name: 'Issue',       description: 'The legal question to be resolved',  examples: ['What must the court decide?'] },
    { name: 'Rule',        description: 'The relevant law or legal principle', examples: ['What law applies?'] },
    { name: 'Application', description: 'How the rule applies to the facts',  examples: ['How does the law apply here?'] },
    { name: 'Conclusion',  description: 'The resolution',                       examples: ['What is the holding?'] },
  ],
};

// Register at startup. A schema equal to the registered one with its
// id changes nothing, and no event is recorded: the call gives `false`.
// It gives `true` for one that is new, and for one that differs, which
// replaces the registered one.
const changed = await xynolog.frame.addTagSchema(LEGAL_IRAC_SCHEMA);

// Now a delegated tagging pass can use it.
await xynolog.mark.delegate(rId, {
  motivation: 'tagging',
  schemaId: LEGAL_IRAC_SCHEMA.id,
  categories: LEGAL_IRAC_SCHEMA.tags.map((t) => t.name),
});

// Live-read registered schemas (Browse, not Frame). The cache
// invalidates on `frame:tag-schema-added` so it stays current as new
// schemas land.
xynolog.browse.tagSchemas().subscribe((st) => {
  if (st.status === 'ready') console.log('Registered schemas:', st.value.map((s) => s.id));
});
```

The full contract is [`protocol/contract/flows/FRAME.md`](https://github.com/xynolog/protocol/blob/main/contract/flows/FRAME.md): what each call records in the vocabulary's stream, when two schemas are equal, and what happens when several callers add the same thing at once. There are no schema-evolution operations (rename / remove / version / migrate).

## Instrument

A call that records something can say what it was done with: a model, a text extractor, an application, a pen. Each thing is an `Instrument`, with a `name`, and maybe a `provider`, a `version` and `settings`.

```typescript
import type { Instrument } from '@xynolog/sdk';

const instrument: Instrument[] = [
  { name: 'gemma3:27b', provider: 'ollama', settings: { temperature: 0.2 } },
];

// The calls of mark, bind and frame take it last.
const { annotationId } = await xynolog.mark.annotation({
  motivation: 'highlighting',
  target: { source: resourceId, selector: [{ type: 'TextQuoteSelector', exact: 'Hello World' }] },
}, instrument);
await xynolog.mark.updateEntityTypes(resourceId, ['Draft'], ['Draft', 'Question'], instrument);

// An upload states it in its request, and each further file states its own.
const { resourceId: sketchId } = await xynolog.yield.resource({
  name: 'Harbour',
  file: picture,
  format: 'image/png',
  storageUri: 'file://sketches/harbour.png',
  instrument: [{ name: 'Sketchbook', version: '3.1' }],
  representations: [{
    file: thumbnail,
    format: 'image/png',
    rel: 'thumbnail',
    storageUri: 'file://sketches/harbour-small.png',
    instrument: [{ name: 'ImageMagick' }],
  }],
});

// So does a clone.
const { token } = await xynolog.yield.cloneToken(resourceId);
await xynolog.yield.createFromToken({
  token,
  name: 'Clone',
  content,
  storageUri: 'file://docs/clone.md',
  instrument,
});

// What was made shows it, and so does each event of the history.
const highlighted = await xynolog.browse.annotation(resourceId, annotationId).fresh();
console.log(highlighted.instrument?.map(({ name }) => name));
```

| Takes one | Calls |
|---|---|
| Last, after the call's other arguments | `mark.annotation`, `mark.delete`, `mark.archive`, `mark.unarchive`, `mark.updateEntityTypes`, `mark.nameConversation`, `bind.body`, `frame.addEntityType`, `frame.addEntityTypes`, `frame.addTagSchema`, `yield.turn`, `conversation.startRun`, `conversation.callTools`, `conversation.returnTool`, `conversation.endRun`, `job.take`, `job.complete`, `job.release`, `job.cancel` |
| In its request | `yield.resource` and each of its `representations`, `yield.representation`, `yield.anchoredText`, `yield.createFromToken`, `yield.message` |
| Last, on a job a worker holds | `commit`, `complete`, `fail`, `release`: see the [worker skill](https://github.com/xynolog/sdk/blob/main/skills/xynolog-worker/SKILL.md#doing-a-job) |

- **It is the caller's own word.** The knowledge base records it beside who acted, and never checks it.
- **Each call says its own.** None is kept for the next. Where there is nothing to say, leave it out: an empty list is refused.
- **A setting is a number, a text of at most 256 characters, or true or false.** One named as a credential is, such as `apiKey`, is refused. What is recorded stays in the event log, so put no secret under any other name.
- **Who acted is never sent.** The knowledge base names them, a person or software alike, from the account that made the call. An annotation that states a `creator`, a `generator`, a `wasAttributedTo` or an `instrument` of its own is refused.
- **`mark.delegate` and `yield.delegate` take none.** Whoever does the job says what they used.

## Browse

Browse methods read from materialized views. Live queries return `CacheObservable<T>`: `.subscribe(...)` yields `CacheState<T>` emissions (`pending` → `ready`, with `failed` as an in-stream state — the subscription never dies), kept live by bus-event invalidation; `.fresh()` is the explicit one-shot fetch.

### Streams vs live queries

Streaming methods (`gather.annotation`, `match.search`) return `StreamObservable<T>` — thenable, so `await` resolves the final value. Delegated jobs (`mark.delegate`, `yield.delegate`, `yield.delegateAnchoredText`) return `DelegationObservable` — thenable too: `await` resolves the job once it is complete (`JobComplete`). Live-query methods (`browse.resource`, `browse.resources`, `browse.annotations`, `browse.annotation`, `browse.events`, `browse.entityTypes`, `browse.tagSchemas`, `browse.engines`, `browse.conversations`, `browse.conversation`, `browse.conversationRun`, `match.resources`, `gather.referencedBy`) return `CacheObservable<T>` — NOT thenable; subscribe for the live view or call `.fresh()` for a fresh value. `.pipe(...)` composes with RxJS operators on either (and loses the stream thenable). See [REACTIVE-MODEL.md](./REACTIVE-MODEL.md) for the design rationale and method-by-method assignment.

### Live Queries (subscribe)

```typescript
import { isReady, readyValue } from '@xynolog/sdk';
import { filter } from 'rxjs/operators';

// Subscribe to a resource — re-emits on yield:updated, mark:archived, etc.
xynolog.browse.resource(resourceId).subscribe((st) => {
  if (st.status === 'ready') console.log('Resource:', st.value.name);
  else if (st.status === 'failed') console.error('Load failed:', st.error);
  // 'pending' — render a skeleton
});

// Subscribe to annotations — re-emits on mark:added, mark:removed, mark:body-updated
xynolog.browse.annotations(resourceId).subscribe((st) => {
  console.log('Annotations:', readyValue(st)?.length);   // readyValue: value | undefined
});

// Subscribe to entity types — re-emits on frame:entity-type-added (global stream)
xynolog.browse.entityTypes().pipe(filter(isReady)).subscribe((st) => {
  console.log('Entity types:', st.value);
});

// One-shot read — the network round trip is always spelled .fresh().
const resource = await xynolog.browse.resource(resourceId).fresh();   // ResourceDescriptor; rejects on failure
```

### One-Shot Reads (Promise)

```typescript
// Text content
const content = await xynolog.browse.resourceContent(resourceId);

// The bytes of the resource's content, its display, as stored; the stored media type comes back as `contentType`
const { data, contentType } = await xynolog.browse.resourceRepresentation(resourceId);

// Another of the resource's files, by the `checksum` its description gives.
// `representations` is one file or a list of them. A file may state no checksum:
// check for it, since a call given none reads the display.
const { representations } = await xynolog.browse.resource(resourceId).fresh();
const source = [representations].flat().find(({ rel }) => rel === 'source');
if (source?.checksum) {
  const original = await xynolog.browse.resourceRepresentation(resourceId, source.checksum);
  console.log(original.contentType, original.data.length);
}

// Event history: each event as the log holds it, with the `agent` who did it
const events = await xynolog.browse.resourceEvents(resourceId);
const who = events.map((event) => event.agent.name ?? event.agent['@id']);

// Annotation history: one annotation's events, in order
const history = await xynolog.browse.annotationHistory(resourceId, annotationId);

// Everybody the knowledge base knows by name, people and software alike.
// Give it DIDs to ask after those alone; one with no name is left out.
const everybody = await xynolog.browse.profiles();
console.log(everybody.map((one) => `${one.name}: ${one['@id']}`));

// File browser
const files = await xynolog.browse.files('/docs', 'mtime');

// What the knowledge base says of itself: { name, domain, gitBranch? }.
// Asked on every call and never cached — a branch changes with no event.
const { name, domain, gitBranch } = await xynolog.browse.kb();
```

An annotation's target, selector and body each come in more than one shape. The SDK's readers
(`getTargetSource`, `getAnnotationExactText`, `getBodySource`, `getEntityTypes` and their
siblings) read each whichever it is:
[Developer Guide § Read resources and annotations](./DEVELOPER-GUIDE.md#3-read-resources-and-annotations).

## Match

`match.search` finds what a reference could refer to. It is long-running, and returns a `StreamObservable` of scored results — `await` for the final emission, or `subscribe` for streaming progress. `referenceId` is typed as `AnnotationId` (the annotation containing the reference body to search candidates for).

```typescript
xynolog.match.search(resourceId, referenceId, gatheredContext, {
  limit: 10,
  useSemanticScoring: true,
}).subscribe({
  next: (result) => {
    console.log('Results:', result.response);
  },
});
```

`match.resources` searches resources by text. It is a live query, like the listing `browse.resources`: subscribe to it, or call `.fresh()`. Its filters are `archived`, `entityType` and `limit`. The answer's `matchKind` is `'lexical'` when the text matched, and `'semantic'` when nothing matched by text and these resources discuss the query.

```typescript
const found = await xynolog.match.resources('ontology', { entityType: 'Concept', limit: 20 }).fresh();
console.log(found.matchKind, found.resources.map((r) => r.name));
```

## Gather

`gather.annotation` is long-running, and emits exactly one value: the completion, which
carries the `GatheredContext` directly on `.response`.

```typescript
xynolog.gather.annotation(resourceId, annotationId, { contextWindow: 2000 }).subscribe({
  next: (complete) => console.log('Context:', complete.response),
  error: (err) => console.error('Failed:', err.message),
});
```

`gather.resource` gathers context for a **whole resource** (no annotation anchor), shaped as
a `Promise` rather than an Observable, resolving the `GatheredContext` directly:

```typescript
const context = await xynolog.gather.resource(resourceId, {
  depth: 2,
  maxResources: 10,
  excludeEntityTypes: ['Draft'],   // omit these entity types from the semantic recall
});
```

`gather.referencedBy` gives a page of what refers to a resource, newest first. An entry's `kind` says
which it is: an `annotation` elsewhere that is bound to the resource, with the resource it is on and
the text it covers, or a `conversation` the resource is part of. `total` is how many there are in all.
A page has 50 entries where no `limit` is stated, and 100 at most; `offset` passes over the entries
before it, and `motivation` keeps to annotations of that kind. It is a live query, one for each
resource and filters.

```typescript
const { referencedBy, total } = await xynolog.gather.referencedBy(resourceId).fresh();
console.log(`${referencedBy.length} of ${total}`);
for (const ref of referencedBy) {
  if (ref.kind === 'annotation') console.log(`${ref.resourceName ?? ref.target.source}: "${ref.target.selector.exact}"`);
  else console.log(`the conversation ${ref.title ?? ref.conversationId}`);
}

// The page after it
const next = await xynolog.gather.referencedBy(resourceId, { offset: referencedBy.length }).fresh();
```

## Beckon

Attention coordination, with two audiences the return type states. Local signals (`void`)
are this viewer's own fan-out. Wire drives (`Promise<number | undefined>`) beckon every
**other** participant — the guided-tour moves — and resolve with the subscriber count, or
`undefined` when the gateway cannot count, so a driver can tell an empty room from a full one.

```typescript
// Wire drives — every other participant's viewer
const watching = await xynolog.beckon.attention(resourceId, annotationId);
if (watching === 0) console.warn('nobody is watching');
await xynolog.beckon.attention(resourceId);    // the resource as a whole
await xynolog.beckon.openResource(resourceId); // open it on their screens
await xynolog.beckon.sparkleAll(annotationId); // sparkle it on their screens

// Local signals — this viewer only (never the wire)
xynolog.beckon.hover(annotationId);
xynolog.beckon.sparkle(annotationId);
```

`browse.openResource()` / `beckon.openResource()` are the teachable pair: browse opens it
for **me**, beckon opens it for **everyone else**. `sparkleAll` carries an audience marker
only because its unmarked sibling (`sparkle`, the just-created-annotation affordance) lives
in the same namespace and must stay local.

## Auth

Like `system`, the `auth` namespace lives on `IGatewayOperations` and is `undefined` on a `XynologClient` constructed without a gateway. HTTP-context callers narrow with `!`:

```typescript
const user = await xynolog.auth!.me();
const metadata = await xynolog.auth!.protectedResourceMetadata();  // which issuers this KB trusts
const { url, expiresInSeconds } = await xynolog.auth!.mediaUrl(resourceId, checksum);
```

`mediaUrl` gives an address that opens one file of a resource by itself, for an image, a player or a download link, which can send no header. `checksum` is the one the resource's description gives for that file. Whoever has the address can read the file until it expires: see [Media tokens](https://github.com/xynolog/sdk/blob/main/typescript/http-transport/docs/MEDIA-TOKENS.md).

Signing in is not an `auth` op: it happens at the issuer, through `XynologSession.signInDevice(...)` (then `XynologSession.fromKept(...)`) or `XynologBrowser.beginSignIn` / `completeSignIn`, which wire the tokens into `token$` AND own the refresh that keeps them alive past the issuer's access-token lifetime — minutes, and the issuer's number to choose.

## System

What a knowledge base says about itself. The `system` namespace lives on `IGatewayOperations`. A `XynologClient` constructed with a gateway (e.g. `fromHttp`, or `session.client`) has `client.system: SystemNamespace`; one constructed without a gateway has `client.system: undefined`. HTTP-context callers narrow with `!`:

```typescript
const status = await xynolog.system!.status();   // identity, branch, features
const health = await xynolog.system!.healthCheck();
```

There is no administration namespace. Accounts live at the knowledge base's identity provider and are administered there.

## Job

A job has whoever asked for it and, once it is taken, whoever holds it: a worker, or a person. `mark.delegate` and `yield.delegate` ask for one and follow it to its end. The calls here ask for one and follow nothing, take one, end it, and say how the queue stands. [Developer Guide § Ask for a job, or take one](./DEVELOPER-GUIDE.md#12-ask-for-a-job-or-take-one) puts them together.

| Call | What it does | Resolves with |
|---|---|---|
| `job.create(description, askedOf?)` | Asks for a job: of anybody, or of the one person or agent `askedOf` names | the job, which waits |
| `job.take(job)` | Takes a job that waits. It is yours until you end it | `{ accepted, job }`, and the gathered `context` for a job that yields a resource |
| `job.complete(job, result?)` | Ends a job you hold, done | `{ accepted, job }` |
| `job.release(job)` | Gives back a job you hold. It waits again, or is cancelled if a stop was asked for. No try is spent | `{ accepted, job }` |
| `job.cancel(jobId)` | Asks for a job to be stopped. One nobody holds is cancelled at once; whoever holds one is told, and ends it | `{ accepted, job }` |
| `job.status(jobId)` | Reads one job | the job |
| `job.list({ limit, after?, resourceId? })` | Reads the jobs the queue has, oldest first, a page at a time | `{ jobs, total, limit, next? }`; the page after it begins `after` its `next` |
| `job.workers()` | Says who takes jobs here: for each account, the workers it runs, what each `accepts`, and the engine it works with | what each account said last, and when |
| `job.claim(worker)` | Runs a [worker](#worker--actor-adapters) | its claims, each a job it holds |

Coming too late is an answer and not an error: `accepted` is false, and the `job` beside it says how the job stands and who has it.

```typescript
import { createJobsStateUnit } from '@xynolog/sdk';

// The job as the queue has it: its `status` says which state it is in, and
// its id, type, requester and creation time are in its `metadata`.
const job = await xynolog.job.status(jobId);
console.log(job.metadata.type, job.status);

// To follow it, watch the queue: every job it has, each as it changes. Give a
// resource's id after the client to watch that resource's jobs alone.
const queue = createJobsStateUnit(xynolog);
const watching = queue.state$.subscribe(({ jobs }) => {
  const followed = jobs.find(({ metadata }) => metadata.id === jobId);
  // Who has it, while somebody has.
  if (followed?.status === 'running') console.log(followed.holder, followed.progress);
  // A job is over when it is `complete`, `failed` or `cancelled`. `made` is what
  // was recorded for it: how many annotations, a resource, or an anchored text.
  if (followed?.status === 'complete') console.log(followed.made, followed.result);
});

// ... later
watching.unsubscribe();
queue.dispose();
```

## Conversation

A conversation is turns, each a message and the turn it comes after. Its calls are in four namespaces, since a message is a resource, a title is a mark, and reading is Browse's. `conversation` itself has what is recorded of a model's run, and is no ninth verb: like `job`, it is machinery. [Developer Guide § Hold a conversation](./DEVELOPER-GUIDE.md#hold-a-conversation) puts the calls together, and [the Yield flow](https://github.com/xynolog/protocol/blob/main/contract/flows/YIELD.md#conversations) has the rules.

| Call | What it does | Gives |
|---|---|---|
| `yield.message(conversationId, turnId, { name, file, format, priorTurnId?, runId?, instrument? })` | Uploads a message and adds it as a turn. The first turn begins the conversation. With a `runId` it is that run's answer, and ends it | an upload: awaited, `{ resourceId }` |
| `yield.turn(conversationId, turnId, resourceId, priorTurnId?, runId?, instrument?)` | Adds a turn whose message is a resource that is there already | nothing |
| `mark.nameConversation(conversationId, name, instrument?)` | Names it. Until then its title is the name of its first turn's message | nothing |
| `browse.conversations({ conversationIds?, offset?, limit? })` | The conversations, the one with the latest turn first, a page at a time: 50, or as many as `limit` says, 200 at most | a live query: `{ conversations, total, offset, limit }` |
| `browse.conversation(conversationId)` | Its turns and its runs, without the words of the messages | a live query |
| `browse.conversationRun(conversationId, runId)` | One run: what the model was given, each tool it called, and what came of each call | a live query |
| `yield.givenText({ madeAs, file })` | Keeps a text a model is given: its `'instructions'` or its `'tool-definitions'`. The same text is one resource, however often it is given | an upload: awaited, `{ resourceId }` |
| `conversation.startRun(conversationId, runId, answersTurnId, shownFromTurnId, givenResourceIds, callsShownFromTurnId?, instrument?)` | Says that a model is about to be asked: the turn it answers, the turn it is shown the conversation from, and the texts it is given. `callsShownFromTurnId` is the turn from which it is shown the tool calls of earlier answers too | nothing |
| `conversation.callTools(conversationId, runId, calls, said?, instrument?)` | Says which tools the model called at once, before any of them is run, and what it `said` beside them | nothing |
| `conversation.returnTool(conversationId, runId, callId, outcome, told, instrument?)` | Says what came of one call, `'returned'`, `'failed'` or `'declined'`, and what the model was `told` | nothing |
| `conversation.endRun(conversationId, runId, outcome, reason?, instrument?)` | Ends a run that gives no answer: it `'failed'`, or somebody `'stopped'` it | nothing |

- **You choose the ids,** with `conversationId`, `turnId`, `runId` and `callId`. What is sent again under its ids is recorded once, and something else under an id that is taken is refused. A conversation's id is in lower case, as `crypto.randomUUID()` gives one.
- **A call that gives nothing resolves once the knowledge base has recorded it,** and rejects where it was refused. Do not make a tool call whose recording was refused.
- **A tool call is refused where an argument has a name that a credential goes by,** such as `apiKey`. What is recorded stays in the event log, so put no secret under any other name.
- **`browse.conversationRun` is read again when its run starts and when it ends.** No client is told of the calls in between: whoever runs the model knows them.

## Bus Connection

For HTTP transports, the client lazily opens a single SSE connection to `/bus/subscribe`. Result channels, global domain events, and resource-scoped fan-out all flow through it. The namespace methods hide the wire.

To receive live updates for a specific resource, subscribe to its
`browse.*` live queries — **freshness follows observation**.
Subscribing acquires the resource's scope (resource-scoped events like
`mark:added` flow in and invalidate the cache, so the Observable
re-emits); the last unsubscribe releases it. There's no separate call to make.

```typescript
// Subscribing keeps the view live. The SDK acquires `resourceId`'s scope
// for as long as it's observed (ref-counted across all
// `browse.*(resourceId)` subscriptions) and releases it on teardown.
const sub = xynolog.browse.annotations(resourceId).subscribe((annotations) => {
  render(annotations);
});

// ... later, on unmount
sub.unsubscribe();
```

A one-shot read needs no subscription and acquires no scope —
`xynolog.browse.annotations(resourceId).fresh()` fetches a fresh value and returns.

Scopes compose: one connection holds every observed
resource's scope simultaneously — N mounted viewers on N resources are all
fully live, each ref-counted and released independently.

For HTTP, the underlying connection auto-reconnects (backing off between
attempts, with a `degraded` state signal after ~3 s of reconnecting). A
changed subscription is handed to a new stream make-before-break, with the
state `open` throughout and nothing missed. After a drop the client resumes
each scope from its persisted-event watermark, the server replays only what
was missed (or signals `bus:resume-gap`, and the scope's caches are asked for
again), outstanding requests' replies are re-requested from the server's
retention buffer (`pendingReplies`), and the caches fed by events with no
watermark — lists of resources, resources, entity types, tag schemas, the
engines — are asked for again. See
[TRANSPORT-HTTP.md](https://github.com/xynolog/protocol/blob/main/contract/TRANSPORT-HTTP.md) for the wire
contract.

### Worker / actor adapters

Worker-side adapters consume `BusPrimitive`, the transport-neutral bus interface that `@xynolog/core` exports, and what a `Bus` is built over. A worker's claiming is the SDK's own: `client.job.claim`, which runs over the client's transport. The primitive has seven members: `emit(channel, payload, envelope?)`; `stream(channel)` and `frames(channel)`, the payload and envelope views of a channel; `state$`; `trackReply(correlationId)`; `isSubscribed(channel)`; and `subscribeToResource(resourceId)`. `emit`, `stream` and `frames` are typed by the channel name, so the payload comes from `EventMap[channel]` rather than from a type argument a caller supplies. Every `ITransport` is one. The HTTP `ActorStateUnit` from `@xynolog/http-transport` has all of it but `subscribeToResource`, which its transport owns. A worker claims jobs like this:

```typescript
import { Worker } from '@xynolog/sdk';

const worker = new Worker([
  { jobType: 'yield', params: { yields: 'resource' } },
  { jobType: 'mark', params: { motivation: 'linking' } },
]);
client.job.claim(worker).subscribe((job) => {
  // `job` is held until it is ended: job.complete(...), job.fail(...) or job.release(...).
});
```

The client's transport must name `JOB_CLAIM_CHANNELS` in its stream: `job:announce`, which tells a worker that a job waits, reaches only a stream that names it. The [`xynolog-worker` skill](https://github.com/xynolog/sdk/blob/main/skills/xynolog-worker/SKILL.md) is the whole of it.

## Debugging the bus

When something on the bus is silently not happening — a job-claim worker that isn't claiming, an SSE connection that dropped, a `mark:create-request` emit that didn't reach the gateway — there are two complementary tools.

**Wire-level event logging.** Every event that crosses a transport boundary is logged as a single grep-friendly line: on stderr from a process, whatever its language, and by `console.debug` in a page:

```
[bus EMIT] mark:create-request scope=res-abc cid=a89a670a {resourceId: ..., request: ...}
[bus RECV] mark:added scope=res-abc {annotation: ..., ...}
```

A line shows the payload, and never a credential in it: the value of a member whose name is one a credential goes by (`token`, `password`, `apiKey` and the rest of a [short list](https://github.com/xynolog/protocol/blob/main/definitions/tables/bus/log_cases.ml)) is written as `[withheld]`.

Toggle:

```bash
XYNOLOG_BUS_LOG=1 <command>          # A process (a service, a worker, a script)
window.__XYNOLOG_BUS_LOG__ = true;   # A page (in its console)
```

Cost when disabled: a single truthy check, zero allocations. Five op codes — `EMIT`, `RECV`, `SSE`, `PUT`, `GET` — cover every transport-level write and read. Failure modes are diagnosable from a missing line: gateway `EMIT` missing → request never reached the server; gateway `SSE` missing → handler emitted no result; client `RECV` missing → server wrote but bytes never parsed client-side. What each part of a line is, is in Protocol's [EVENT-BUS.md § Wire format: the bus log](https://github.com/xynolog/protocol/blob/main/contract/EVENT-BUS.md#wire-format-the-bus-log).

When OpenTelemetry is initialized, every bus-log line gets a `trace=<8hex>` suffix that correlates the grep timeline with the trace UI.

**Runtime SSE health.** For a long-running worker or daemon, subscribe to the transport's connection-state observable to surface health in your status endpoint:

```typescript
import { HttpTransport } from '@xynolog/sdk';
import type { ConnectionState } from '@xynolog/core';

const httpTransport = session.client.transport as HttpTransport;

httpTransport.state$.subscribe((state: ConnectionState) => {
  // 'initial' | 'connecting' | 'open' | 'reconnecting' | 'degraded' | 'unauthenticated' | 'closed'
  logger.info('transport state', { state });
});
```

`degraded` is the threshold to escalate — it means the SSE has been reconnecting for >`DEGRADED_THRESHOLD_MS` and isn't a blip. `closed` is terminal (`stop()` / `dispose()` was called).

**Worker-specific gotcha.** Claiming begins when the claims `job.claim` returns are first read. If your worker is silently doing nothing, the most common cause is that nothing subscribes to them — `XYNOLOG_BUS_LOG=1` makes this immediately visible (no `EMIT job:claim` line). A worker that claims and is given nothing hears of the next job as `RECV job:announce`.

## Error Handling

Every error thrown through the SDK extends `XynologError`, the unified base from `@xynolog/core` (re-exported from `@xynolog/sdk`). It carries a discriminated `code` field plus `details`. Each error class tightens `code` to a specific literal union.

A transport's errors (HTTP's `APIError`) map their native failure codes to a transport-neutral vocabulary, `TransportErrorCode`, so a routing layer doesn't have to know which transport produced the error:

| `code` | Meaning | Typical HTTP status |
|---|---|---|
| `unauthorized` | auth required / token missing or expired | 401 |
| `forbidden` | auth ok but lacks permission | 403 |
| `not-found` | resource missing | 404 |
| `conflict` | concurrent modification, duplicate, etc. | 409 |
| `bad-request` | request malformed | 400 |
| `unavailable` | gateway unreachable, network error | 5xx |
| `error` | unclassified fallback | other |

Bus-layer and session-layer errors keep their own code namespaces:

| Class | Codes | Thrown by |
|---|---|---|
| `APIError` (extends `XynologError`) | `TransportErrorCode` (above) — plus `APIError.status` for the original HTTP status | HTTP transport (`@xynolog/http-transport`) |
| `BusRequestError` | `bus.timeout`, `bus.rejected`, `bus.closed`, `bus.not-found`, `bus.unsubscribed`, `bus.peer-unavailable`, `bus.not-registered`, `bus.none-pending` | bus-mediated commands inside namespaces. (`bus.timeout` should be rare: the emit is gated on an open connection, and a reply published during a disconnect replays from the server's retention buffer on reconnect — a timeout that does fire usually means the gateway is genuinely down or slow.) |
| `JobFailedError` | `job.failed` — the job a call was following failed and will not be tried again; `jobId` names it, and `failureClass`, where the failure has one, says whether the provider withheld its answer (`withheld`), the job broke (`deterministic`) or it ran out of attempts at something that may pass later (`transient`) | `mark.delegate`, `yield.delegate`, `yield.delegateAnchoredText` |
| `JobCancelledError` | `job.cancelled` — the job a call was following was stopped before it was done, as somebody asked; `jobId` names it | `mark.delegate`, `yield.delegate`, `yield.delegateAnchoredText` |
| `XynologSessionError` | `session.auth-failed`, `session.refresh-exhausted`, `session.credential-refused`, `session.construct-failed`, `session.keep-failed`, `session.save-refused` | the session layer — said on the session's `errors$` (and, for the sessions a `XynologBrowser` opens, its `error$`), not as a per-call rejection |

**What ends a session.** Two things, each with its own code.

The issuer refusing to renew it: `session.refresh-exhausted`, and `onAuthFailed` is told
`expired`. A refusal — `400 invalid_grant` for a revoked, expired or already-rotated refresh
token — is terminal on the first answer, because retrying cannot change it. A refresh that fails
because the network dropped, the gateway restarted, or the issuer answered `5xx` is retried under
a bounded budget. When the budget runs out the session is not over: it holds no token, keeps
what is stored, and says `session.refresh-exhausted` with nothing told to `onAuthFailed`. It
renews again at the next refusal, and on its own on the reconnect backoff (each wait a jittered
share of a step that doubles from `RECONNECT_MS` to `MAX_RECONNECT_MS`), until a renewal is made or
refused; one made while nobody has said who the token is asks the gateway once. The error names both the last cause and how many attempts it took, so
"tried once and refused" reads differently from "tried four times and never got an answer".

The gateway refusing a token the issuer has just issued: `session.credential-refused`. A token the
gateway refuses is renewed once, and the gateway is asked who the renewed one is; if it refuses
that too, the issuer and the gateway disagree about who may sign in, and renewing again cannot
change the answer. The rule is the same when a session starts on a stored credential and when the
gateway refuses a running session's request or stream:

- A starting session asks the gateway at most twice and the issuer at most once.
- A refusal of a running session costs at most one renewal and one ask.
- A session that has ended asks neither of them anything more: a request made after that is
  refused as it is.
- A renewal on the session's own schedule follows no refusal, and asks nobody.

The person is told the knowledge base did not accept their sign-in, not that their session
expired. A gateway that cannot be asked refuses nothing: the session keeps its token.

This matters for what your handler should do: neither code is a prompt to retry. By the time you
see one, retrying already happened. Signing in again is what is left.

Every error the SDK throws extends `XynologError`. Each that carries a code declares it, typed by its vocabulary: a `BusRequestError` a `BusRequestErrorCode`, a `TransportError` a `TransportErrorCode`, a `XynologSessionError` a `XynologSessionErrorCode`. Narrow by class and route on its `code`, or read any SDK error's code with `errorCodeOf(error)`; reach for `APIError` (imported from `@xynolog/http-transport`) only when a handler genuinely needs HTTP-specific fields like `status`.

```typescript
import { XynologError, BusRequestError, TransportError, errorCodeOf } from '@xynolog/sdk';

try {
  await xynolog.mark.annotation(input);
} catch (error) {
  if (error instanceof BusRequestError) {
    if (error.code === 'bus.timeout') {
      console.error(`Bus request timed out: ${error.message}`);
    } else {
      console.error(`Bus rejected (${error.code}): ${error.message}`);
    }
  } else if (error instanceof TransportError) {
    if (error.code === 'unauthorized') {
      // renew; a session whose issuer refuses to renew it ends, with why
    } else if (error.code === 'forbidden') {
      // surface permission-denied
    } else {
      console.error(`Transport error (${error.code}): ${error.message}`);
    }
  } else if (error instanceof XynologError) {
    // Any other SDK error: its code, when it carries one.
    console.error(`Xynolog error (${errorCodeOf(error) ?? 'no code'}): ${error.message}`);
  } else {
    throw error;
  }
}
```

`APIError` is transport-specific. Catch on `XynologError` and route on the neutral code; reach for `APIError` only in HTTP-aware code that needs `error.status`:

```typescript
import { APIError } from '@xynolog/http-transport';

if (error instanceof APIError) {
  console.error(`HTTP ${error.status} (${error.code}): ${error.message}`);
}
```

`XynologSessionError` is asynchronous — a session says it on its `errors$`, not as a thrown rejection on a namespace call, and a `XynologBrowser` passes those of the sessions it opens to its `error$`. The session's `errors$` is its one stream of what went wrong: its own errors and its transport's failures (every transport-mediated error, just before it's thrown), each said once, so a host layer (e.g. `XynologBrowser`'s session-ended / permission-denied modal routing) can subscribe once and surface them globally.

## Logging

`HttpTransport` accepts an optional `logger` (`winston`, `pino`, or any `Logger`-shaped object from `@xynolog/core`). The transport emits structured request/response logs through it:

```typescript
import { HttpTransport, HttpContentTransport } from '@xynolog/sdk';
import { XynologClient } from '@xynolog/sdk';
import { baseUrl, type AccessToken } from '@xynolog/sdk';
import { BRIDGED_CHANNELS } from '@xynolog/core';
import { BehaviorSubject } from 'rxjs';

const transport = new HttpTransport({
  baseUrl: baseUrl('http://localhost:4000'),
  channels: BRIDGED_CHANNELS,
  token$: new BehaviorSubject<AccessToken | null>(null),
  timing: transportTiming,
  logger,    // Logger instance: winston / pino / etc.
});
const client = new XynologClient(transport, new HttpContentTransport(transport), transport, {
  timing: clientTiming,
});
```

The factory shorthands (`fromHttp`, `XynologSession.fromKept`) take no `logger`; use manual construction when you need transport-level logging.

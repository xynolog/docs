---
name: xynolog-relate
description: Record relationships between canonical nodes — read a passage and the nodes it mentions, decide how they relate, and write each relationship as a Relationship resource the passage is bound to
disable-model-invocation: false
user-invocable: true
allowed-tools: Bash, Read, Write, Glob, Grep
---

You are helping a user record how the entities in a Xynolog knowledge base relate. After [`xynolog-wiki`](../xynolog-wiki/SKILL.md) has given each entity a resource of its own (a character, a party, a place, a case), the next step is the relationships between them: who is whose parent, which party is the counterparty under a contract, where a character was exiled to, which judge wrote which opinion.

This skill builds the edge layer of [the layered data model](../README.md#the-layers).

## What an edge is

A reference in Xynolog leads to one resource: an annotation on a passage, bound to the resource the passage mentions. A relationship has two ends, so it is recorded as a resource of its own:

- A **Relationship resource** for each related pair, with entity types `['Relationship', '<type>']`. Its text names the two nodes, and a reference on each name is bound to that node.
- A **reference on the passage** that establishes the relationship, bound to the Relationship resource and tagged with the relationship's type.

The graph then reads passage → relationship → the two nodes. `gather.referencedBy(node)` lists the relationships a node is in, a page at a time, `gather.referencedBy(relationship)` lists the passages that establish one the same way, and `browse.resources({ entityType: 'kinship' })` lists every relationship of a type.

## Who decides

The stack's worker detects mentions of entity types. It has no job that extracts relationships, and a `linking` job takes no `instructions`. Deciding that a passage relates two nodes is the judgment this skill supplies: yours, reading the passage as the assistant, or the user's. The script reads what you need to decide and records what you decided.

## Before you start: declare the relationship types

Each relationship type is an entity type: it is stamped on the Relationship resources and names the references that lead to them. Declare the ones the corpus uses. [`xynolog-ingest`](../xynolog-ingest/SKILL.md) is the usual place.

```typescript
await xynolog.frame.addEntityTypes([
  'Relationship',
  'kinship', 'patronage', 'antagonism', 'alliance',      // people
  'counterparty', 'employer-employee', 'lessor-lessee',  // legal and commercial
  'judge-of-court', 'attorney-for-client',               // judicial
  'born-in', 'exiled-to', 'imprisoned-at',               // a person and a place
]);
```

## Sign in

`XynologSession.signInDevice(...)` signs a person in at the knowledge base's issuer with the device authorization grant (RFC 8628): the issuer mints a code, `onCode` shows the person where to approve it, and no password passes through the script. The sign-in is kept in `kept`, a `MemorySignIn` here, so the script signs in again each time it starts; `XynologSession.fromKept(...)` then opens the session over it, which keeps the token fresh. An access token is short-lived (five minutes from the Keycloak a launcher stack runs), so a session, not a bare client, is what keeps a script working past that. `fromKept` gives the session with the client it was built with, which end together. Sign in once, use `opened.session.client` for every call, and `opened.dispose()` when done: that closes its client, then ends the session. Both take the timing they wait: the grant waits `transportTiming`, and the session's client and stream wait `clientTiming` and `transportTiming`. `DEFAULT_CLIENT_TIMING` and `DEFAULT_TRANSPORT_TIMING`, from `@xynolog/core`, are the bounds Protocol gives (`client/timing.json`); a script that means other bounds builds its own record.

```typescript
import { XynologSession, MemorySignIn, httpKb } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
const kb = httpKb({
  id: 'xynolog-relate', label: 'Xynolog',
  host: url.hostname, port: Number(url.port || 4000),
  protocol: url.protocol === 'https:' ? 'https' : 'http',
});
const kept = new MemorySignIn();
await XynologSession.signInDevice({
  kb,
  kept,
  transportTiming: DEFAULT_TRANSPORT_TIMING,
  onCode: ({ verificationUri, verificationUriComplete, userCode }) => {
    console.error(`Approve this script at ${verificationUriComplete ?? verificationUri}`);
    if (!verificationUriComplete) console.error(`Code: ${userCode}`);
  },
});
const opened = await XynologSession.fromKept({
  kb,
  kept,
  clientTiming: DEFAULT_CLIENT_TIMING,
  transportTiming: DEFAULT_TRANSPORT_TIMING,
});
const xynolog = opened.session.client;
```

## Step 1: read a passage and the nodes it mentions

A reference that has been bound has a `SpecificResource` body naming its node: `isResolvedReference` is that test, and `getBodySource` gives the node. Print the passage and its bound references, and read them.

```typescript
import { getBodySource, isResolvedReference } from '@xynolog/sdk';

const text = await xynolog.browse.resourceContent(rId);
const annotations = await xynolog.browse.annotations(rId).fresh();

console.log(text);
for (const ann of annotations) {
  if (isResolvedReference(ann)) console.log(`mentions ${getBodySource(ann.body)}`);
}
```

A passage with fewer than two bound references has no pair to relate. Run [`xynolog-wiki`](../xynolog-wiki/SKILL.md) on it first.

## Step 2: decide

For each relationship the passage states, write down the passage, the exact text that establishes it, the type, and the two nodes. Record only what the text says: two names in one paragraph are not a relationship.

```json
[
  {
    "passage": "res-prometheus-bound-1",
    "exact": "Prometheus, son of Iapetus",
    "type": "kinship",
    "a": "res-prometheus",
    "b": "res-iapetus"
  }
]
```

Order matters for a directed type: for `born-in`, `a` is the person and `b` the place.

## Step 3: find or create the Relationship resource

One resource for each pair and type, however many passages establish it. Its name is how the script finds it again.

```typescript
import type { ResourceDescriptor, ResourceId } from '@xynolog/sdk';
import { byteSourceOf } from '@xynolog/sdk';

async function relationshipResource(
  type: string, a: ResourceDescriptor, b: ResourceDescriptor,
): Promise<ResourceId> {
  const name = `${type}: ${a.name} and ${b.name}`;

  const listed = await xynolog.match.resources(name, { entityType: type, limit: 100 }).fresh();
  const existing = listed.resources.find((r) => r.name === name);
  if (existing) return existing['@id'];

  // The file's name is the name's letters (\p{L}) with their marks (\p{M}), and digits (\p{N}).
  const words = Array.from(name.toLowerCase().matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu), ([word]) => word);
  const text = `# ${name}\n\n- From: ${a.name}\n- To: ${b.name}\n`;
  const { resourceId: relationshipId } = await xynolog.yield.resource({
    name,
    file: byteSourceOf(Buffer.from(text, 'utf-8')),
    format: 'text/markdown',
    entityTypes: ['Relationship', type],
    storageUri: `file://generated/relationships/${words.join('-')}.md`,
  });

  // The relationship refers to each of its two nodes.
  const refer = (node: ResourceDescriptor, prefix: string) => xynolog.mark.annotation({
    motivation: 'linking',
    target: { source: relationshipId, selector: { type: 'TextQuoteSelector', exact: node.name, prefix } },
    body: [{ type: 'SpecificResource', source: node['@id'], purpose: 'linking' }],
  });
  await refer(a, 'From: ');
  await refer(b, 'To: ');
  return relationshipId;
}
```

The file is named by the letters and digits in the relationship's name, in any language. Names that differ only in other characters or in case, such as `uses: C and Lua` and `uses: C++ and Lua`, lead to the same file, so write a `storageUri` of its own for one of them.

An upload never replaces another resource's file. When the place is taken, `yield.resource` throws an error whose `code` is `conflict`, nothing is recorded for that statement, and the script stops there. Either two names lead to the same file, or the relationship was made a moment ago and the search doesn't find it yet. Before you run the script again, remove the statements it has already printed from the JSON file: it would mark their passages a second time.

## Step 4: bind the passage to it

The reference covers the text that establishes the relationship. Its `tagging` body names the relationship's type, as a detected reference's names its entity type.

```typescript
import type { ResourceId } from '@xynolog/sdk';

async function recordEdge(passage: ResourceId, exact: string, type: string, relationship: ResourceId) {
  await xynolog.mark.annotation({
    motivation: 'linking',
    target: { source: passage, selector: { type: 'TextQuoteSelector', exact } },
    body: [
      { type: 'TextualBody', value: type, purpose: 'tagging' },
      { type: 'SpecificResource', source: relationship, purpose: 'linking' },
    ],
  });
}
```

## Complete script

It reads the decisions from a JSON file shaped like step 2's and records each one.

```typescript
import { readFileSync } from 'node:fs';

import {
  XynologSession, MemorySignIn, byteSourceOf, httpKb, resourceId,
  type ResourceDescriptor, type ResourceId, type XynologClient,
} from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

interface Statement {
  passage: string;
  exact: string;
  type: string;
  a: string;
  b: string;
}

async function relationshipResource(
  xynolog: XynologClient, type: string, a: ResourceDescriptor, b: ResourceDescriptor,
): Promise<ResourceId> {
  const name = `${type}: ${a.name} and ${b.name}`;

  const listed = await xynolog.match.resources(name, { entityType: type, limit: 100 }).fresh();
  const existing = listed.resources.find((r) => r.name === name);
  if (existing) return existing['@id'];

  // The file's name is the name's letters (\p{L}) with their marks (\p{M}), and digits (\p{N}).
  const words = Array.from(name.toLowerCase().matchAll(/[\p{L}\p{N}][\p{L}\p{M}\p{N}]*/gu), ([word]) => word);
  const text = `# ${name}\n\n- From: ${a.name}\n- To: ${b.name}\n`;
  const { resourceId: relationshipId } = await xynolog.yield.resource({
    name,
    file: byteSourceOf(Buffer.from(text, 'utf-8')),
    format: 'text/markdown',
    entityTypes: ['Relationship', type],
    storageUri: `file://generated/relationships/${words.join('-')}.md`,
  });

  const refer = (node: ResourceDescriptor, prefix: string) => xynolog.mark.annotation({
    motivation: 'linking',
    target: { source: relationshipId, selector: { type: 'TextQuoteSelector', exact: node.name, prefix } },
    body: [{ type: 'SpecificResource', source: node['@id'], purpose: 'linking' }],
  });
  await refer(a, 'From: ');
  await refer(b, 'To: ');
  return relationshipId;
}

async function relate(statementsPath: string): Promise<void> {
  const statements: Statement[] = JSON.parse(readFileSync(statementsPath, 'utf-8'));

  const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
  const kb = httpKb({
    id: 'xynolog-relate', label: 'Xynolog',
    host: url.hostname, port: Number(url.port || 4000),
    protocol: url.protocol === 'https:' ? 'https' : 'http',
  });
  const kept = new MemorySignIn();
  await XynologSession.signInDevice({
    kb,
    kept,
    transportTiming: DEFAULT_TRANSPORT_TIMING,
    onCode: ({ verificationUri, verificationUriComplete, userCode }) => {
      console.error(`Approve this script at ${verificationUriComplete ?? verificationUri}`);
      if (!verificationUriComplete) console.error(`Code: ${userCode}`);
    },
  });
  const opened = await XynologSession.fromKept({
    kb,
    kept,
    clientTiming: DEFAULT_CLIENT_TIMING,
    transportTiming: DEFAULT_TRANSPORT_TIMING,
  });
  const xynolog = opened.session.client;

  try {
    for (const s of statements) {
      const a = await xynolog.browse.resource(resourceId(s.a)).fresh();
      const b = await xynolog.browse.resource(resourceId(s.b)).fresh();
      const relationship = await relationshipResource(xynolog, s.type, a, b);

      await xynolog.mark.annotation({
        motivation: 'linking',
        target: { source: resourceId(s.passage), selector: { type: 'TextQuoteSelector', exact: s.exact } },
        body: [
          { type: 'TextualBody', value: s.type, purpose: 'tagging' },
          { type: 'SpecificResource', source: relationship, purpose: 'linking' },
        ],
      });
      console.log(`${s.type}: ${a.name} and ${b.name}, established in ${s.passage}`);
    }
  } finally {
    opened.dispose();
  }
}

const file = process.argv[2];
if (!file) {
  console.error('Usage: tsx relate.ts <statements.json>');
  process.exit(1);
}
relate(file).catch((e) => {
  console.error(e);
  process.exit(1);
});
```

## Guidance for the AI assistant

- **Run after the nodes exist.** A relationship joins two resources. Run [`xynolog-wiki`](../xynolog-wiki/SKILL.md) first, so the passage's mentions are bound to them.
- **You are the extractor.** Read the passage and the nodes it mentions, and write the statements. No job does it for you: a `linking` job takes no `instructions`, and one given them is refused.
- **The vocabulary belongs to the corpus.** Kinship, patronage and antagonism suit literature and myth. Counterparty, lessor-lessee and employer-employee suit contracts. Judge-of-court and attorney-for-client suit case law. Declare the types with `frame.addEntityTypes`.
- **Relationships are sparse.** A hundred passages might state twenty to fifty. If you are writing one for every pair of names in a paragraph, you are recording co-occurrence. Record what the text states.
- **One Relationship resource for each pair and type.** Every passage that establishes it is bound to the same one, so the resource collects its own evidence.
- **Edges feed aggregates.** [`xynolog-aggregate`](../xynolog-aggregate/SKILL.md) composes a family tree, a precedent graph or a party chart by walking them.
- **Check results** with `await xynolog.gather.referencedBy(relationshipId).fresh()` for the passages that establish a relationship (its `referencedBy` is a page of them, and its `total` how many there are), and `await xynolog.browse.resources({ entityType: 'kinship' }).fresh()` for every relationship of a type.
- **Errors.** Every SDK throw extends `XynologError`: catch it and route on its `code`. See [Error Handling](../../Usage.md#error-handling).

---
name: xynolog-tag
description: Apply structural-analysis tag schemas to a Xynolog resource — classify passages by their structural role using IRAC, IMRAD, Toulmin, or any KB-registered schema via mark.delegate with motivation tagging
disable-model-invocation: false
user-invocable: true
allowed-tools: Bash, Read, Write, Glob, Grep
---

You are helping a user add tagging annotations to a Xynolog resource. The `tagging` motivation classifies a passage by the role it plays in a document's structure, against a registered schema: IRAC (Issue, Rule, Application, Conclusion), IMRAD (Introduction, Methods, Results, Discussion), Toulmin (Claim, Evidence, Warrant, Counterargument, Rebuttal), or one the knowledge base defines.

This skill works in the annotation layer of [the layered data model](../README.md#the-layers). A tag is a span anyone can query, and its body names the schema and the category. An aggregating skill such as [`xynolog-aggregate`](../xynolog-aggregate/SKILL.md) walks tags to build a structural overview: every Rule paragraph in a corpus, every Methods section in a literature review.

## Tagging, or classifying with entity types

Two things look alike and are not the same.

- **Tagging against a schema (this skill).** The vocabulary is a registered schema whose categories come from a method of analysis and carry a description and examples. Use motivation `tagging` with `schemaId` and `categories`. The knowledge base registers the schema with `frame.addTagSchema`.
- **Classifying with entity types.** The vocabulary is a flat list the corpus declares for itself: theme labels, or role names such as `Plaintiff`, `Defendant` and `Counsel`. Use motivation `linking` with `entityTypes`, declared with `frame.addEntityTypes`. The annotation is a reference, and its body names the entity type. See [Classifying with entity types](#classifying-with-entity-types) below, and [`xynolog-wiki`](../xynolog-wiki/SKILL.md) for what references are for.

The test: does the vocabulary come from a published framework whose categories mean something on their own? IRAC does. Theme labels are discovered in one corpus. Role names are kinds of entity.

## Sign in

`XynologSession.signInDevice(...)` signs a person in at the knowledge base's issuer with the device authorization grant (RFC 8628): the issuer mints a code, `onCode` shows the person where to approve it, and no password passes through the script. The sign-in is kept in `kept`, a `MemorySignIn` here, so the script signs in again each time it starts; `XynologSession.fromKept(...)` then opens the session over it, which keeps the token fresh. An access token is short-lived (five minutes from the Keycloak a launcher stack runs), so a session, not a bare client, is what keeps a script working past that. `fromKept` gives the session with the client it was built with, which end together. Sign in once, use `opened.session.client` for every call, and `opened.dispose()` when done: that closes its client, then ends the session. Both take the timing they wait: the grant waits `transportTiming`, and the session's client and stream wait `clientTiming` and `transportTiming`. `DEFAULT_CLIENT_TIMING` and `DEFAULT_TRANSPORT_TIMING`, from `@xynolog/core`, are the bounds Protocol gives (`client/timing.json`); a script that means other bounds builds its own record.

```typescript
import { XynologSession, MemorySignIn, httpKb } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
const kb = httpKb({
  id: 'xynolog-tag', label: 'Xynolog',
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

## Tag against a schema

A tag schema belongs to the knowledge base that uses it. Write it as a `TagSchema` in the knowledge base's own source, register it, then run the job. A `tagging` job names its schema by id, and the stack refuses one whose schema is not registered (`Tag schema not registered: <id>`), so register first. Registering identical content again changes nothing, which makes it safe for every script to register the schemas it uses.

```typescript
import { resourceId, type TagSchema } from '@xynolog/sdk';

const LEGAL_IRAC_SCHEMA: TagSchema = {
  id: 'legal-irac',
  name: 'Legal Analysis (IRAC)',
  description: 'Issue / Rule / Application / Conclusion framework for legal reasoning',
  domain: 'legal',
  tags: [
    { name: 'Issue',       description: 'The legal question to be resolved',   examples: ['What must the court decide?'] },
    { name: 'Rule',        description: 'The relevant law or legal principle', examples: ['What law applies?'] },
    { name: 'Application', description: 'How the rule applies to the facts',   examples: ['How does the law apply here?'] },
    { name: 'Conclusion',  description: 'The resolution',                      examples: ['What is the holding?'] },
  ],
};

await xynolog.frame.addTagSchema(LEGAL_IRAC_SCHEMA);

const rId = resourceId('opinion-citizens-united');

const done = await xynolog.mark.delegate(rId, {
  motivation: 'tagging',
  schemaId: LEGAL_IRAC_SCHEMA.id,
  categories: LEGAL_IRAC_SCHEMA.tags.map((t) => t.name),
});

const { made, result } = done;
if (made && 'annotations' in made) console.log(`Created ${made.annotations} tags`);
if (result && 'found' in result) console.log(result.byCategory);

opened.dispose();
```

Awaiting `mark.delegate` resolves to the job once it is complete. `made` is what the knowledge base has recorded for it: how many `annotations`. `result` is what whoever did the job says of it, one of two. Work that was done gives `found`, how many passages were proposed, and `errors`, present only when there were some, how many of those could not be anchored in the text. A tagging job adds `byCategory`, the tags written for each category. A resource whose text could not be read gives a decline, `{ declined: true, reason }`. A person who does a job may give no result.

The worker reads the document once for each category, with that category's `description` and `examples` in its prompt, so the schema is the instruction. A category the schema does not have fails the job.

Each tag's body has two items:

- A `TextualBody` with `purpose: 'tagging'` whose value is the category.
- A `TextualBody` with `purpose: 'classifying'` whose value is the schema's id.

## Classifying with entity types

For a flat list that is not a schema, declare it as entity types and detect references to them. Declare first: a job that names an undeclared type is refused. Detection runs once for each type.

```typescript
import { entityType } from '@xynolog/sdk';

const ROLES = ['Plaintiff', 'Defendant', 'Counsel'];
await xynolog.frame.addEntityTypes(ROLES);

const done = await xynolog.mark.delegate(rId, {
  motivation: 'linking',
  entityTypes: ROLES.map(entityType),
});

const { made } = done;
if (made && 'annotations' in made) console.log(`Created ${made.annotations} references`);
```

Each annotation has motivation `linking` and a body with one `TextualBody` whose `purpose` is `tagging` and whose value is the entity type. It gains a `SpecificResource` body when someone binds it to a resource.

## Manual

To write one tag by hand, give `mark.annotation` the same two-item body the worker writes:

```typescript
await xynolog.mark.annotation({
  target: {
    source: rId,
    selector: {
      type: 'TextQuoteSelector',
      exact: 'the paragraph that articulates the rule',
      prefix: 'preceding context ',
      suffix: ' subsequent context',
    },
  },
  motivation: 'tagging',
  body: [
    { type: 'TextualBody', purpose: 'tagging', value: 'Rule' },
    { type: 'TextualBody', purpose: 'classifying', value: 'legal-irac' },
  ],
});
```

And one entity-type classification:

```typescript
await xynolog.mark.annotation({
  target: {
    source: rId,
    selector: { type: 'TextQuoteSelector', exact: 'Acme Holdings LLC' },
  },
  motivation: 'linking',
  body: [{ type: 'TextualBody', purpose: 'tagging', value: 'Defendant' }],
});
```

## Complete script

```typescript
import {
  XynologSession, MemorySignIn, httpKb, resourceId, type TagSchema,
} from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const LEGAL_IRAC_SCHEMA: TagSchema = {
  id: 'legal-irac',
  name: 'Legal Analysis (IRAC)',
  description: 'Issue / Rule / Application / Conclusion framework for legal reasoning',
  domain: 'legal',
  tags: [
    { name: 'Issue',       description: 'The legal question to be resolved',   examples: ['What must the court decide?'] },
    { name: 'Rule',        description: 'The relevant law or legal principle', examples: ['What law applies?'] },
    { name: 'Application', description: 'How the rule applies to the facts',   examples: ['How does the law apply here?'] },
    { name: 'Conclusion',  description: 'The resolution',                      examples: ['What is the holding?'] },
  ],
};

async function tagIRAC(resourceIdStr: string): Promise<void> {
  const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
  const kb = httpKb({
    id: 'xynolog-tag', label: 'Xynolog',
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
    await xynolog.frame.addTagSchema(LEGAL_IRAC_SCHEMA);

    const done = await xynolog.mark.delegate(resourceId(resourceIdStr), {
      motivation: 'tagging',
      schemaId: LEGAL_IRAC_SCHEMA.id,
      categories: LEGAL_IRAC_SCHEMA.tags.map((t) => t.name),
    });

    const { made, result } = done;
    if (result && 'declined' in result) {
      console.log(`The resource's text could not be read: ${result.reason}`);
    } else if (made && 'annotations' in made) {
      console.log(`Created ${made.annotations} tags`);
      if (result && 'found' in result) console.log(result.byCategory);
    }
  } finally {
    opened.dispose();
  }
}

const target = process.argv[2];
if (!target) {
  console.error('Usage: tsx tag-irac.ts <resourceId>');
  process.exit(1);
}
tagIRAC(target).catch((e) => {
  console.error(e);
  process.exit(1);
});
```

## Guidance for the AI assistant

- **Decide which shape applies first.** A schema with categories from a method of analysis is `tagging` with `schemaId` and `categories`. A flat list the corpus defines is `linking` with `entityTypes`.
- **A schema lives with the knowledge base that uses it.** Write the `TagSchema` in the knowledge base's own source. The SDK ships no schemas.
- **Register before you tag.** `await xynolog.frame.addTagSchema(schema)` before any `mark.delegate` with motivation `tagging`. `await xynolog.browse.tagSchemas().fresh()` lists what a knowledge base has registered.
- **Themes the model discovers are entity types, not tags.** A `tagging` job needs its categories before it runs. When the values are only known afterwards, declare them with `frame.addEntityTypes` and classify with `linking`.
- **Neither job takes `instructions`.** A `tagging` job is instructed by the schema's descriptions and examples, and a `linking` job by the entity types it is given. A job given a param its motivation does not take is refused. To steer a tagging pass, edit the schema.
- **Tags feed aggregates.** [`xynolog-aggregate`](../xynolog-aggregate/SKILL.md) rolls tags up into a deliverable: a report of how later cases treated a precedent, a document's IRAC outline, a resource for each theme.
- **What `mark.delegate` can read.** A resource with text: Markdown, plain text, HTML, JSON, or a PDF. A resource with no text at all, such as an image, fails the job. A document whose text could not be read completes with a `declined` result and a reason code.
- **Check results** with `await xynolog.browse.annotations(rId).fresh()`. The readers in `@xynolog/sdk` tell the two apart and read each: a tag is `isTag`, with `getTagCategory` for its category and `getTagSchemaId` for its schema; an entity-type classification is `isReference`, with `getEntityTypes` for its types.
- **From the command line.** `xynolog mark --delegate <resourceId> --motivation tagging --schema <id> --category <name>` runs the same job from the [launcher](https://github.com/xynolog/cli/blob/main/README.md#delegating-to-the-stack), and `xynolog browse --tag-schemas` lists the schemas.
- **Errors.** Every SDK throw extends `XynologError`: catch it and route on its `code`. `BusRequestError` (a bus request, with a code such as `bus.timeout`) and `JobFailedError` narrow it. See [Error Handling](../../Usage.md#error-handling).

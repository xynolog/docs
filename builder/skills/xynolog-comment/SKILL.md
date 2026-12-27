---
name: xynolog-comment
description: Add commenting annotations to a Xynolog resource — suggest edits, ask questions of the author, or point things out to readers, by delegating the pass to the knowledge base's worker or by hand
disable-model-invocation: false
user-invocable: true
allowed-tools: Bash, Read, Write, Glob, Grep
---

You are helping a user add commenting annotations to a Xynolog resource. A comment is attached to a passage and says something about it: an editorial suggestion, a question for the author, a clarification for readers, or an observation that is neither an assessment nor a highlight.

This skill works in the annotation layer of [the layered data model](../README.md#the-layers). A `commenting` annotation is a span anyone can query, and its body is the comment's text.

## Two modes

**Delegate.** `mark.delegate` with motivation `commenting` has the worker read the whole resource and comment on it. Use it for a systematic editorial review.

**Manual.** `mark.annotation` writes one comment on a passage you name. Use it when the user knows what to say and where.

## Sign in

`XynologSession.signInDevice(...)` signs a person in at the knowledge base's issuer with the device authorization grant (RFC 8628): the issuer mints a code, `onCode` shows the person where to approve it, and no password passes through the script. The sign-in is kept in `kept`, a `MemorySignIn` here, so the script signs in again each time it starts; `XynologSession.fromKept(...)` then opens the session over it, which keeps the token fresh. An access token is short-lived (five minutes from the Keycloak a launcher stack runs), so a session, not a bare client, is what keeps a script working past that. `fromKept` gives the session with the client it was built with, which end together. Sign in once, use `opened.session.client` for every call, and `opened.dispose()` when done: that closes its client, then ends the session. Both take the timing they wait: the grant waits `transportTiming`, and the session's client and stream wait `clientTiming` and `transportTiming`. `DEFAULT_CLIENT_TIMING` and `DEFAULT_TRANSPORT_TIMING`, from `@xynolog/core`, are the bounds Protocol gives (`client/timing.json`); a script that means other bounds builds its own record.

A script that already holds an access token can use `XynologClient.fromHttp({ baseUrl, token })` and skip the sign-in, but then nothing renews the token.

```typescript
import { XynologSession, MemorySignIn, httpKb } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
const kb = httpKb({
  id: 'xynolog-comment', label: 'Xynolog',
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

## Delegate

`xynolog.mark.delegate(rId, params)` asks for a job, which the stack's worker takes, and follows it to its end. The params state the job's `motivation` and what that motivation takes: a commenting job takes `instructions`, `density`, `tone`, `language` and `sourceLanguage`. It returns a `DelegationObservable`. Read, it gives the job itself, each time it changes, and the job's `status` says how it stands:

- `pending`: nobody has it. One that was tried before says in `lastAttempt` how that ended.
- `running`: somebody has it, whom `holder` names. `progress` is how far they are, with a `percentage`, once they have said.
- `complete`, `failed` or `cancelled`: it has ended.

Awaiting the call resolves to the job once it is complete. `made` is what the knowledge base has recorded for it: how many `annotations`. `result` is what whoever did the job says of it, one of two. Work that was done gives `found`, how many passages were proposed, and `errors`, present only when there were some, how many of those could not be anchored in the text. A resource whose text could not be read gives a decline, `{ declined: true, reason }`. A person who does a job may give no result.

```typescript
import { resourceId } from '@xynolog/sdk';

const rId = resourceId('doc-123');

const done = await xynolog.mark.delegate(rId, {
  motivation: 'commenting',
  tone: 'conversational',
  instructions: 'Suggest edits to improve clarity and ask questions where the reasoning is unclear',
  density: 5,
});

const { made, result } = done;
if (result && 'declined' in result) {
  console.log(`The resource's text could not be read: ${result.reason}`);
} else if (made && 'annotations' in made) {
  console.log(`Created ${made.annotations} comments`);
}

opened.dispose();
```

To watch progress as well, call `.run(onChange)`. It subscribes once and resolves to the same complete job:

```typescript
const done = await xynolog.mark.delegate(rId, { motivation: 'commenting', density: 5 }).run((job) => {
  if (job.status === 'running' && 'percentage' in job.progress) console.log(`${job.progress.percentage}%`);
});
```

Consume one call one way. The delegation is cold, so awaiting a call and also subscribing to it asks for the job twice.

The call follows its job for as long as the job takes. The queue announces each change of it, and after a dropped connection the SDK asks how the job stands, so the end is not missed. A job that fails for good rejects with `JobFailedError`, and a cancelled one with `JobCancelledError`.

## Manual

The comment's text is a body whose purpose is `commenting`.

```typescript
await xynolog.mark.annotation({
  target: {
    source: rId,
    selector: {
      type: 'TextQuoteSelector',
      exact: 'the passage being commented on',
      prefix: 'words before ',
      suffix: ' words after',
    },
  },
  motivation: 'commenting',
  body: [{
    type: 'TextualBody',
    value: 'Consider reordering this paragraph: the conclusion appears before the supporting evidence.',
    purpose: 'commenting',
  }],
});
```

## Complete script

```typescript
import { XynologSession, MemorySignIn, httpKb, resourceId } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const TONES = ['scholarly', 'explanatory', 'conversational', 'technical'] as const;

/** The tone to write in. A commenting job takes one of its four and refuses any other. */
function commentTone(): (typeof TONES)[number] {
  const wanted = process.env.COMMENT_TONE ?? 'conversational';
  const tone = TONES.find((t) => t === wanted);
  if (!tone) throw new Error(`COMMENT_TONE must be one of: ${TONES.join(', ')}`);
  return tone;
}

async function comment(resourceIdStr: string): Promise<void> {
  const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
  const kb = httpKb({
    id: 'xynolog-comment', label: 'Xynolog',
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
    const done = await xynolog.mark.delegate(resourceId(resourceIdStr), {
      motivation: 'commenting',
      tone: commentTone(),
      instructions: process.env.COMMENT_INSTRUCTIONS ?? 'Suggest edits to improve clarity and ask questions where the reasoning is unclear',
      density: Number(process.env.COMMENT_DENSITY ?? 5),
    });

    const { made, result } = done;
    if (result && 'declined' in result) {
      console.log(`The resource's text could not be read: ${result.reason}`);
    } else if (made && 'annotations' in made) {
      console.log(`Created ${made.annotations} comments`);
    }
  } finally {
    opened.dispose();
  }
}

const target = process.argv[2];
if (!target) {
  console.error('Usage: tsx comment.ts <resourceId>');
  process.exit(1);
}
comment(target).catch((e) => {
  console.error(e);
  process.exit(1);
});
```

## Guidance for the AI assistant

- **Ask who the comments are for.** A comment can address the author ("you should clarify…"), readers ("note that…") or collaborators ("this contradicts section 3"). `instructions` sets the audience and the purpose.
- **Choose a tone.** The four written for comments:
  - `scholarly`: peer review, academic manuscripts, formal reports
  - `explanatory`: onboarding material, tutorials, writing for end users
  - `conversational`: collaborative drafts and editorial passes
  - `technical`: API documentation, specifications, engineering documents
- **Density** is the number of comments to aim for in each 2,000 words. Start at 4 to 6 for a moderate editorial pass. 8 to 12 suits line editing of a short document.
- **Comment, assessment or tag.** A comment helps the author revise or a reader understand. An assessment flags a problem. A tag classifies against a controlled vocabulary.
- **What `mark.delegate` can read.** A resource with text: Markdown, plain text, HTML, JSON, or a PDF. A resource with no text at all, such as an image, fails the job. A document whose text could not be read (an encrypted or damaged PDF, or one that yields no text) completes with a `declined` result and a reason code.
- **Check results** with `await xynolog.browse.annotations(rId).fresh()`, filtered with `isComment` from `@xynolog/sdk`; `getCommentText` gives each one's text.
- **Manual mode is for targeted feedback.** When the user knows what to say about one passage, writing it by hand is faster and more exact than a job.
- **From the command line.** `xynolog mark --delegate <resourceId> --motivation commenting` runs the same job from the [launcher](https://github.com/xynolog/cli/blob/main/README.md#delegating-to-the-stack), with `--instructions`, `--density` and `--tone`. Use it for a one-off; write a script when the work repeats.
- **Errors.** Every SDK throw extends `XynologError`: catch it and route on its `code`. `BusRequestError` (a bus request, with a code such as `bus.timeout`) and `JobFailedError` narrow it. See [Error Handling](../../Usage.md#error-handling).

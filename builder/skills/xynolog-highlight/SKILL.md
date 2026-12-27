---
name: xynolog-highlight
description: Add highlighting annotations to a Xynolog resource — mark key passages, important claims, or noteworthy content, by delegating the pass to the knowledge base's worker or by hand
disable-model-invocation: false
user-invocable: true
allowed-tools: Bash, Read, Write, Glob, Grep
---

You are helping a user add highlighting annotations to a Xynolog resource. Highlights mark passages worth a reader's attention: key claims, important evidence, surprising findings, or anything the user wants to surface.

This skill works in the annotation layer of [the layered data model](../README.md#the-layers). A `highlighting` annotation is a span anyone can query, so a later skill or an application can surface what was marked.

## Two modes

**Delegate.** `mark.delegate` with motivation `highlighting` has the worker read the whole resource and highlight it. Use it for bulk highlighting.

**Manual.** `mark.annotation` writes one highlight on a passage you name. Use it for a correction or an addition.

## Sign in

`XynologSession.signInDevice(...)` signs a person in at the knowledge base's issuer with the device authorization grant (RFC 8628): the issuer mints a code, `onCode` shows the person where to approve it, and no password passes through the script. The sign-in is kept in `kept`, a `MemorySignIn` here, so the script signs in again each time it starts; `XynologSession.fromKept(...)` then opens the session over it, which keeps the token fresh. An access token is short-lived (five minutes from the Keycloak a launcher stack runs), so a session, not a bare client, is what keeps a script working past that. `fromKept` gives the session with the client it was built with, which end together. Sign in once, use `opened.session.client` for every call, and `opened.dispose()` when done: that closes its client, then ends the session. Both take the timing they wait: the grant waits `transportTiming`, and the session's client and stream wait `clientTiming` and `transportTiming`. `DEFAULT_CLIENT_TIMING` and `DEFAULT_TRANSPORT_TIMING`, from `@xynolog/core`, are the bounds Protocol gives (`client/timing.json`); a script that means other bounds builds its own record.

A script that already holds an access token can use `XynologClient.fromHttp({ baseUrl, token })` and skip the sign-in, but then nothing renews the token.

```typescript
import { XynologSession, MemorySignIn, httpKb } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
const kb = httpKb({
  id: 'xynolog-highlight', label: 'Xynolog',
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

`xynolog.mark.delegate(rId, params)` asks for a job, which the stack's worker takes, and follows it to its end. The params state the job's `motivation` and what that motivation takes: a highlighting job takes `instructions`, `density` and `sourceLanguage`. It returns a `DelegationObservable`. Read, it gives the job itself, each time it changes, and the job's `status` says how it stands:

- `pending`: nobody has it. One that was tried before says in `lastAttempt` how that ended.
- `running`: somebody has it, whom `holder` names. `progress` is how far they are, with a `percentage`, once they have said.
- `complete`, `failed` or `cancelled`: it has ended.

Awaiting the call resolves to the job once it is complete. `made` is what the knowledge base has recorded for it: how many `annotations`. `result` is what whoever did the job says of it, one of two. Work that was done gives `found`, how many passages were proposed, and `errors`, present only when there were some, how many of those could not be anchored in the text. A resource whose text could not be read gives a decline, `{ declined: true, reason }`. A person who does a job may give no result.

```typescript
import { resourceId } from '@xynolog/sdk';

const rId = resourceId('doc-123');

const done = await xynolog.mark.delegate(rId, {
  motivation: 'highlighting',
  instructions: 'Focus on key claims and supporting evidence',
  density: 5,
});

const { made, result } = done;
if (result && 'declined' in result) {
  console.log(`The resource's text could not be read: ${result.reason}`);
} else if (made && 'annotations' in made) {
  console.log(`Created ${made.annotations} highlights`);
}

opened.dispose();
```

To watch progress as well, call `.run(onChange)`. It subscribes once and resolves to the same complete job:

```typescript
const done = await xynolog.mark.delegate(rId, { motivation: 'highlighting', density: 5 }).run((job) => {
  if (job.status === 'running' && 'percentage' in job.progress) console.log(`${job.progress.percentage}%`);
});
```

Consume one call one way. The delegation is cold, so awaiting a call and also subscribing to it asks for the job twice.

The call follows its job for as long as the job takes. The queue announces each change of it, and after a dropped connection the SDK asks how the job stands, so the end is not missed. A job that fails for good rejects with `JobFailedError`, and a cancelled one with `JobCancelledError`.

## Manual

A highlight has no body: the motivation on a target is the whole annotation.

```typescript
await xynolog.mark.annotation({
  target: {
    source: rId,
    selector: {
      type: 'TextQuoteSelector',
      exact: 'the exact text to highlight',
      prefix: 'words before ',
      suffix: ' words after',
    },
  },
  motivation: 'highlighting',
});
```

## Complete script

```typescript
import { XynologSession, MemorySignIn, httpKb, resourceId } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

async function highlight(resourceIdStr: string): Promise<void> {
  const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
  const kb = httpKb({
    id: 'xynolog-highlight', label: 'Xynolog',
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
      motivation: 'highlighting',
      instructions: process.env.HIGHLIGHT_INSTRUCTIONS ?? 'Focus on key claims and supporting evidence',
      density: Number(process.env.HIGHLIGHT_DENSITY ?? 5),
    });

    const { made, result } = done;
    if (result && 'declined' in result) {
      console.log(`The resource's text could not be read: ${result.reason}`);
    } else if (made && 'annotations' in made) {
      console.log(`Created ${made.annotations} highlights`);
    }
  } finally {
    opened.dispose();
  }
}

const target = process.argv[2];
if (!target) {
  console.error('Usage: tsx highlight.ts <resourceId>');
  process.exit(1);
}
highlight(target).catch((e) => {
  console.error(e);
  process.exit(1);
});
```

## Guidance for the AI assistant

- **Ask what to highlight** if the user has not said: key claims, risks, supporting evidence, quotes. `instructions` is how the model learns what matters.
- **Density is the main dial.** It is the number of highlights to aim for in each 2,000 words. Start near 5 for a selective pass, go to 10 or more for dense technical material, and to 1 to 3 for a light editorial pass.
- **What `mark.delegate` can read.** A resource with text: Markdown, plain text, HTML, JSON, or a PDF. A resource with no text at all, such as an image, fails the job. A document whose text could not be read (an encrypted or damaged PDF, or one that yields no text) completes with a `declined` result and a reason code.
- **Check results** with `await xynolog.browse.annotations(rId).fresh()`, filtered with `isHighlight` from `@xynolog/sdk`; `getAnnotationExactText` gives the passage each one marks.
- **Manual mode is for corrections.** If the model missed one passage, add it by hand instead of running the job again.
- **From the command line.** `xynolog mark --delegate <resourceId> --motivation highlighting` runs the same job from the [launcher](https://github.com/xynolog/cli/blob/main/README.md#delegating-to-the-stack), with `--instructions`, `--density`. Use it for a one-off; write a script when the work repeats.
- **Errors.** Every SDK throw extends `XynologError`: catch it and route on its `code`. `BusRequestError` (a bus request, with a code such as `bus.timeout`) and `JobFailedError` narrow it. See [Error Handling](../../Usage.md#error-handling).

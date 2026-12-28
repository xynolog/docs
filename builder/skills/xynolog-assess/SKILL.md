---
name: xynolog-assess
description: Add assessment annotations to a Xynolog resource — flag scheduling risks, dangers, inaccuracies, logical gaps, or other evaluative concerns, by delegating the pass to the knowledge base's worker or by hand
disable-model-invocation: false
user-invocable: true
allowed-tools: Bash, Read, Write, Glob, Grep
---

You are helping a user add assessment annotations to a Xynolog resource. An assessment evaluates a passage: a risk, a danger, an inaccuracy, a logical gap, a questionable assumption, or anything that deserves scrutiny.

This skill works in the annotation layer of [the layered data model](../README.md#the-layers). An `assessing` annotation is a span anyone can query, so an aggregating skill such as [`xynolog-aggregate`](../xynolog-aggregate/SKILL.md) can roll assessments up into a checklist, a risk report or a due-diligence summary.

## Two modes

**Delegate.** `mark.delegate` with motivation `assessing` has the worker read the whole resource and assess it. Use it for a systematic review.

**Manual.** `mark.annotation` writes one assessment on a passage you name. Use it for a known issue.

## Sign in

`XynologSession.signInDevice(...)` signs a person in at the knowledge base's issuer with the device authorization grant (RFC 8628): the issuer mints a code, `onCode` shows the person where to approve it, and no password passes through the script. The sign-in is kept in `kept`, a `MemorySignIn` here, so the script signs in again each time it starts; `XynologSession.fromKept(...)` then opens the session over it, which keeps the token fresh. An access token is short-lived (five minutes from the Keycloak a launcher stack runs), so a session, not a bare client, is what keeps a script working past that. `fromKept` gives the session with the client it was built with, which end together. Sign in once, use `opened.session.client` for every call, and `opened.dispose()` when done: that closes its client, then ends the session. Both take the timing they wait: the grant waits `transportTiming`, and the session's client and stream wait `clientTiming` and `transportTiming`. `DEFAULT_CLIENT_TIMING` and `DEFAULT_TRANSPORT_TIMING`, from `@xynolog/core`, are the bounds Protocol gives (`client/timing.json`); a script that means other bounds builds its own record.

A script that already holds an access token can use `XynologClient.fromHttp({ baseUrl, token })` and skip the sign-in, but then nothing renews the token.

```typescript
import { XynologSession, MemorySignIn, httpKb } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
const kb = httpKb({
  id: 'xynolog-assess', label: 'Xynolog',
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

`xynolog.mark.delegate(rId, params)` asks for a job, which the stack's worker takes, and follows it to its end. The params state the job's `motivation` and what that motivation takes: an assessing job takes `instructions`, `density`, `tone`, `language` and `sourceLanguage`. It returns a `DelegationObservable`. Read, it gives the job itself, each time it changes, and the job's `status` says how it stands:

- `pending`: nobody has it. One that was tried before says in `lastAttempt` how that ended.
- `running`: somebody has it, whom `holder` names. `progress` is how far they are, with a `percentage`, once they have said.
- `complete`, `failed` or `cancelled`: it has ended.

Awaiting the call resolves to the job once it is complete. `made` is what the knowledge base has recorded for it: how many `annotations`. `result` is what whoever did the job says of it, one of two. Work that was done gives `found`, how many passages were proposed, and `errors`, present only when there were some, how many of those could not be anchored in the text. A resource whose text could not be read gives a decline, `{ declined: true, reason }`. A person who does a job may give no result.

```typescript
import { resourceId } from '@xynolog/sdk';

const rId = resourceId('doc-123');

const done = await xynolog.mark.delegate(rId, {
  motivation: 'assessing',
  tone: 'critical',
  instructions: 'Flag scheduling risks, resource conflicts, and unverified safety assumptions',
  density: 4,
});

const { made, result } = done;
if (result && 'declined' in result) {
  console.log(`The resource's text could not be read: ${result.reason}`);
} else if (made && 'annotations' in made) {
  console.log(`Created ${made.annotations} assessments`);
}

opened.dispose();
```

To watch progress as well, call `.run(onChange)`. It subscribes once and resolves to the same complete job:

```typescript
const done = await xynolog.mark.delegate(rId, { motivation: 'assessing', density: 4, tone: 'critical' }).run((job) => {
  if (job.status === 'running' && 'percentage' in job.progress) console.log(`${job.progress.percentage}%`);
});
```

Consume one call one way. The delegation is cold, so awaiting a call and also subscribing to it asks for the job twice.

The call follows its job for as long as the job takes. The queue announces each change of it, and after a dropped connection the SDK asks how the job stands, so the end is not missed. A job that fails for good rejects with `JobFailedError`, and a cancelled one with `JobCancelledError`.

## Manual

The assessment's text is a body whose purpose is `assessing`.

```typescript
await xynolog.mark.annotation({
  target: {
    source: rId,
    selector: {
      type: 'TextQuoteSelector',
      exact: 'the passage being flagged',
      prefix: 'words before ',
      suffix: ' words after',
    },
  },
  motivation: 'assessing',
  body: [{
    type: 'TextualBody',
    value: 'This assumption is unverified: the timeline assumes Q3 availability, but procurement lead time is typically 16 weeks.',
    purpose: 'assessing',
  }],
});
```

## Complete script

```typescript
import { XynologSession, MemorySignIn, httpKb, resourceId } from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING } from '@xynolog/core';

const TONES = ['analytical', 'critical', 'balanced', 'constructive'] as const;

/** The tone to write in. An assessing job takes one of its four and refuses any other. */
function assessTone(): (typeof TONES)[number] {
  const wanted = process.env.ASSESS_TONE ?? 'balanced';
  const tone = TONES.find((t) => t === wanted);
  if (!tone) throw new Error(`ASSESS_TONE must be one of: ${TONES.join(', ')}`);
  return tone;
}

async function assess(resourceIdStr: string): Promise<void> {
  const url = new URL(process.env.XYNOLOG_API_URL ?? 'http://localhost:4000');
  const kb = httpKb({
    id: 'xynolog-assess', label: 'Xynolog',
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
      motivation: 'assessing',
      tone: assessTone(),
      instructions: process.env.ASSESS_INSTRUCTIONS ?? 'Flag risks, gaps, and unverified assumptions in this document',
      density: Number(process.env.ASSESS_DENSITY ?? 4),
    });

    const { made, result } = done;
    if (result && 'declined' in result) {
      console.log(`The resource's text could not be read: ${result.reason}`);
    } else if (made && 'annotations' in made) {
      console.log(`Created ${made.annotations} assessments`);
    }
  } finally {
    opened.dispose();
  }
}

const target = process.argv[2];
if (!target) {
  console.error('Usage: tsx assess.ts <resourceId>');
  process.exit(1);
}
assess(target).catch((e) => {
  console.error(e);
  process.exit(1);
});
```

## Guidance for the AI assistant

- **Ask what kind of concern to surface.** Assessment is broad: scheduling risks, safety hazards, logical errors, factual inaccuracies, missing evidence, legal exposure, compliance gaps. Without `instructions` the model flags generic risks.
- **Choose a tone.** The four written for assessment:
  - `analytical`: systematic and detached
  - `critical`: adversarial, probing for weaknesses before a reviewer finds them
  - `balanced`: notes strengths and concerns
  - `constructive`: flags a problem and suggests an improvement
- **Density** is the number of assessments to aim for in each 2,000 words. Start at 3 to 5 for a focused review, and go higher only for dense technical or legal text where nearly every claim deserves scrutiny.
- **Assessment, comment or tag.** An assessment flags a problem. A comment helps the author revise or a reader understand. A tag classifies against a controlled vocabulary.
- **Assessments feed aggregates.** To roll every flagged risk in a matter into one checklist or report, assess first and then run [`xynolog-aggregate`](../xynolog-aggregate/SKILL.md).
- **What `mark.delegate` can read.** A resource with text: Markdown, plain text, HTML, JSON, or a PDF. A resource with no text at all, such as an image, fails the job. A document whose text could not be read (an encrypted or damaged PDF, or one that yields no text) completes with a `declined` result and a reason code.
- **Check results** with `await xynolog.browse.annotations(rId).fresh()`, filtered with `isAssessment` from `@xynolog/sdk`.
- **Manual mode is for known issues.** Delegate discovers; manual records what the user already found.
- **From the command line.** `xynolog mark --delegate <resourceId> --motivation assessing` runs the same job from the [launcher](https://github.com/xynolog/cli/blob/main/README.md#delegating-to-the-stack), with `--instructions`, `--density` and `--tone`. Use it for a one-off; write a script when the work repeats.
- **Errors.** Every SDK throw extends `XynologError`: catch it and route on its `code`. `BusRequestError` (a bus request, with a code such as `bus.timeout`) and `JobFailedError` narrow it. See [Error Handling](../../Usage.md#error-handling).

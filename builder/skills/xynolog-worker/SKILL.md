---
name: xynolog-worker
description: Build a job-claim worker daemon — claim jobs from the queue, process them, and report each one's lifecycle. In TypeScript on @xynolog/sdk and @xynolog/core, in Rust on the xynolog and xynolog-http-transport crates, or in Python on the xynolog package.
disable-model-invocation: false
user-invocable: true
allowed-tools: Bash, Read, Write, Glob, Grep
---

You are helping a user build a worker: a daemon that claims jobs from a Xynolog knowledge base's queue, does each one, and reports the job's lifecycle so that whoever asked for it, and anyone watching, sees its progress and its outcome.

It is the shape of Xynolog's own `xynolog-worker` service. A daemon that reacts to bus events instead of claiming queued work is a watcher, which is [`xynolog-session`](../xynolog-session/SKILL.md).

The worker is built up below in TypeScript. [The same worker in Rust](#the-same-worker-in-rust) and [in Python](#the-same-worker-in-python) follow it. The queue, the lifecycle, who a worker is and what it promises are the same in all three.

## When to build one

- The work is a job the knowledge base queues: a `mark` job, which annotates a resource for one motivation (`highlighting`, `commenting`, `assessing`, `linking` or `tagging`), or a `yield` job, which makes a resource. A worker of your own serves one or more of them with your own logic or your own model. Jobs are created with `job:create`, which is what `mark.delegate` and `yield.delegate` send.
- Each job must run once, however many workers are up. A claim is atomic: of any number of simultaneous claims, exactly one wins each pending job.

The dispatcher holds the queue and answers the `job:*` channels. [JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md) is what it does, and [WORKER-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-CONTRACT.md) is what a worker promises it.

## The lifecycle a worker reports

| Channel | When | What happens to it |
|---|---|---|
| `job:start` | The job is claimed and work begins | Recorded; viewers of the resource see the job running |
| `job:report-progress` | As often as there is something to say | Passed on, not recorded |
| `job:complete` | The work is done | Recorded, with the job's `result`; the dispatcher concludes the job |
| `job:fail` | The work failed | Recorded, with the error; the dispatcher retries the job if its budget allows |

A held job says all four itself, with no scope. The dispatcher and the archivist hear them on the global subscription, the caller that created the job picks its own out by `jobId`, and a resource's viewers pick theirs out by `resourceId`.

Two more channels go to the dispatcher: `job:checkpoint` records the units a job has finished, so a retry resumes instead of starting over, and `job:cancel` confirms that the worker stopped a job whose cancellation was requested on `job:cancel-requested`.

## Who a worker is

A worker does not sign in as a person. It is an agent, and an agent is an account, as a person is: a service account at the knowledge base's issuer, proved with the OAuth client-credentials grant. It proves itself with a key, not a secret: its client id is `XYNOLOG_OIDC_CLIENT_ID`, and `XYNOLOG_OIDC_CLIENT_KEY` holds its RSA private key, PKCS#8 PEM. The issuer holds the key's public half, registered on the worker's client by the knowledge base's operator (`xynolog worker key` prints it on the machine that runs the worker, and `xynolog identity grant` registers it), and each grant carries an assertion signed with the key (OpenID Connect's `private_key_jwt`), so no secret is sent. Every SDK reads such a PEM in a line and signs the assertion itself.

The token the issuer grants is the worker's bearer at the gateway, and the gateway names the worker by that account: `did:web:<domain>:agents:<subject>`, an agent's DID, because the realm marks every agent's account as one (its tokens carry the claim `kind`, holding `agent`). That DID is what the work is attributed to. The model a worker runs is no part of who it is: [each act says that](#doing-a-job), as its `instrument`. A process signs in once, whatever models it runs.

What a worker is called is the `name` its token carries, as a person is called by theirs. The issuer says it, and the worker does not: the gateway reads it from the token and publishes it as `principal:profile` with what the worker writes, and refuses that message from anybody. A worker whose token carries no `name` works all the same, and readers have no name for it. A realm the launcher runs calls each worker by its client id.

The account needs the `xynolog-worker` role at the issuer, and not `xynolog-service`, which is for the knowledge base's own services. The gateway passes on the roles its token carries, and the dispatcher refuses every claim from an account without that one. Granting it to the worker's client is how an operator admits a worker that is not one of the stack's own.

A `ServiceToken` is the account's token at the issuer. An account has one in a process: make one, and give it to whatever else in the process signs in as the account. `startAgentSession` signs the worker in with it, asks the gateway its DID, and keeps its token fresh for as long as the process runs: it has the token renewed when it comes due, and when the gateway refuses it. The client is built over what it holds. Each takes the timing it waits: `discoverIssuer`, `ServiceToken`, `startAgentSession` and the transport wait `DEFAULT_TRANSPORT_TIMING`, and the client waits `DEFAULT_CLIENT_TIMING`, the bounds Protocol gives (`client/timing.json`), from `@xynolog/core`. A worker that means other bounds builds its own record.

```typescript
import {
  HttpContentTransport, HttpTransport, JOB_CLAIM_CHANNELS, JOB_COMMIT_CHANNELS, ServiceToken, XynologClient,
  discoverIssuer, privateKeyFromPem, startAgentSession, type AgentSession, type HttpEndpoint,
} from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING, baseUrl } from '@xynolog/core';

async function signIn(endpoint: HttpEndpoint, gatewayUrl: string): Promise<{ agent: AgentSession; client: XynologClient }> {
  const clientId = process.env.XYNOLOG_OIDC_CLIENT_ID;
  const clientKey = process.env.XYNOLOG_OIDC_CLIENT_KEY;
  if (!clientId || !clientKey) {
    throw new Error('XYNOLOG_OIDC_CLIENT_ID and XYNOLOG_OIDC_CLIENT_KEY are required');
  }

  // The knowledge base names its issuer. The worker signs in there as its
  // account, by its key, and the gateway names it by that account.
  const { issuer } = await discoverIssuer(endpoint, DEFAULT_TRANSPORT_TIMING);
  const service = new ServiceToken(
    { issuer, clientId, privateKey: await privateKeyFromPem(clientKey) },
    DEFAULT_TRANSPORT_TIMING,
  );
  const agent = await startAgentSession({
    baseUrl: gatewayUrl,
    service,
    logger: console,
    timing: DEFAULT_TRANSPORT_TIMING,
  });

  const transport = new HttpTransport({
    baseUrl: baseUrl(gatewayUrl),
    token$: agent.token$,
    tokenRefresher: agent.refresh,
    // What this worker's stream names: what claiming reads, and what a
    // commit of annotations awaits.
    channels: [...JOB_CLAIM_CHANNELS, ...JOB_COMMIT_CHANNELS],
    timing: DEFAULT_TRANSPORT_TIMING,
  });
  const client = new XynologClient(transport, new HttpContentTransport(transport), transport, {
    timing: DEFAULT_CLIENT_TIMING,
  });
  return { agent, client };
}
```

`agent.did` is the agent's DID, as the gateway names its account.

**The stream must name `JOB_CLAIM_CHANNELS`.** `job:queued` and `job:cancel-requested` reach only a stream that names them, and a client made with no `channels` does not. `job.claim` refuses such a client at once, with `bus.unsubscribed`, where it would otherwise claim once and never be woken. A worker that commits annotations names `JOB_COMMIT_CHANNELS` as well. Beyond those it names the reply channels of each bus operation it awaits itself (`replyChannelsFor`, from `@xynolog/core`), and nothing else: every other client's replies are traffic it would only parse and drop.

## Claiming jobs

`client.job.claim({ accepts })` runs the claim protocol on the client's connection. Each entry of `accepts` is a `JobFilter`, a partial job description: `{ jobType: 'mark', params: { motivation } }` for the `mark` jobs of one motivation, or `{ jobType: 'yield', params: { yields: 'resource' } }` for the jobs that make a resource. A job matches a filter when every field the filter states equals the job's, and the worker is handed only jobs that match one of its filters. It pulls: it claims when the connection opens, again each time a job settles, on a matching `job:queued` while idle, and on every reconnect, and it waits when the dispatcher answers that nothing is pending. `job:queued` is a wake-up, not a reservation.

What it returns is the worker's claims:

- Subscribing starts the claiming, and each value is a **held job**: the next one arrives when the one in hand is settled. The claims are read once.
- `claims.refused$` emits a claim the dispatcher refused for a reason other than an empty queue. `bus.unauthorized` means this credential can never claim: exit, so the operator sees it.
- `claims.stalled$` emits when the held job has shown no activity for fifteen minutes. A worker that never settles never claims again, so the usual answer is to exit and be restarted.
- `claims.vitals()` is what the worker can say of itself: when it last heard an announcement, claimed, was active and settled, the job it holds, and how many it has completed. It is what a health endpoint reports.
- `claims.stop()` stops the claiming, and fails a job still held so that the queue retries it at once.

## Doing a job

A held job says its own lifecycle: `job.start()`, then `job.progress(...)` and `job.checkpoint(...)` as often as there is something to say, then exactly one of `job.complete(result)`, `job.fail(message)` and `job.cancel()`. Each of those three says the outcome and releases the job in one call, and a second is refused. Progress and checkpoints count as activity.

`job.start`, `job.commit`, `job.complete` and `job.fail` each take an `instrument`, last: what the worker did that with, a list of `Instrument`s, each with a `name`, and maybe a `provider`, a `version` and `settings`. A worker states its model, and who provides it, on `start`, on each `commit`, on the upload of what a `yield` job made and on `complete`, and on `fail` when its own work failed. Each message carries what its call was given, and the job keeps none for the next. It is the worker's own word, which the knowledge base records beside who acted, and never checks. A failure the SDK says of itself, as when the claims stop while a job is held, carries none.

A completion is its verb's. Its `result` is what that verb reports: a `mark` job's counts or a decline, the resource a `yield` job made or a decline, and the gateway refuses a completion whose result is the other verb's. So a held job is typed by its verb, and `job.jobType` is checked before `complete` is called. Every `mark` job reports the same counts, whatever its motivation: `found`, what the model proposed, and `persisted`, what the log holds.

```typescript
import type { HeldMarkJob, Instrument, XynologClient } from '@xynolog/sdk';

/** Your work, and what it is done with. A `mark` job reports how many passages the model proposed and how many were written. */
type Work = (client: XynologClient, job: HeldMarkJob, instrument: Instrument[]) => Promise<{ found: number; persisted: number }>;

async function runJob(client: XynologClient, job: HeldMarkJob, instrument: Instrument[], work: Work): Promise<void> {
  // Nothing here says who the job is for. The gateway stamps this worker's
  // identity on every message, and the knowledge base derives who asked from the job.
  await job.start(instrument);
  try {
    await job.progress({ percentage: 10, message: { code: 'analyzing' } });

    const { found, persisted } = await work(client, job, instrument);

    await job.complete({ found, persisted }, instrument);
  } catch (err) {
    // A completion the gateway did not take has released the job already.
    if (job.settled) throw err;
    await job.fail(err instanceof Error ? err.message : String(err), {}, instrument);
  }
}
```

A progress message is a code, not a sentence: each client renders it in its reader's language. The codes are in [`JobProgressMessage`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_progress_message.ml).

`job.fail` says whether the queue will run the job again (`willRetry`), from the retry budget on the record the worker claimed. Tell it the failure's class when you know it: `job.fail(message, { failureClass: 'deterministic' })` for a failure no second attempt can change, and `job.fail(message, { failureClass: 'withheld' })` for an answer the model's provider withheld, by a refusal or a content filter. The queue retries neither, and whoever reads the failure tells "the provider would not answer" from "the job broke" by the class. `'transient'` says nothing about the request was judged; with no class the failure is retried as a transient one is. `job.cancelled` is an `AbortSignal`, aborted when a cancellation names the held job: stop where the work can, and say `job.cancel()`.

## Writing what a job produces

A worker reads the resource through the same client as any script: `client.browse.resourceContent(job.resourceId)` for its text, `job.params` for what the caller asked.

It writes annotations by committing them for the job it holds: `job.commit(resourceId, annotations, instrument)`. That is `mark:commit`: one batch, answered only when every annotation is in the event log, and citing the job it fulfils. The knowledge base derives who the annotations are for from that job, who made them from the account that sent them, and what they were made with from the `instrument` beside them, so an annotation says none of these. One that states a `creator`, a `generator`, a `wasAttributedTo` or an `instrument` of its own is refused, and so is a batch from a worker that cites no job.

The SDK builds what a worker commits, with three functions:

- `reconcile(text, quoted)` finds the words a model quoted in the text. A model is asked for no offsets, and what it says of where its words stand is never trusted: `quoted` is its `exact` words, and maybe the `prefix` and `suffix` it says stand around them. The answer is a span of the text (`start`, `end`, the text's own `exact`, `prefix` and `suffix`, and `anchorMethod`, how it was found), or `null` when the words are nowhere in the text.
- `annotationOfSpan({ text, resourceId, motivation, span, body })` builds the annotation of a span: its selectors, the `body` if the motivation has one, and an `id` derived from what the annotation is, so that committing a batch again after a retry changes nothing. For a PDF, give it the resource's anchored text as `anchored` in place of `text` (the `text` and `items` of the `extracted` answer of `client.browse.resourceAnchoredText`), and the span is anchored by where it is on the page. A span that is not the text's is refused: it throws a `SpanRefusedError`, whose `code` names the refusal.
- `annotationOfResource({ resourceId, motivation, body })` builds an annotation of a resource as a whole, with no selector: a link from a source to what was made from it.

`reconcile` is one way to find a model's words in a text, with its own tolerance for a misquote: a worker that finds spans another way gives `annotationOfSpan` its own span (`start`, `end` and `exact`). The builders make nothing a hand-written payload could not, so nothing a knowledge base relies on rests on them.

```typescript
import { annotationOfSpan, reconcile, type Annotation, type HeldMarkJob, type Instrument, type QuotedText } from '@xynolog/sdk';

/**
 * Record the passages a model quoted of a text, as highlights made with
 * `instrument`. Resolves once the record has the batch, with how many
 * annotations it holds. A batch of none sends nothing.
 */
async function recordHighlights(
  job: HeldMarkJob,
  instrument: Instrument[],
  text: string,
  quoted: QuotedText[],
): Promise<number> {
  const annotations: Annotation[] = [];
  for (const words of quoted) {
    // Where the text has the words: a span of the text's own, or nothing.
    const span = reconcile(text, words);
    if (span) annotations.push(annotationOfSpan({ text, resourceId: job.resourceId, motivation: 'highlighting', span }));
  }
  await job.commit(job.resourceId, annotations, instrument);
  return annotations.length;
}
```

The commit waits for the record's acknowledgement. When the answer is lost it sends the same batch again, for up to two minutes, and the record appends each annotation once, by its id. The record's refusal fails it at once. A commit that fails may still have been recorded, so a worker that did not hear counts nothing of the batch as done. The worker's stream must name `JOB_COMMIT_CHANNELS`, as the sign-in above does.

Xynolog's own worker is the [Worker service](https://github.com/xynolog/images/blob/main/worker/README.md), in Rust. It is a service's code and exports nothing to build on. What it does with a text and with a model's reply is written rule by rule in [WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md), and the parts a table can state exactly are case tables in [`protocol/definitions/tables/worker`](https://github.com/xynolog/protocol/tree/main/definitions/tables/worker), which a worker in any language can run against its own code.

## Complete worker

```typescript
import {
  HttpContentTransport, HttpTransport, JOB_CLAIM_CHANNELS, JOB_COMMIT_CHANNELS, ServiceToken, XynologClient,
  annotationOfSpan, discoverIssuer, privateKeyFromPem, reconcile, startAgentSession,
  type Annotation, type HeldMarkJob, type HttpEndpoint, type Instrument, type QuotedText,
} from '@xynolog/sdk';
import { DEFAULT_CLIENT_TIMING, DEFAULT_TRANSPORT_TIMING, baseUrl } from '@xynolog/core';

const gatewayUrl = process.env.XYNOLOG_API_URL ?? 'http://localhost:4000';
const url = new URL(gatewayUrl);
const endpoint: HttpEndpoint = {
  kind: 'http',
  host: url.hostname,
  port: Number(url.port || 4000),
  protocol: url.protocol === 'https:' ? 'https' : 'http',
};

/**
 * Your model: the passages of a text worth a highlight, each as the words it
 * quotes. This stand-in quotes the first sentence; put your model's call here.
 */
async function passagesOf(text: string): Promise<QuotedText[]> {
  const sentence = /[^.!?]+[.!?]/.exec(text)?.[0].trim();
  return sentence ? [{ exact: sentence }] : [];
}

/** What the work is done with: your model, and who provides it. */
const instrument: Instrument[] = [{ name: 'gemma3:4b', provider: 'ollama' }];

/** Your work: read the resource, ask the model, and commit each passage where the text has it. */
async function highlight(client: XynologClient, job: HeldMarkJob): Promise<{ found: number; persisted: number }> {
  const text = await client.browse.resourceContent(job.resourceId);
  const quoted = await passagesOf(text);

  const annotations: Annotation[] = [];
  for (const words of quoted) {
    // Where the text has the words: a span of the text's own, or nothing.
    const span = reconcile(text, words);
    if (span) annotations.push(annotationOfSpan({ text, resourceId: job.resourceId, motivation: 'highlighting', span }));
  }
  // Resolves once the record has the batch.
  await job.commit(job.resourceId, annotations, instrument);
  return { found: quoted.length, persisted: annotations.length };
}

async function main(): Promise<void> {
  const clientId = process.env.XYNOLOG_OIDC_CLIENT_ID;
  const clientKey = process.env.XYNOLOG_OIDC_CLIENT_KEY;
  if (!clientId || !clientKey) {
    throw new Error('XYNOLOG_OIDC_CLIENT_ID and XYNOLOG_OIDC_CLIENT_KEY are required');
  }

  const { issuer } = await discoverIssuer(endpoint, DEFAULT_TRANSPORT_TIMING);
  const service = new ServiceToken(
    { issuer, clientId, privateKey: await privateKeyFromPem(clientKey) },
    DEFAULT_TRANSPORT_TIMING,
  );
  const agent = await startAgentSession({
    baseUrl: gatewayUrl,
    service,
    logger: console,
    timing: DEFAULT_TRANSPORT_TIMING,
  });
  console.log(`working as ${agent.did}`);

  // What this worker's stream names: what claiming reads, and what a commit
  // of annotations awaits. It awaits nothing else, so it names nothing else.
  const transport = new HttpTransport({
    baseUrl: baseUrl(gatewayUrl),
    token$: agent.token$,
    tokenRefresher: agent.refresh,
    channels: [...JOB_CLAIM_CHANNELS, ...JOB_COMMIT_CHANNELS],
    timing: DEFAULT_TRANSPORT_TIMING,
  });
  const client = new XynologClient(transport, new HttpContentTransport(transport), transport, {
    timing: DEFAULT_CLIENT_TIMING,
  });

  const claims = client.job.claim({
    accepts: [{ jobType: 'mark', params: { motivation: 'highlighting' } }],
  });

  claims.refused$.subscribe((refusal) => {
    console.error(`claim refused (${refusal.code}): ${refusal.message}`);
    if (refusal.code === 'bus.unauthorized') process.exit(1);
  });
  claims.stalled$.subscribe((stall) => {
    console.error(`job ${stall.jobId} has been silent for ${stall.silentForMs} ms`);
    process.exit(1);
  });

  claims.subscribe({
    next: (job) => {
      (async () => {
        // The claim accepts `mark` jobs only, and a completion is its verb's.
        if (job.jobType !== 'mark') {
          await job.fail(`this worker runs no ${job.jobType} job`);
          return;
        }
        await job.start(instrument);
        try {
          const { found, persisted } = await highlight(client, job);
          await job.complete({ found, persisted }, instrument);
        } catch (err) {
          if (job.settled) throw err;
          await job.fail(err instanceof Error ? err.message : String(err), {}, instrument);
        }
      })().catch((err) => console.error(`job ${job.jobId}: could not report its outcome:`, err));
    },
    error: (err) => {
      console.error('cannot claim:', err);
      process.exit(1);
    },
  });

  async function shutdown(): Promise<void> {
    // A job still held is failed by the stop, and the queue retries it at once.
    await claims.stop();
    agent.stop();
    client.dispose();
    process.exit(0);
  }
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
```

Let a job in hand finish before shutting down, or stop the claims, which fails it. A job whose worker simply died stays `running` until the dispatcher's sweep finds it with no progress or checkpoint for 30 minutes, and then re-queues it if its retry budget allows ([JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md#periodic-work)).

## The same worker in Rust

The Rust SDK is two crates: `xynolog`, whose client has `job.claim`, and `xynolog-http-transport`, which signs the worker in. `AgentToken::sign_in` signs the worker in as [its account](#who-a-worker-is), learns the DID the gateway names it by, and keeps its token fresh for as long as the process holds it.

```rust
// Its account at the issuer proves itself with the worker's key, the
// PKCS#8 PEM in `XYNOLOG_OIDC_CLIENT_KEY`: each grant carries an
// assertion signed with it, and no secret.
let credential = KeyCredential {
    issuer,
    client_id,
    private_key: private_key_from_pem(key)?,
};
// A worker signs in as a daemon does: as itself, the agent its work is
// attributed to.
let timing = TransportTiming::default();
let agent = AgentToken::sign_in(
    gateway,
    Arc::new(ServiceToken::new(
        Credential::Key(Box::new(credential)),
        http.clone(),
        &timing,
    )),
    http.clone(),
    &timing,
    None,
)
.await?;
println!("working as {}", agent.did());
// What it does its work with: the model, and who provides it. Each
// message about a job says so for itself. It never says who did the
// work: the knowledge base names the agent it signed in as.
let used = vec![Instrument {
    provider: Some("ollama".to_owned()),
    ..Instrument::new("gemma3:4b")
}];
// Its stream names what claiming and committing read. This worker awaits
// nothing else, so it names nothing else.
let mut channels = JOB_CLAIM_CHANNELS.map(str::to_owned).to_vec();
channels.extend(JOB_COMMIT_CHANNELS.map(str::to_owned));
let client = client(
    HttpTransportConfig {
        base_url: agent.gateway().to_owned(),
        token: agent.token(),
        refresher: Some(agent.clone()),
        channels,
        http,
        timing,
        random: None,
    },
    ClientOptions {
        timing: ClientTiming::default(),
        cache_persistence: None,
    },
);

// What it accepts: the `mark` jobs of one motivation.
let highlighting = MarkJobFilter::new(MarkJobFilterParams {
    motivation: Motivation::Highlighting,
});
let claims = client
    .job
    .claim(ClaimOptions::new(vec![highlighting.into()]));

// Each job the worker comes to hold, one at a time. The next is claimed
// when this one settles.
while let Some(handed) = claims.next().await {
    match handed {
        Ok(HeldJob::Mark(job)) => {
            job.start(Some(used.clone())).await?;
            // Your work: read the resource, have its passages quoted,
            // and commit a highlight of each one the text has.
            let resource_id = job.resource_id().clone();
            let text = client.browse.resource_content(&resource_id).await?;
            let quoted = passages(&text).await;
            job.progress(JobProgress::new(50.0)).await?;
            let mut highlights: Vec<Annotation> = Vec::new();
            for quote in &quoted {
                // What a model quotes is not trusted: it is found in
                // the text, as the text has it, or it is dropped.
                let Some(found) = reconcile(&text, quote) else {
                    continue;
                };
                let built = annotation_of_span(
                    &text,
                    &TextSpan::from(found),
                    &resource_id,
                    Motivation::Highlighting,
                    None,
                )?;
                // An annotation's id is worked out from what it is, so
                // a passage quoted twice is one annotation.
                if !highlights.iter().any(|kept| kept.id == built.id) {
                    highlights.push(built);
                }
            }
            let result = MarkJobDone::new(quoted.len() as u64, highlights.len() as u64);
            job.commit(&resource_id, highlights, Some(used.clone()))
                .await?;
            // A settle takes the job, so it cannot be settled twice. A
            // job dropped unsettled is failed, and the queue retries it.
            job.complete(result.into(), Some(used.clone())).await?;
        }
        Ok(HeldJob::Yield(job)) => {
            let never = JobFailure {
                failure_class: Some(FailureClass::Deterministic),
                ..JobFailure::default()
            };
            // No work was done, so there is nothing it was done with.
            job.fail("this worker runs no yield job", never, None)
                .await?;
        }
        Err(refusal) => {
            eprintln!("claim refused: {}", refusal.message);
            // This credential can never claim. Stop, so that whoever
            // runs the worker sees it.
            if refusal.code == Some(BusRequestErrorCode::Unauthorized) {
                break;
            }
        }
    }
}
// Stopping fails a job the worker still holds.
claims.stop().await;
```

`gateway` is the gateway's origin as text, `issuer` the issuer the knowledge base trusts, `client_id` the worker's client there (`XYNOLOG_OIDC_CLIENT_ID`), `key` the PKCS#8 PEM of its key (`XYNOLOG_OIDC_CLIENT_KEY`), and `http` the process's `reqwest::Client`. `passages` stands for your model: given the text, the passages it would highlight, each as the words it quoted (a `Vec<QuotedText>`). [The transport's README](https://github.com/xynolog/sdk/blob/main/rust/http-transport/README.md#a-daemon) has what surrounds this block, and [the SDK's](https://github.com/xynolog/sdk/blob/main/rust/sdk/README.md#a-worker) has the rules it keeps.

What differs from TypeScript is what the language gives:

- `claims.next().await` gives the next held job, or `Err` with a claim that was refused. A stream that does not name `JOB_CLAIM_CHANNELS` is one refusal, `Unsubscribed`, and then the claims end.
- A held job is matched by its verb, `HeldJob::Mark` or `HeldJob::Yield`, before `complete` is called.
- `reconcile` gives `Some` of the span it found in the text, or `None`. `annotation_of_span` gives the annotation, or an `Err` that names why the span was refused (a `SpanRefusal`).
- What a call is done with is an `Option<Vec<Instrument>>`, which `start`, `commit`, `complete` and `fail` are each given: `None` where there is nothing to state.
- A held job commits its own annotations: `job.commit(&resource_id, annotations, instrument).await?` sends the batch as `mark:commit`, citing the job, and returns once the record has it. A worker that commits gives its transport `JOB_COMMIT_CHANNELS` beside `JOB_CLAIM_CHANNELS`.
- `complete`, `fail` and `cancel` take the job by value, so settling twice does not compile. A job dropped unsettled is failed.
- `job.cancelled()` is a `tokio::sync::watch` receiver that turns true when a cancellation names the held job. `claims.stalled()` is a stream, read with `.next().await`: its first reader is given the stalls found before it came, the latest `ERRORS_KEPT_FOR_FIRST_READER_COUNT`.

## The same worker in Python

The Python SDK is one package, `xynolog`. `AgentToken`, held with `async with`, signs the worker in as [its account](#who-a-worker-is), learns the DID the gateway names it by, and keeps its token fresh until its block is left.

```python
from xynolog.annotations import QuotedText, annotation_of_span, reconcile
from xynolog.claims import JOB_CLAIM_CHANNELS, JOB_COMMIT_CHANNELS, HeldMarkJob, HeldYieldJob
from xynolog.client import XynologClient
from xynolog.http import AgentToken, HttpTransport, KeyCredential, ServiceToken, private_key_from_pem
from xynolog.identifiers import AnnotationId
from xynolog.timing import ClientTiming, TransportTiming
from xynolog.types import (
    Annotation,
    ClaimOptions,
    ClaimRefusal,
    Instrument,
    JobFailure,
    JobProgress,
    MarkJobDone,
    MarkJobFilter,
    MarkJobFilterParams,
)

PROVIDER, MODEL = "ollama", "gemma3:4b"
# What the work is done with: your model, and who provides it.
INSTRUMENT = [Instrument(name=MODEL, provider=PROVIDER)]


async def passages(text: str) -> list[QuotedText]:
    """Your model: the passages of a text it would highlight, each as the words it quoted. This one quotes the first line."""
    return [QuotedText(exact=text.partition("\n")[0])]


async def highlight(client: XynologClient[HttpTransport], job: HeldMarkJob) -> MarkJobDone:
    """Your work: read the resource, have its passages quoted, and commit a highlight of each one the text has."""
    text = await client.browse.resource_content(job.resource_id)
    quoted = await passages(text)
    await job.progress(JobProgress(percentage=50))
    highlights: dict[AnnotationId, Annotation] = {}
    for quote in quoted:
        # What a model quotes is not trusted: it is found in the text, as the text has it, or it is dropped.
        span = reconcile(text, quote)
        if span is not None:
            built = annotation_of_span(text, span, resource_id=job.resource_id, motivation="highlighting")
            # An annotation's id is worked out from what it is, so a passage quoted twice is one annotation.
            highlights[built.id] = built
    await job.commit(job.resource_id, list(highlights.values()), INSTRUMENT)
    return MarkJobDone(found=len(quoted), persisted=len(highlights))


async def work(gateway: str, issuer: str, client_id: str, key: str) -> None:
    # The process signs in at its issuer as its account, by its key: the agent its work is attributed to.
    service = ServiceToken(
        KeyCredential(issuer=issuer, client_id=client_id, private_key=private_key_from_pem(key)), timing=TransportTiming()
    )
    options = ClaimOptions(accepts=[MarkJobFilter(job_type="mark", params=MarkJobFilterParams(motivation="highlighting"))])
    async with (
        AgentToken(gateway, service=service, timing=TransportTiming()) as agent,
        # Its stream names what claiming and committing read. This worker awaits nothing else, so it names nothing else.
        HttpTransport(
            gateway,
            token=agent.token,
            refresher=agent.refresh,
            channels=(*JOB_CLAIM_CHANNELS, *JOB_COMMIT_CHANNELS),
            timing=TransportTiming(),
        ) as transport,
        XynologClient(transport, transport.content, transport, timing=ClientTiming()) as client,
    ):
        print(f"working as {agent.did}")
        # Leaving this block stops the worker: a job it still holds is failed first, and the queue retries it.
        async with client.job.claim(options) as claims:
            # Each job the worker comes to hold, one at a time. The next is claimed when this one settles.
            async for handed in claims:
                match handed:
                    case ClaimRefusal(code="bus.unauthorized"):
                        # This credential can never claim. Stop, so that whoever runs the worker sees it.
                        raise PermissionError(handed.message)
                    case ClaimRefusal():
                        print(f"claim refused: {handed.message}")
                    case HeldYieldJob():
                        await handed.fail("this worker runs no yield job", JobFailure(failure_class="deterministic"))
                    case HeldMarkJob():
                        # A job left unsettled at the end of this block is failed.
                        async with handed as job:
                            await job.start(INSTRUMENT)
                            try:
                                result = await highlight(client, job)
                            except Exception as error:
                                await job.fail(str(error), instrument=INSTRUMENT)
                            else:
                                await job.complete(result, INSTRUMENT)
```

`gateway` is the gateway's origin and `issuer` is the issuer the knowledge base trusts. Nothing in the package reads the environment: the process reads its own `XYNOLOG_OIDC_CLIENT_ID` and `XYNOLOG_OIDC_CLIENT_KEY`, and passes what it found; `private_key_from_pem` reads the key. [The package's README](https://github.com/xynolog/sdk/blob/main/python/sdk/README.md#a-worker) has the rules this program keeps.

What differs from TypeScript is what the language gives:

- `async for` over the claims gives each held job, or a `ClaimRefusal`. While nobody reads them, a job claimed waits for the next read, and of the refusals the latest `ERRORS_KEPT_FOR_FIRST_READER_COUNT` wait before it, in order. A stream that does not name `JOB_CLAIM_CHANNELS` raises at the first read, as `bus.unsubscribed`.
- A held job is a `HeldMarkJob` or a `HeldYieldJob`, told apart before `complete` is called.
- A held job commits its own annotations: `await job.commit(job.resource_id, annotations, instrument)` sends the batch as `mark:commit`, citing the job, and returns once the record has it. A worker that commits gives its transport `JOB_COMMIT_CHANNELS` beside `JOB_CLAIM_CHANNELS`.
- `async with job` fails a job its block left unsettled. Leaving the claims' block, or `await claims.aclose()`, stops the worker and fails the job it still holds.
- `job.cancelled` is a watched value: `.value` now, and `async for` each value after it. `claims.stalled()` is a stream, read with `async for`: its first reader is given the stalls found before it came, the latest `ERRORS_KEPT_FOR_FIRST_READER_COUNT`.
- A process is stopped by cancelling the task that runs `work`: the blocks it leaves on the way out stop the worker and close the client.

## When a worker does nothing

Set `XYNOLOG_BUS_LOG=1` in the worker's environment. Every emit, reply and stream frame is then logged as one line, and the claim protocol can be read off the log:

- **No `job:claim` at all**: the claims were never subscribed to, or the connection never opened. Watch the connection with `client.state$`.
- **Every claim answered `job:claim-failed`, saying the caller is not a worker**: the account lacks the `xynolog-worker` role, so its token carries none. `refused$` reports it as `bus.unauthorized`. On a launcher stack, `xynolog identity sync` repairs the roles of the stack's own clients.
- **Claims answered with nothing pending**: the worker is healthy and the queue has no job its claim matches.

```typescript
xynolog.state$.subscribe((state) => console.log(`connection: ${state}`));
```

`degraded` means the stream has been reconnecting for more than three seconds, which is the state worth reporting from a health endpoint.

## Guidance for the AI assistant

- **Write the worker in the language of the user's project.** Take the TypeScript, the Rust or the Python worker above as it stands. Each is a program its SDK's tests compile and run, so do not translate one into another by hand: the names differ where the languages do.
- **Worker or watcher.** A worker claims queued jobs. A watcher reacts to events and is [`xynolog-session`](../xynolog-session/SKILL.md). One process can be both.
- **Say the whole lifecycle through the held job.** A job with no `job.start()` looks stuck, and one never settled is stuck until the dispatcher's sweep. Never emit a `job:*` message on the transport yourself.
- **Settle every job, once.** Each held job ends in `job.complete(...)`, `job.fail(...)` or `job.cancel()`. The worker holds one job at a time and claims the next only when the one in hand settles.
- **Give the transport its channels.** `JOB_CLAIM_CHANNELS`, `JOB_COMMIT_CHANNELS` when it commits annotations, and the reply channels of whatever else the worker awaits.
- **Exit on `bus.unauthorized`.** A credential that cannot claim will never be able to. A crash the operator can see is better than a worker that idles forever.
- **Never state who a job is for, or who made what the worker writes.** Not in a lifecycle event and not in an annotation. The knowledge base derives the first from the job, and the second from the account the worker signed in as.
- **State what the work was done with.** `job.start`, each `job.commit`, `job.complete`, and `job.fail` when the work itself failed: each is given the `instrument`, and none is carried over from another.
- **The reference implementation** is Xynolog's own Worker service, written on the Rust SDK: [`main.rs`](https://github.com/xynolog/images/blob/main/worker/src/main.rs) for the process, [`agent.rs`](https://github.com/xynolog/images/blob/main/worker/src/agent.rs) for an agent's sign-in and its stream, [`engine.rs`](https://github.com/xynolog/images/blob/main/worker/src/engine.rs) for its claiming, [`held_job.rs`](https://github.com/xynolog/images/blob/main/worker/src/held_job.rs) for a held job from its claim to its settle, and [`work.rs`](https://github.com/xynolog/images/blob/main/packages/rust/worker-jobs/src/work.rs) for what a job's work commits, checkpoints and reports.
- **Errors.** A call rejects with a `XynologError`: catch it and route on its `code`. See [Error Handling](../../Usage.md#error-handling).

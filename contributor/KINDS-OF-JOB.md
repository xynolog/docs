# Kinds of job

A **job** is one of the protocol's [eight verbs](https://github.com/xynolog/protocol/blob/main/contract/README.md#the-eight-verbs) handed to somebody: asked for with parameters, and done by whoever takes it, a person or a program.

The vocabulary is fixed. There are eight verbs, and Protocol states which of them can be handed over and what each kind of job takes. How the work is done is not fixed: a worker can do it in any way its author wants, and Protocol asks of it only what everyone else relies on.

This page is what Protocol says of a job: the kinds there are, how one is described, what a worker says it takes, what is required of whoever does it, and how the conformance suites hold a worker to that. Its last part is [adding a kind](#adding-a-kind), which is a change to Protocol.

It is not how to write a worker. The [`xynolog-worker` skill](https://github.com/xynolog/sdk/blob/main/skills/xynolog-worker/SKILL.md) builds one in TypeScript, in Rust and in Python, and a worker that does a kind of job there is already changes nothing here.

## The kinds there are

Two of the eight verbs can be handed over today, [`mark` and `yield`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_type.ml). The other six have no job.

| Verb | Its kinds | Told apart by |
|---|---|---|
| `mark` annotates a resource | `highlighting`, `commenting`, `assessing`, `linking`, `tagging` | [`params.motivation`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/motivation.ml) |
| `yield` makes a resource, or adds a resource's text to it | `resource`, `anchored-text` | [`params.yields`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_yield.ml) |

What a job makes is what its verb makes by hand: the same events, by another author.

## How one is described

A job description is its `jobType`, which is the verb, and the `params` that verb takes. Whoever wants a job sends that description ([`JobCreateCommand`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_create_command.ml)), and the `job:*` channels carry every kind. [JOBS.md § `job:create`](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md#jobcreate) states what is checked before a job is admitted, each refusal, and what is added to the job that a worker is given: for a tagging job, the tag schema its `schemaId` names, so a worker needs no registry of its own.

[`budgets.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/jobs/budgets.ml) states each kind's retry budget, and [JOBS.md § Retries](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md#retries) when a failed attempt is tried again within it.

## What a worker says it takes

A worker says which jobs it takes with filters, and a filter is a partial description at the description's own paths ([`JobFilter`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_filter.ml)): a `mark` filter states a motivation, and a `yield` filter what is yielded. A job matches when every field the filter states equals the job's. [`filter_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/jobs/filter_cases.ml) is the table a dispatcher and a worker both answer alike.

A job is done by whoever takes it, unless it was asked of somebody by name.

## What is required of whoever does it

[WORKER-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-CONTRACT.md) is what every worker promises, in whatever language it is written and whatever it does. Its program says which workers it runs, and each worker claims a job, says how its attempt goes and how it ended, and follows the job it holds. The work itself, reading a resource, calling a model or deciding what to annotate, is the worker's own. The one exception is a worker that makes annotations, which [commits them](https://github.com/xynolog/protocol/blob/main/contract/WORKER-CONTRACT.md#committing-annotations) as every such worker does.

[WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md) asks more, and only of a Worker service: the program that does `mark` and `yield` jobs with models and gives resources their text. It says rule by rule what that service asks a model and what it makes of the reply, so that one in another language does the same. A worker of your own is not held to it.

## How a worker is held to it

| Suite | What it runs | What it holds it to |
|---|---|---|
| [worker](https://github.com/xynolog/protocol/blob/main/conformance/worker/README.md) | A worker written on an SDK, through a driver, with a real gateway and the suite playing the dispatcher | [WORKER-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-CONTRACT.md) |
| [worker-service](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/worker_service/README.md) | A Worker service, as a process that it meets only at its boundary | [WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md) |

[Protocol's conformance README](https://github.com/xynolog/protocol/blob/main/conformance/README.md) says how a run names what it tests, and how to start it.

## Adding a kind

A new kind of job adds something a verb can be asked to do. It adds no verb, no channel and no service. It is a change to Protocol's definitions, and to the types generated from them, because everyone with a part in a job reads the same description.

The steps add a `mark` job of a new motivation, which is the usual case. Each is shown for one job that exists, **tagging**, the one that touches the most: params of its own, something added to it when it is admitted, a unit for each category, progress codes of its own, and a member of the result. [A job of another verb](#a-job-of-another-verb) says what more a new `jobType` takes.

| | Step | Where | What fails when it is left out |
|---|---|---|---|
| 1 | [State the job](#1-state-the-job-in-the-spec) | `protocol/definitions/schemas/components/schemas`, `protocol/definitions/gateway/openapi.ml`, `protocol/definitions/tables/service_telemetry/telemetry.ml` | protocol's `make validate`; `protocol/conformance/ocaml/worker_service/exported.ml` |
| 2 | [Regenerate the types](#2-regenerate-the-types) | sdk, at a Protocol pin that has the job | sdk's `make check-generated` (CI's `generated` job) |
| 3 | [State what a Worker service does with it](#3-state-what-a-worker-service-does-with-it) | `protocol/contract/WORKER-SERVICE.md`, `protocol/definitions/tables/worker/parser_cases.ml`, `protocol/conformance/ocaml/worker_service` | nothing checks that they are there; protocol's `make validate` holds the rows of a table to its schema |
| 4 | [Word it in each client](#4-word-it-in-each-client) | sdk's `typescript/react-ui/translations` | `delegate-progress-copy.test.ts`; `translations-census.test.ts` |

### 1. State the job in the spec

A job description is the spec's, so the job starts there. Protocol is written as OCaml values in [`protocol/definitions`](https://github.com/xynolog/protocol/tree/main/definitions), and protocol's `make generate` prints `specs/src/`, the two OpenAPI bundles and the conformance corpus from them. `specs/` is generated, and nobody edits it. Each schema of the gateway's document is printed from a module of [`protocol/definitions/schemas/components/schemas`](https://github.com/xynolog/protocol/tree/main/definitions/schemas/components/schemas), named by its file's stem in snake case (`Motivation.json` from `motivation.ml`), and the gateway's document from `protocol/definitions/gateway/openapi.ml`. The job takes these changes, each made in the module its file is printed from:

- [`motivation.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/motivation.ml) lists the motivation.
- A schema states what the job takes, beside the other five, as [`tagging_job_params.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/tagging_job_params.ml) does: closed, with `motivation` required and of its one value.
- [`mark_job_params.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_params.ml) gains it as a member and in its mapping, and [`protocol/definitions/gateway/openapi.ml`](https://github.com/xynolog/protocol/blob/main/definitions/gateway/openapi.ml) names it among its `components.schemas`.
- [`archivist_engines.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/archivist_engines.ml) gains the motivation under `jobs.mark`, so that a knowledge base can say which engine software does the job with.

Protocol's compiler, which `make validate` in protocol runs, holds `MarkJobParams` to `Motivation` ([`jobs_rules.ml`](https://github.com/xynolog/protocol/blob/main/compiler/lib/jobs_rules.ml)): its members are the schemas its mapping names, the mapping names one for each motivation and for nothing else, each member's `motivation` is the one value that selects it, and each member is closed. It holds the engines' motivations to the same list ([`archivist_rules.ml`](https://github.com/xynolog/protocol/blob/main/compiler/lib/archivist_rules.ml)). A step left out fails `make validate`.

What the job needs no schema of its own for:

- **A result.** Every `mark` job completes with a [`MarkJobResult`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_result.ml): its counts ([`MarkJobDone`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_done.ml)) or a decline. A count only one job has is an optional member of the counts, as tagging's `byCategory` is.
- **Progress.** Every job reports one shape, [`JobProgress`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_progress.ml), whose `message` is a code with its values and never a sentence ([`JobProgressMessage`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_progress_message.ml)). A job's last report, `complete-created`, states its motivation. A code of the job's own, as tagging's `analyzing-tags` and `creating-tag-annotations` are, is a member added to that union, and words for it in each client ([step 4](#4-word-it-in-each-client)).
- **A filter.** A worker says which `mark` jobs it takes by motivation ([`MarkJobFilter`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_filter.ml)), and the motivation there is `Motivation`.

[JOBS.md § `job:create`](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md#jobcreate) gains what is checked of the new job before it is admitted. What the dispatcher adds to a job it hands over is stated in [`job_params.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_params.ml): the job's `resourceId`, and for a tagging job `schema`, the tag schema its `schemaId` names. Something added for the new job is a property there.

The worker's telemetry is the spec's too. [`protocol/definitions/tables/service_telemetry/telemetry.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/service_telemetry/telemetry.ml) lists the values of `job.motivation` on the worker's three rows of a job, and of `detection.label` on its rows of a detection, where the label is the worker's own word for the kind (`tag`). The Worker service's suite holds the first to `MarkJobParams` (`exported.ml`).

### 2. Regenerate the types

No language's types of the protocol are written by hand. sdk's generator, [`codegen/`](https://github.com/xynolog/sdk/blob/main/codegen/README.md), writes every SDK's from the Protocol commit sdk pins:

1. In sdk, move the `protocol` submodule to the Protocol commit that has the job.
2. Run `make generate`, which rewrites every SDK's generated files from it, and commit what it writes.
3. `make check-generated`, which CI's `generated` job runs, fails on a committed file that is not what the generator writes.

[CODEGEN.md](https://github.com/xynolog/sdk/blob/main/CODEGEN.md) says what each SDK's generated code is.

In the TypeScript, the Rust, the Python and the Kotlin SDK, `mark.delegate` takes a `MarkJobParams`, so a caller can ask for the new job as soon as the types have it. No SDK method is written for a motivation.

### 3. State what a Worker service does with it

A Worker service does each kind of `mark` job, so a new kind has its rules, its cases and its file in the suite.

**The rules** are in [WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md):

- its rule under [The five kinds of mark job](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#the-five-kinds-of-mark-job), whose heading counts them: what it asks its model for, what its prompt follows, and the body of what it makes;
- its units, the grain it checkpoints at, in what [Detection](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#detection) opens with;
- its progress, as a rule of its own under [Progress](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#progress);
- and its part in whatever shared rule it changes: what its result adds, when it is declined, how it resumes.

Each rule ends with the cases that hold it. A new rule takes the next number of its letter, wherever it stands, and no rule's number changes. [Mark § Delegation](https://github.com/xynolog/protocol/blob/main/contract/flows/MARK.md#delegation) says what a caller gives, so it gains the job's params too.

**How its reply is read** is a table: [`parser_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/worker/parser_cases.ml) has, for one reply to one piece of a text, what is read of it, what is passed over, and what is refused. The tables beside it hold what every kind shares, and a new kind adds to one only where it changes the rule: where a text is cut ([`chunk_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/text/chunk_cases.ml)), how its pieces are planned ([`chunk_plan_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/worker/chunk_plan_cases.ml)), and how a failure is classed ([`failure_class_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/worker/failure_class_cases.ml)).

**The suite** has a file for each kind, as [`tagging.ml`](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/worker_service/tagging.ml) is: a job queued as the dispatcher would hand it over, the stand-in provider's answers scripted, and then every request to the provider, every batch committed, every checkpoint, every progress report and the completion, each held whole. Each prompt it holds, and the request it is sent in, is a row of [`prompt_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/worker/prompt_cases.ml) that the case names. The suite's README lists the file, with the rules it holds. What every kind does is held in files of its own, and a new kind joins those that apply to it: a job cancelled partway (`cancel.ml`), a job resumed from a checkpoint (`resume.ml`), a job that is declined or cannot be run (`declines.ml`).

### 4. Word it in each client

The wire carries no sentence, so each client has its own words for a job. `@xynolog/react-ui` words a progress report from [its `translations`](https://github.com/xynolog/sdk/tree/main/typescript/react-ui/translations), for every application that shows one with it. `delegate-progress-copy.test.ts` holds that there is one noun for every motivation the spec has, and `translations-census.test.ts` that every locale has every key.

A new progress code is a key in every locale. An application that words its jobs itself adds its own words for the motivation and the code. What a client shows a person to ask for the job with is that client's own.

### A job of another verb

A job of a verb that has none today is a new value of [`job_type.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_type.ml), and more of the spec is told apart by that value. Protocol's compiler holds each of these to it:

- [`JobCreateCommand`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_create_command.ml), the description a job is asked for with;
- [`JobFilter`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_filter.ml), by which a worker says that it takes the verb's jobs;
- [`JobResult`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_result.ml), the results of every verb together, each closed, with no member that says which it is and no required member in common with another.

The compiler holds the engines' job types to `JobType` too, so `ArchivistEngines` gains the verb under `jobs`. [JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md#jobcreate) says what resource the job is recorded under, and `budgets.ml` what its retry budget is.

A verb's job is also written into each SDK, where a motivation's is not. The claiming of the TypeScript, the Rust, the Python and the Kotlin SDK hands a worker a held job of its verb, which completes with that verb's result (`claims.ts`, `claims.rs`, `claims.py`, `Claims.kt`), and the verb's namespace has the `delegate` that asks for the job and follows it. [`protocol/definitions/tables/client/surface.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/client/surface.ml) states the method. Protocol's compiler holds its cases to the methods' parameters, and sdk's [`surface_coverage.ml`](https://github.com/xynolog/sdk/blob/main/codegen/test/surface_coverage.ml) records what each SDK lacks of it, which sdk's `make test-codegen` holds to the pinned Protocol.

The rest is the steps above.

The verb is one of the eight: the vocabulary gains a job, and no verb.

## Related

- [JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md): the job protocol, and the dispatcher's side of it
- [WORKER-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-CONTRACT.md): what every worker promises, whoever wrote it
- [WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md): what a Worker service does, rule by rule
- [Testing](TESTING.md): the suites, and what CI gates

# Adding a kind of job

A **job** is one of the protocol's [eight verbs](https://github.com/xynolog/protocol/blob/main/contract/README.md#the-eight-verbs) handed to somebody: asked for with parameters, and done by whoever takes it, a person or a program. A job description is its `jobType`, which is the verb, and the params that verb takes. Two verbs can be handed over today. A `mark` job annotates a resource for one motivation (`highlighting`, `commenting`, `assessing`, `linking` or `tagging`), and a `yield` job makes a resource.

So adding a kind of job adds something a verb can be asked to do. It adds no verb, no channel and no service. The `job:*` channels carry every job, the dispatcher queues every job, and a worker says which it takes by a filter over the same description ([JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md)). This page is the path of that change through the repositories: each step, the file it is made in, and what fails when it is left out.

It is not how to write a worker. A worker of your own that serves a job the protocol already has changes nothing here. The [`xynolog-worker` skill](https://github.com/xynolog/sdk/blob/main/skills/xynolog-worker/SKILL.md) builds one in TypeScript, in Rust and in Python, and tests hold what it shows: its TypeScript is type-checked against the built packages, and its Rust and its Python are, word for word, programs that tests run.

The steps add a `mark` job of a new motivation, which is the usual case. Each was followed through the tree for one job that exists, **tagging**, the one that touches the most: params of its own, something the dispatcher adds to it, a unit for each category, progress codes of its own, and a member of the result. [A job of another verb](#a-job-of-another-verb) says what more a new `jobType` takes.

## The path

| | Step | Where | What fails when it is left out |
|---|---|---|---|
| 1 | [State the job](#1-state-the-job-in-the-spec) | `protocol/definitions/schemas/components/schemas`, `protocol/definitions/gateway/openapi.ml`, `protocol/definitions/tables/service_telemetry/telemetry.ml` | protocol's `make validate`; `protocol/conformance/ocaml/worker_service/exported.ml` |
| 2 | [Regenerate the types](#2-regenerate-the-types) | sdk, at a Protocol pin that has the job | sdk's `make check-generated` (CI's `generated` job) |
| 3 | [Admit it](#3-admit-it-the-dispatcher) | `images/packages/rust/dispatcher-handlers/src/admission.rs` | the dispatcher's build; `protocol/conformance/ocaml/dispatcher/create.ml` |
| 4 | [Do it](#4-do-it-the-worker) | `images/packages/rust/worker-jobs/src` | the worker's build; images' `make test-rust` |
| 5 | [State how its reply is read](#5-state-how-its-reply-is-read) | `protocol/definitions/tables/worker/parser_cases.ml` | `images/packages/rust/worker-jobs/tests/parser_cases.rs`; protocol's `make validate` |
| 6 | [Hold a Worker service to it](#6-hold-a-worker-service-to-it) | `protocol/conformance/ocaml/worker_service` | `images/packages/rust/worker-jobs/tests/prompt_cases.rs` |
| 7 | [Write the rule](#7-write-the-rule) | `protocol/contract/WORKER-SERVICE.md` | nothing checks it |
| 8 | [Give it an engine](#8-give-it-an-engine) | a knowledge base's Inference document; nothing in the launcher | `TestEveryEngineJobHasAFilter`, in cli's `internal/launcher` |
| 9 | [Word it in each client](#9-word-it-in-each-client) | cli's `internal/launcher/verbs/mark.go`, sdk's `typescript/react-ui/translations` | `TestEveryMotivationHasItsNoun`; `delegate-progress-copy.test.ts`; `translations-census.test.ts` |

The numbers are the order the change reaches each part, and not the order to write it in. Xynolog works test first: step 5's cases and step 6's case are written before step 4's code, and each is seen to fail for the missing job.

## 1. State the job in the spec

A job description is the spec's, so the job starts there. Protocol is written as OCaml values in [`protocol/definitions`](https://github.com/xynolog/protocol/tree/main/definitions), and protocol's `make generate` prints `specs/src/`, the two OpenAPI bundles and the conformance corpus from them. `specs/` is generated, and nobody edits it. Each schema of the gateway's document is printed from a module of [`protocol/definitions/schemas/components/schemas`](https://github.com/xynolog/protocol/tree/main/definitions/schemas/components/schemas), named by its file's stem in snake case (`Motivation.json` from `motivation.ml`), and the gateway's document from `protocol/definitions/gateway/openapi.ml`. The job takes these changes, each made in the module its file is printed from:

- [`motivation.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/motivation.ml) lists the motivation.
- A schema states what the job takes, beside the other five, as [`tagging_job_params.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/tagging_job_params.ml) does: closed, with `motivation` required and of its one value.
- [`mark_job_params.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_params.ml) gains it as a member and in its mapping, and [`protocol/definitions/gateway/openapi.ml`](https://github.com/xynolog/protocol/blob/main/definitions/gateway/openapi.ml) names it among its `components.schemas`.
- [`archivist_engines.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/archivist_engines.ml) gains the motivation under `jobs.mark`, so that a knowledge base can say which engine software does the job with.

Protocol's compiler, which `make validate` in protocol runs, holds `MarkJobParams` to `Motivation` ([`jobs_rules.ml`](https://github.com/xynolog/protocol/blob/main/compiler/lib/jobs_rules.ml)): its members are the schemas its mapping names, the mapping names one for each motivation and for nothing else, each member's `motivation` is the one value that selects it, and each member is closed. It holds the engines' motivations to the same list ([`archivist_rules.ml`](https://github.com/xynolog/protocol/blob/main/compiler/lib/archivist_rules.ml)). A step left out fails `make validate`.

What the job needs no schema of its own for:

- **A result.** Every `mark` job completes with a [`MarkJobResult`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_result.ml): its counts ([`MarkJobDone`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_done.ml)) or a decline. A count only one job has is an optional member of the counts, as tagging's `byCategory` is.
- **Progress.** Every job reports one shape, [`JobProgress`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_progress.ml), whose `message` is a code with its values and never a sentence ([`JobProgressMessage`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_progress_message.ml)). A job's last report, `complete-created`, states its motivation. A code of the job's own, as tagging's `analyzing-tags` and `creating-tag-annotations` are, is a member added to that union, and words for it in each client ([step 9](#9-word-it-in-each-client)).
- **A filter.** A worker says which `mark` jobs it takes by motivation ([`MarkJobFilter`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/mark_job_filter.ml)), and the motivation there is `Motivation`.

What the dispatcher adds to a job it hands over is stated in [`job_params.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_params.ml): the job's `resourceId`, and for a tagging job `schema`, the tag schema its `schemaId` names. Something added for the new job is a property there.

The worker's telemetry is the spec's too. [`protocol/definitions/tables/service_telemetry/telemetry.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/service_telemetry/telemetry.ml) lists the values of `job.motivation` on the worker's three rows of a job, and of `detection.label` on its rows of a detection, where the label is the worker's own word for the kind (`tag`). The Worker service's suite holds the first to `MarkJobParams` (`exported.ml`), and the worker's tests the second to the labels its calls are counted by (`images/packages/rust/worker-jobs/tests/telemetry.rs`).

## 2. Regenerate the types

No language's types of the protocol are written by hand. sdk's generator, [`codegen/`](https://github.com/xynolog/sdk/blob/main/codegen/README.md), writes every SDK's from the Protocol commit sdk pins:

1. In sdk, move the `protocol` submodule to the Protocol commit that has the job.
2. Run `make generate`, which rewrites every SDK's generated files from it, and commit what it writes.
3. `make check-generated`, which CI's `generated` job runs, fails on a committed file that is not what the generator writes.

[CODEGEN.md](https://github.com/xynolog/sdk/blob/main/CODEGEN.md) says what each SDK's generated code is. cli and images run the same generator, the one the SDK bundle at their `sdk.lock` commit carries, with `make generate` and `make check-generated` of their own, and images' services build against that bundle. Steps 3, 4, 8 and 9 have the job's types once their `sdk.lock` moves to an SDK commit that has them.

In the TypeScript, the Rust, the Python and the Kotlin SDK, `mark.delegate` takes a `MarkJobParams`, so a caller can ask for the new job as soon as the types have it. No SDK method is written for a motivation.

## 3. Admit it: the dispatcher

`admit`, in [`images/packages/rust/dispatcher-handlers/src/admission.rs`](https://github.com/xynolog/images/blob/main/packages/rust/dispatcher-handlers/src/admission.rs), matches every member of `MarkJobParams`. A new member does not build until admission says what it checks for that job and what it adds. For a tagging job it reads the knowledge base's tag schemas, refuses a `schemaId` that names none of them, and adds the schema to the job it will hand over, so that a worker needs no registry. A job with nothing to check joins the members that add nothing.

The retry budget is Protocol's, in [`budgets.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/jobs/budgets.ml): one retry for a `mark` job, and one for each thing a `yield` job yields. A `mark` job that is tried again reads the same text and takes up where its checkpoint left it. A `yield` job asks its model again, but one whose resource is made is not tried again: a second run would be another document.

[JOBS.md § `job:create`](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md#jobcreate) states each check and its refusal, and the dispatcher's suite holds a dispatcher to them (`protocol/conformance/ocaml/dispatcher/create.ml`).

## 4. Do it: the worker

The Worker service is Rust. The program that starts it is in [`images/worker`](https://github.com/xynolog/images/tree/main/worker). What it does around a job is the crate `xynolog-worker-agent`, in [`images/packages/rust/worker-agent`](https://github.com/xynolog/images/tree/main/packages/rust/worker-agent/src), and what it does of one the crate `xynolog-worker-jobs`, in [`images/packages/rust/worker-jobs`](https://github.com/xynolog/images/tree/main/packages/rust/worker-jobs/src). Each module says at its head what it is. The ones a kind of job passes through, in `images/packages/rust`:

| Module | What it is |
|---|---|
| `worker-agent/src/agent.rs` | The service's agent at one knowledge base: signed in there, the knowledge base confirmed, and put to work over a stream of its own |
| `worker-agent/src/engine.rs` | One engine at work at a knowledge base: it claims the jobs that engine names, and does each with its model, one at a time |
| `worker-agent/src/held_job.rs` | One held job from its claim to its settle: it has the work done, and says how that ended: completed, failed or released |
| `worker-jobs/src/work.rs` | What a job's work is done with, how it ends, and where it stands while it is done |
| `worker-jobs/src/source.rs` | The text a job reads, and how a span of it is built into an annotation |
| `worker-jobs/src/mark/` | What a `mark` job does: the job handed to its kind (`mod.rs`), one walk over the text asking for one thing (`unit.rs`), and each kind's units (`passages.rs`, `linking.rs`, `tagging.rs`) |
| `worker-jobs/src/prompts.rs`, `worker-jobs/src/answer_formats.rs`, `worker-jobs/src/parsers.rs` | What a `mark` job says to its model, the element it asks a reply to be an array of, and what it reads of the reply |
| `worker-jobs/src/chunk_plan.rs` | The pieces of a text a unit asks its model about |
| `worker-jobs/src/generation/` | What a `yield` job does |
| `worker-jobs/src/failure.rs` | How a job's work fails, and the class a failure is reported in |
| `worker-jobs/src/telemetry.rs` | The worker's rows of the telemetry table for the calls a job makes |

There is no type for a kind of job, and nothing to register. A new `mark` job is these, each as tagging has it:

- **The detection.** A prompt in `prompts.rs`, the element a reply is an array of in `answer_formats.rs` and its reader in `parsers.rs`, and the job's units in a module of `mark/`, each walked a piece at a time by `unit.rs`. The cutting of pieces, the budget, the halving of a piece whose answer cannot be used and the bound on a call are shared, and a new job writes none of them. `DetectionLabel` in `telemetry.rs` gains the job's label.
- **The branch.** `Marking::done`, in `mark/mod.rs`, hands each kind to its units by the member of `MarkJobParams` the job's description is: the params as the SDK read them from the claim, one generated type for each motivation. That `match` names every member, as `motivation_of`'s does, so a kind with no branch does not build. What the dispatcher adds is read from the job's record, as the tagging branch reads the schema from `params.schema`.

A kind's units read nothing and send nothing themselves. The text is read before them (`source.rs`), what they commit, checkpoint and report goes through the held job (`work.rs`), and every kind keeps to the same few things:

- **It commits a piece at a time, and never answers annotations for someone else to write.** Each piece's annotations are committed with the cursor that piece leaves its unit at, in one step (`commit`, in `mark/mod.rs`). The commit is awaited, and the checkpoint is said only once it returns, so a cursor never states more than the record holds and a later attempt takes the unit up where it stood.
- **It builds an annotation only with `Source::annotation`.** The source knows the resource, the agent, and how a span is anchored for the resource's media type, and refuses a span that is not the text's. The body is the kind's to give, one body or a list of them, as the spec states one ([`AnnotationBodies`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/annotation_bodies.ml)). An annotation's `id` is worked out from what it is, so the same span found twice is one annotation.
- **It names its units.** A unit is the grain a job checkpoints at: the job's motivation for a job of one unit, an entity type for linking, a category for tagging. Its counts begin at the cursor the job was claimed with, so a resumed job's result is the whole text's.
- **It stops for a cancellation after the piece it is on,** answers the units it had finished, and reports nothing more.
- **It reports with `Reports::say`** (`reports.rs`), which is not awaited: a percentage and a code. What describes the whole job is said again in every report, because whoever follows a job holds only the last one.
- **It never states who asked.** Who asked for the job is the record's to say, from the job a commit cites.
- **What stops it is a `WorkError`.** Whatever error its work ends in fails the job, and a `DeterministicJobError` fails it as a failure no second attempt can mend.

A job is tested with no gateway, no dispatcher and no record: the test plays each, over the SDK's doubles (`images/packages/rust/worker-jobs/src/testing.rs`), and hands the job over by a real claim. The tests in `images/packages/rust/worker-jobs/tests/jobs/mark` give a job a model the test scripts, and hold what it asks, commits, checkpoints and reports, and how it ends: `kinds.rs` what is said of every kind, of each one, `pieces.rs` the walk over a text, `cancelling.rs` where a job stops, and a file of a kind's own, as tagging has `tagging.rs`, what only that kind does. [Testing § Running tests](TESTING.md#running-tests) is how they are run.

## 5. State how its reply is read

What a worker does to a text and to a model's reply is stated in tables every worker runs, in whatever language it is written. A new `mark` job adds its cases to [`protocol/definitions/tables/worker/parser_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/worker/parser_cases.ml): for one reply to one piece, what is read of it, what is passed over, and what is refused. Its runner, `images/packages/rust/worker-jobs/tests/parser_cases.rs`, reads a case by its `motivation` and fails on one it cannot read.

The tables beside it hold what every kind shares, and a new kind adds to one only where it changes the rule: where a text is cut ([`chunk_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/text/chunk_cases.ml)), how its pieces are planned ([`chunk_plan_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/worker/chunk_plan_cases.ml)), and how a failure is classed ([`failure_class_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/worker/failure_class_cases.ml)).

Each table is printed from its module in `protocol/definitions/tables`, at its file's path in snake case, and its rows are of the types the compiler derives from the table's schema, a module of `protocol/definitions/schemas`. So a new table is those two modules, and `make validate` holds each table to its schema.

## 6. Hold a Worker service to it

The [worker-service suite](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/worker_service/README.md) starts the service as a process and meets it only at its boundary, so its cases judge an implementation in any language. A kind of job has a file there, as [`tagging.ml`](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/worker_service/tagging.ml) is: a job queued as the dispatcher would hand it over, the stand-in provider's answers scripted, and then every request to the provider, every batch committed, every checkpoint, every progress report and the completion, each held whole.

- Each prompt the case holds, and the request it is sent in, is a row of [`tables/worker/prompt_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/worker/prompt_cases.ml) that the case names. `images/packages/rust/worker-jobs/tests/prompt_cases.rs` holds the worker's prompts, word for word, to the suite's at the Protocol commit images pins.
- The suite's README lists the file, with the rules it holds.
- The comment that heads the file names the sections of `WORKER-SERVICE.md` it is about.

What every kind does is held in files of its own, and a new kind joins those that apply to it: a job cancelled partway (`cancel.ml`), a job resumed from a checkpoint (`resume.ml`), a job that is declined or cannot be run (`declines.ml`).

## 7. Write the rule

[WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md) is what a Worker service does, rule by rule, and a Worker service in another language is written from it. A new kind of `mark` job has there:

- its rule under [The five kinds of mark job](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#the-five-kinds-of-mark-job), whose heading counts them: what it asks its model for, what its prompt follows, and the body of what it makes;
- its units, in what [Detection](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#detection) opens with;
- its progress, as a rule of its own under [Progress](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#progress);
- and its part in whatever shared rule it changes: what its result adds, when it is declined, how it resumes.

Each rule ends with the cases that hold it. A new rule takes the next number of its letter, wherever it stands, and no rule's number changes.

Three other documents say something of each kind of job: [JOBS.md § `job:create`](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md#jobcreate), what admission checks; [Mark § Delegation](https://github.com/xynolog/protocol/blob/main/contract/flows/MARK.md#delegation), the params a caller gives; and the operator's [Configuration § Inference](../operator/administration/CONFIGURATION.md#inference), each job's engine.

## 8. Give it an engine

A knowledge base's Inference document says which engine, a provider and a model, software does a job with, in its `engines`, keyed as a job is described ([Configuration § Inference](../operator/administration/CONFIGURATION.md#inference)): a `mark` job of a motivation is done with `jobs.mark.<motivation>`, and a `yield` job that makes a resource with `jobs.yield.resource`. A job with no engine there is done by no software worker, but for the `yield` job that reads a PDF for its text, which takes no model. Which principal does a job is not configured: whoever takes it, unless it was asked of somebody by name.

A Worker service reads no document of a knowledge base. The launcher writes the engines, as the Inference document states them, into two documents: the Archivist's, which answers the knowledge base's engines, and the worker's ([`WorkerConfig`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/worker/worker_config.ml)), in which each engine's `jobs` are the filters of the jobs the worker does with it. The worker takes jobs by those filters and no other.

Nothing in the launcher is written for a new motivation. The filters it writes are derived from the generated engines ([`archivistdoc.go`](https://github.com/xynolog/cli/blob/main/internal/launcher/archivistdoc.go), [`workerdoc.go`](https://github.com/xynolog/cli/blob/main/internal/launcher/workerdoc.go)), so they follow step 1's engines and step 2's generated types. `TestEveryEngineJobHasAFilter` holds that every job the engines have is given a filter that names it.

A knowledge base's software does the new job once its Inference document gives the job an engine.

## 9. Word it in each client

The wire carries no sentence, so each client has its own words for a job:

- **The launcher** calls an annotation of each motivation by a noun, in `markNouns` ([`job.go`](https://github.com/xynolog/cli/blob/main/internal/launcher/verbs/job.go)), and `TestEveryMotivationHasItsNoun` holds that table to `Motivation.json`. `xynolog mark --delegate` takes the job's params as flags, and a param no flag gives is a flag added in the same file.
- **`@xynolog/react-ui`** words a progress report from [its `translations`](https://github.com/xynolog/sdk/tree/main/typescript/react-ui/translations), for every application that shows one with it. `delegate-progress-copy.test.ts` holds that there is one noun for every motivation the spec has, and `translations-census.test.ts` that every locale has every key.

A new progress code is words in both: the launcher's `progressText` ([`job.go`](https://github.com/xynolog/cli/blob/main/internal/launcher/verbs/job.go)), and a key in every locale. What a client shows a person to ask for the job with is that client's own.

## A job of another verb

A job of a verb that has none today is a new value of [`job_type.ml`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_type.ml), and more of the spec is told apart by that value. Protocol's compiler holds each of these to it:

- [`JobCreateCommand`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_create_command.ml), the description a job is asked for with;
- [`JobFilter`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_filter.ml), by which a worker says that it takes the verb's jobs;
- [`JobResult`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/job_result.ml), the results of every verb together, each closed, with no member that says which it is and no required member in common with another.

The compiler holds the engines' job types to `JobType` too, so `ArchivistEngines` gains the verb under `jobs`. The dispatcher's admission says what resource the job is recorded under, and `budgets.ml` what its retry budget is.

A verb's job is also written into each SDK, where a motivation's is not. The claiming of the TypeScript, the Rust, the Python and the Kotlin SDK hands a worker a held job of its verb, which completes with that verb's result (`claims.ts`, `claims.rs`, `claims.py`, `Claims.kt`), and the verb's namespace has the `delegate` that asks for the job and follows it. [`protocol/definitions/tables/client/surface.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/client/surface.ml) states the method. Protocol's compiler holds its cases to the methods' parameters, and sdk's [`surface_coverage.ml`](https://github.com/xynolog/sdk/blob/main/codegen/test/surface_coverage.ml) records what each SDK lacks of it, which sdk's `make test-codegen` holds to the pinned Protocol.

The rest is the path above: the worker's processor and its branch, the suite's file, the rules, the job's engine (`spec.engines.jobs.<jobType>` in an Inference document) and each client's words.

The verb is one of the eight. A job is how a verb is done on someone's behalf, and what the job makes is what the verb makes by hand: the same events, by another author.

## Related

- [JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md): the job protocol, and the dispatcher's side of it
- [WORKER-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-CONTRACT.md): what every worker promises, whoever wrote it
- [WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md): what Xynolog's Worker service does, rule by rule
- [`images/worker`](https://github.com/xynolog/images/blob/main/worker/README.md): the service's image, and how it is run
- [Testing](TESTING.md): the suites, and what CI gates

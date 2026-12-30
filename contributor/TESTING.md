# Testing

The commands below run inside the appropriate tooling container or a provisioned CI runner;
they are not instructions to install language SDKs on the host. Each repository's `Makefile`
runs its suites that way: `make help` lists its targets.

How the test suites of the SDKs and the conformance suites are organized, configured and run, and what CI gates on.

## The SDKs' suites

Each is in [sdk](https://github.com/xynolog/sdk), and `make test-<language>` runs one language's, with its type checks, lints and format checks. Each of Protocol's shared case tables is run by a test of every SDK, or its absence there has a stated reason, which `make test-codegen` holds.

| Suite | Where | What it exercises | Needs |
|---|---|---|---|
| TypeScript | every npm workspace of `typescript/` with a `test` script | Units and in-process integration: components, hooks and SDK namespaces, over test doubles | Nothing running |
| Python | `python/sdk` (`uv run pytest`) | Its transport, sign-in and session, its client, cache and live queries, and the programs its README shows, under `mypy` and `pyright`, both strict | Python 3.12 or later and `uv` |
| Rust | the Cargo workspace of `rust/` (`cargo test --workspace`) | Its session, cache, bus and live queries, its transport, and its telemetry | The toolchain [`rust-toolchain.toml`](https://github.com/xynolog/sdk/blob/main/rust/rust-toolchain.toml) names |
| Go | `go/` | Its client, cache and live queries, its transport and sign-in, a worker's claims, and the programs its README shows | The Go toolchain its `go.mod` names |
| C# | `csharp/sdk` | The xUnit suite, an analyzer that takes part in every build, and the programs under `refusals` that must not compile | The .NET SDK its `global.json` pins |
| Kotlin | `kotlin/sdk` (`./gradlew check`) | Its transport, sign-in and session, its client, cache and live queries, its state units, a worker's claims, and the programs its README shows, in Kotlin and in Java; the tests under `src/fromJava` call it as a Java program does, and `src/refusals` holds programs that must not compile | The JDK its `.java-version` names |
| Haskell | `haskell/sdk` | JSON round trips of what the schemas allow, its state units, cache, session and issuer requests, and the programs under `test/refusals` that must not compile | The GHC its `cabal.project` names |
| OCaml | `ocaml/sdk` | Its client, cache, session and state units | The toolchain that `make test-ocaml` builds in a container |
| Swift | `swift/sdk` | Its tests, and the programs under `Refusals` that must not compile | The Swift toolchain its `.swift-version` names, in a Linux container or on macOS |

[sdk's CONTRIBUTING.md](https://github.com/xynolog/sdk/blob/main/CONTRIBUTING.md#the-sdks) says what each language's checks cover.

## The conformance suites

Protocol's black-box suites hold an implementation, in any language, to one of its contracts. They import nothing from what they check. A run names the implementations it tests in a file of its own ([the implementation manifest](https://github.com/xynolog/protocol/blob/main/conformance/README.md#implementation-manifest)), so the same cases judge any implementation of the same spec.

| Suite | What it holds | To |
|---|---|---|
| [sdk](https://github.com/xynolog/protocol/blob/main/conformance/sdk/README.md) | Every SDK, through a driver, as a client of a real gateway: one corpus of cases, on the wire and in live queries | [TRANSPORT-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/TRANSPORT-CONTRACT.md) and [CACHE-SEMANTICS.md](https://github.com/xynolog/protocol/blob/main/contract/CACHE-SEMANTICS.md) |
| [worker](https://github.com/xynolog/protocol/blob/main/conformance/worker/README.md) | A worker written on each SDK, through a driver, with the suite playing the dispatcher | [WORKER-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-CONTRACT.md) |
| [gateway](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/gateway/README.md) | A running gateway: every declared operation, every response and stream message, and hand-written protocol cases | [TRANSPORT-HTTP.md](https://github.com/xynolog/protocol/blob/main/contract/TRANSPORT-HTTP.md) and `protocol/definitions/` |
| [dispatcher](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/dispatcher/README.md) | A running dispatcher, behind a real gateway | [JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md) |
| [steward](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/steward/README.md) | The program that holds a Steward, behind a real gateway, with the suite playing the record | [STEWARD.md](https://github.com/xynolog/protocol/blob/main/contract/STEWARD.md) |
| [archivist](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/archivist/README.md) | A running Archivist, on the bus, at its HTTP surface and in the files it keeps | [ARCHIVIST.md](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md) |
| [worker-service](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/worker_service/README.md) | A running Worker service, with the suite playing the dispatcher, the record, the Smelter and the model's provider | [WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md) |
| [weaver](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/weaver/README.md) | A running Weaver, writing a real graph that the suite reads back | [WEAVER.md](https://github.com/xynolog/protocol/blob/main/contract/WEAVER.md) |
| [smelter](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/smelter/README.md) | A running Smelter, writing a real vector index that the suite reads back | [SMELTER.md](https://github.com/xynolog/protocol/blob/main/contract/SMELTER.md) |
| [librarian](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/librarian/README.md) | A running Librarian, reading the graph a real Weaver writes and the index a real Smelter writes | [LIBRARIAN.md](https://github.com/xynolog/protocol/blob/main/contract/LIBRARIAN.md) |

Each suite's README says what it checks and what it needs.

The tools: **Vitest** runs every TypeScript suite; **React Testing Library**, with the `jest-dom` and `jest-axe` matchers, tests components under jsdom; every other SDK's suite runs under its own language's test tool; and the conformance suites run under **testo**, on one OCaml harness.

## How suites are configured

There is no test orchestrator and no test environment to select. A suite's configuration is its own config file, and anything else a test needs it builds for itself: a temporary directory, a test double, a child process. No variable selects a profile.

### One shared Vitest config

[`vitest.shared.config.ts`](https://github.com/xynolog/sdk/blob/main/typescript/vitest.shared.config.ts), beside the TypeScript packages, holds what every workspace suite has in common:

- `globals: true` and the `node` environment;
- the test files, `src/**/*.test.{ts,tsx}`, excluding `node_modules` and `dist`;
- coverage: the `v8` provider; the reporters `text`, `json`, `json-summary`, `html`, `lcov` and `cobertura`; and the excludes — test files, config files, declaration files, `index.ts` barrels and generated `types.ts`.

It sets no coverage thresholds.

Each workspace's `vitest.config.*` merges it with `mergeConfig` and adds only what is local, and does not re-declare `coverage.reporter`: `mergeConfig` concatenates arrays, so a local list would run every reporter twice.

### What each workspace adds

| Workspace | Local configuration |
|---|---|
| sdk's `typescript/react-ui` | `jsdom`; [`vitest.setup.ts`](https://github.com/xynolog/sdk/blob/main/typescript/react-ui/vitest.setup.ts); the `@` → `src` alias; a coverage `include` of `src/**/*.{ts,tsx}` |
| sdk's `typescript/core` | the `@` → `src` alias; a coverage `include` of `src/**/*.ts` |
| sdk's `typescript/` `http-transport`, `observability`, `sdk` | nothing |

A coverage `include` also reports the files it matches that no test loads; without one, a report covers only the files the tests load.

react-ui's setup file adds the jest-dom and jest-axe matchers; fills jsdom's gaps (`DOMMatrix`, `scrollIntoView`, a `focus` that moves `document.activeElement`); cleans up after each test; and replaces `globalThis.fetch` with one that throws `Unit test attempted a network request: <url>`.

### Environment variables

No Vitest suite takes configuration from the shell. A test that exercises code which reads a variable sets it and restores it; a setup file sets only what production code in its process reads.

`NODE_ENV` selects nothing. Vitest sets it to `test` when it is unset; no code compares it to `test`, and the only reads in the packages' source, in react-ui's error boundaries, check for `development` to show diagnostics.

### Test doubles, not services

Workspace suites run with nothing listening. CI's package matrix starts no database, vector store or model server.

- **The SDK.** `@xynolog/sdk/testing` provides a real `XynologClient` (`createTestClient`) or `XynologSession` (`createTestSession`) over `FaultyTransport`, the scriptable in-memory transport from `@xynolog/core/testing`. An operation the test did not script throws `No response scripted for bus operation "<op>"` rather than answering with a fabricated reply. `stubGateway()` supplies gateway operations that each reject with their own name; `inMemoryContent()` stores content and throws on an unknown id. The other SDKs ship the same doubles for what is built on them: Rust's `xynolog::testing`, Python's `xynolog.testing`, Go's `xynologtest`, Kotlin's `xynolog.testing` (for Kotlin and Java tests alike), Swift's `XynologTesting`, C#'s `Xynolog.Testing`, OCaml's `Xynolog.Testing` and Haskell's `Xynolog.Testing`. Each double is given its global channels, as a wire transport is, and carries only what that transport's stream would: a frame on one of those channels, or on a resource-scoped channel while its resource is held. A helper that builds a full client gives the double the generated full-client set (`BRIDGED_CHANNELS`); a test that needs other channels, such as a worker's claim channels, passes its own list.
- **React.** `@xynolog/react-ui/test-utils` assembles those doubles into providers: `renderWithProviders` renders inside a real `XynologBrowser` whose active session runs on them.
- **Property axioms.** `@xynolog/core/testing/axioms` holds the StateUnit and liveness axiom harnesses. It needs `fast-check` 5.0.1 or later in the importing package's devDependencies.
- **An identity provider.** `@xynolog/core/testing/issuer` is an in-process OIDC issuer: signing keys, signed tokens, and the discovery and JWKS documents. It serves nothing; the consumer answers the two URLs.

### How the conformance suites are configured

Every suite is part of the harness's one program, `xynolog-conformance`, which is built and run from protocol's root. [The conformance README](https://github.com/xynolog/protocol/blob/main/conformance/README.md) says how, what a manifest holds, and what a run needs, and [the harness's](https://github.com/xynolog/protocol/blob/main/conformance/ocaml/README.md) has the options that select cases and set the workers.

Each service the harness starts gets its configuration document, held to its schema, at the path its `--config` flag names, and an environment of `PATH` and the variables that [`tables/service_environment/variables.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/service_environment/variables.ml) lists for it or its document names. The harness refuses to start a service with any other variable. Nothing else from your shell reaches it.

## Running tests

Each repository runs its own suites, in containers, from its `Makefile`; `make help` lists them:

| Repository | Its suites |
|---|---|
| [sdk](https://github.com/xynolog/sdk/blob/main/CONTRIBUTING.md#building-and-testing) | Every SDK's, each in its language's container, and with `make conformance` the sdk and worker conformance suites against every SDK's drivers |
| [protocol](https://github.com/xynolog/protocol/blob/main/conformance/README.md) | The conformance suites, against the implementations a run names |

react-ui's own guide is [TESTING.md](https://github.com/xynolog/sdk/blob/main/typescript/react-ui/docs/TESTING.md).

**`node_modules` holds native binaries for the platform that installed it** (rolldown, lightningcss). Run tests in the same image family you installed with. An install made under the Alpine image (`node:<version>-alpine`) fails under the glibc one (`node:<version>`) with a `*.linux-<arch>-gnu.node` module-not-found, and the reverse fails the other way.

## Writing tests

### Code that talks to a knowledge base

Script the transport, then observe through a real client:

```typescript
import { createTestClient } from '@xynolog/sdk/testing'

const { client, transport } = createTestClient()
transport.queueReply('browse:resources-requested', { resources: [], total: 0, offset: 0, limit: 20 })
// Hand `client` to the unit under test. An operation nobody scripted throws
// "No response scripted for bus operation ..." instead of answering.
```

`queueReply` scripts what the gateway answers; the transport's `schedule` scripts the wire (`deliver`, `drop-reply`, `delay`, `duplicate-reply`, `reject-emit`); `fail` reports a failure on the transport's `errors$`, as a transport reports a request the gateway refused. A reply that names what it answers for beside its response, as a gathered context names its resource, takes that from the request, so a test queues the response alone. A reply is held to what its schema requires, as the gateway's is: one that lacks a member fails its request, so a test scripts complete replies. For components, `renderWithProviders` from `@xynolog/react-ui/test-utils` renders inside a `XynologBrowser` on the same doubles. The patterns are in [react-ui's testing guide](../builder/react-ui/TESTING.md).

Do not mock the transport by hand. A hand-rolled mock encodes its author's model of the contract, and the contract moves:

```typescript
// Not this
vi.mock('@xynolog/http-transport', () => ({
  HttpTransport: vi.fn(() => ({ emit: vi.fn() }))
}))
```

### Components

Assert what a person can see or do, and find elements by role and accessible name rather than by test id:

```typescript
const button = screen.getByRole('button', { name: /submit/i })
expect(screen.getByText('Modal content')).toBeInTheDocument()
```

### Two Vitest traps

**Give `beforeEach` and `beforeAll` a block body.** Vitest treats a function *returned* from a setup hook as that test's teardown. `mockClear()`, `mockReset()` and `mockRestore()` return the mock itself, so a concise-arrow hook registers the mock as teardown, and the runner calls it after every test.

```typescript
// Returns the mock; Vitest calls it as teardown after each test
beforeEach(() => scrollSpy.mockClear());

// Block body returns undefined
beforeEach(() => { scrollSpy.mockClear(); });
```

This stays invisible until the mock is given a throwing implementation. Then the test's assertions pass, teardown invokes the mock, and the test fails at the error's construction site with no assertion diff.

**Import mock types by name.** `vi.MockedFunction` in a type annotation does not always resolve; `import type { MockedFunction } from 'vitest'` does.

### When a test fails oddly

| It says | What happened |
|---|---|
| `Unit test attempted a network request: <url>` | react-ui's setup file refuses every `fetch`. Build the client from `@xynolog/sdk/testing`, or through `renderWithProviders`, and script the response |
| `No response scripted for bus operation "<op>"` | The unit reached an operation the test did not script. Add `transport.queueReply('<op>', <response>)` |
| ``a payload on <channel> is not that channel's: it has no `<member>` `` | The reply the test scripted lacks a member its schema requires. Complete it: the schema is the channel's, in `protocol/definitions/schemas/components/schemas` |
| ``a payload on <channel> is not that channel's: its `<member>` is malformed`` | The reply the test scripted holds a member its schema does not allow: text where it states a list, a fraction where it states an integer, a value its enumeration does not list, an id not of its pattern, a number below its least, or a member a closed object does not name. Write it as the schema states it |
| A global such as `describe` is not defined | The workspace's config does not merge the shared one, which sets `globals: true` |

`transport.requestLog` lists every request a `FaultyTransport` saw, in order, with the action its schedule applied.

## Coverage

A repository that measures coverage measures its own code's and reports it to Codecov, under the flags its Codecov configuration names. No vitest config sets a threshold, so a coverage run fails exactly when the suite does.

`npm run test:coverage` writes a workspace's `coverage/` directory: `lcov.info`, `coverage-summary.json`, `cobertura-coverage.xml`, and an HTML report at `coverage/index.html`.

## Continuous integration

Each repository's `.github/workflows/ci.yml` runs on every pull request and on pushes to `main`, and in the merge queue where `main` has one. Its last job, `CI Gate`, waits for every other job, and a census holds that list to the workflow's jobs; it fails when any of them failed or was cancelled, and a job skipped by its own condition passes. `CI Gate` is the check the org's ruleset requires.

Where `main` has a merge queue, a pull request is merged through it, not by bringing it up to date with `main`. The queue makes a commit of `main` and every pull request queued ahead, runs `ci.yml` on it, and merges when `CI Gate` passes there; a pull request whose run fails leaves the queue, and `main` is unchanged.

Locally, run the suite for the code you changed. CI runs the whole matrix.

## Related

- [react-ui testing](https://github.com/xynolog/sdk/blob/main/typescript/react-ui/docs/TESTING.md): its own guide
- [The conformance suites](https://github.com/xynolog/protocol/blob/main/conformance/README.md): what they are and how the harness works
- [Testing with the SDK's doubles](../builder/react-ui/TESTING.md): for anyone building on the SDK

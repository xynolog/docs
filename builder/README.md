# Building with the Xynos Logos SDK

> ⚠️ **Alpha.** API and package surface are not yet stable; breaking changes between 0.x releases are expected.

For people, and AI agents, writing software that works with a Xynos Logos knowledge base: a web, desktop or mobile application, an ingestion or enrichment pipeline, a service, an agent.

## Choose your language

There is one Xynos Logos SDK, in nine languages: TypeScript, Python, Rust, Go, Kotlin, C#, Swift, Haskell and OCaml. An application built on any of them works with any knowledge base. Each generates its wire types from [Protocol](https://github.com/xynolog/protocol/blob/main/README.md)'s definitions, runs the same language-neutral case tables and conformance suites, and carries the same version as the other eight. The eight verbs are the same eight namespaces of a client in each, so code reads alike in every language, and a program in one works beside a worker or an agent written in another. [CONTRACTS.md](https://github.com/xynolog/sdk/blob/main/CONTRACTS.md) counts every contract Protocol states and how many of its items each SDK declares.

Java programs use the Kotlin SDK. The guides' examples are in TypeScript, and each SDK's README shows the same calls in its own language.

### TypeScript

[`@xynolog/sdk`](https://github.com/xynolog/sdk/blob/main/typescript/sdk/README.md) is what the guides are written in.

```bash
npm install @xynolog/sdk
```

### Rust

The [`xynolog` crate](https://github.com/xynolog/sdk/blob/main/rust/sdk/README.md) maps each TypeScript shape in these docs to its Rust form. [`xynolog-http-transport`](https://github.com/xynolog/sdk/blob/main/rust/http-transport/README.md) has the sessions and signing in.

```bash
cargo add xynolog
cargo add xynolog-http-transport --features sign-in    # the transport over a gateway
```

### Python

The [`xynolog` package](https://github.com/xynolog/sdk/blob/main/python/sdk/README.md) runs on asyncio, and is checked by `mypy` and `pyright`, both strict. It has the client, live queries, sessions, the state units, and a registry of several knowledge bases with a person's sign-in by a page redirect.

```bash
pip install xynolog
```

### Go

The [Go SDK](https://github.com/xynolog/sdk/blob/main/go/README.md) reads over time with iterators and is stopped by a context. It has the client, live queries, sessions, the state units, a worker's claims, the annotation readers and builders, and a registry of several knowledge bases with a person's sign-in by a page redirect.

```bash
go get github.com/xynolog/sdk/go
```

### Kotlin and Java

The [Kotlin SDK](https://github.com/xynolog/sdk/blob/main/kotlin/sdk/README.md) has `suspend` functions and `Flow`s in Kotlin, and in Java a `CompletableFuture` for each and a `Flow.Publisher` for each stream. It has the client, live queries, sessions, the state units, a worker's claims, the annotation readers and builders, and a registry of several knowledge bases with a person's sign-in by a page redirect.

[Its README](https://github.com/xynolog/sdk/blob/main/kotlin/sdk/README.md#install) says how to install it.

### C# and .NET

The [C# SDK](https://github.com/xynolog/sdk/blob/main/csharp/sdk/README.md) uses tasks and async enumerables. Its README has runnable examples for delegation, workers, and live queries.

It is not on NuGet yet. Take the package from a [release of the SDK](https://github.com/xynolog/sdk/releases/latest): the archive `xynolog-sdk-artifacts-v<version>.tar.gz` has it at `csharp/Xynolog.<version>.nupkg`. Name the folder you put it in as a package source, then add the package to your project:

```sh
dotnet nuget add source /path/to/that/folder --name xynolog
dotnet add package Xynolog --version <version>
```

### Swift

The [Swift SDK](https://github.com/xynolog/sdk/blob/main/swift/sdk/README.md) uses async functions and sequences in Apple apps and Linux services. Its README shows device sign-in, resource reads, delegation, and live queries.

It is not in the Swift Package Index yet. Take the package from a [release of the SDK](https://github.com/xynolog/sdk/releases/latest): the archive `xynolog-sdk-artifacts-v<version>.tar.gz` has it at `swift/sdk-swift-<version>.zip`. Unzip that, and add the folder `sdk-swift` it holds to your `Package.swift`:

```swift
.package(path: "/path/to/sdk-swift")
```

[Its README](https://github.com/xynolog/sdk/blob/main/swift/sdk/README.md#install) has the product to depend on, and the steps in Xcode.

### Haskell

The [Haskell SDK](https://github.com/xynolog/sdk/blob/main/haskell/sdk/README.md) uses `IO`, STM observations and scoped `streaming` readers. Its README covers sign-in, kept sessions, live queries and persistence, typed delegation, [claims and held jobs](https://github.com/xynolog/sdk/blob/main/haskell/sdk/README.md#running-a-worker), the state units, and a registry of knowledge bases.

It is not on Hackage yet. Take the package from a [release of the SDK](https://github.com/xynolog/sdk/releases/latest): the archive `xynolog-sdk-artifacts-v<version>.tar.gz` has it at `haskell/xynolog-<version>.tar.gz`. Name that file beside your own package in `cabal.project`, and add `xynolog` to your package's `build-depends`:

```cabal
packages: .
          /path/to/xynolog-<version>.tar.gz
```

### OCaml

The [OCaml SDK](https://github.com/xynolog/sdk/blob/main/ocaml/sdk/README.md) is for Eio programs. It is not in opam's repository yet, and opam installs it from a release of the SDK. The [OCaml builder guide](./OCAML.md#install) has the command, and how the client fits into an application.

## Where to start

**Go to the [Developer Guide](./DEVELOPER-GUIDE.md) next.** It is the way in: short recipes in the order you will need them. You connect, read, ingest a document, enrich it, gather context around it, generate from it, react to what other participants do, and test what you built.

The client needs a knowledge base to talk to: the address of its gateway, and a way to sign in to it. [Signing in](./SIGN-IN.md) has each way.

**What every SDK speaks is [the protocol](https://github.com/xynolog/protocol/blob/main/contract/README.md):** the eight verbs, the event bus they travel over, and the contract each SDK is held to, stated independently of any language.

## What you are building on

- **One wire, eight verbs.** Everything a participant does travels over one event bus, as one of eight verbs: four that write (**yield · mark · bind · frame**), three that read (**browse · match · gather**), and one that directs attention (**beckon**). They are the client's namespaces in every SDK.
- **The SDK is the boundary.** Your code never calls the gateway's HTTP API directly. Something the SDK lacks is a gap to raise, not a reason to reach around it.
- **One contract.** Every SDK has the same namespaces and methods, and is held to one [conformance suite](https://github.com/xynolog/protocol/blob/main/conformance/sdk/README.md) against a real gateway. What you learn in one carries to the others.
- **People and AI agents are the same kind of participant.** They use the same client and the same verbs, and every annotation records who made it.
- **Data is live.** A read is a query that stays current as others write. Work a model does is a job you start and watch.

The [Introduction](./INTRODUCTION.md) explains these ideas. [Architecture](../architecture/README.md) is how the pieces fit together.

## Where the SDK goes

The SDK is a library, not a service. It runs no process of its own: you give a client a transport and somewhere to keep its session, and it lives inside whatever you are building.

- **A web app.** The TypeScript SDK in the page, with the session in the browser's storage. [`@xynolog/react-ui`](https://github.com/xynolog/sdk/blob/main/typescript/react-ui/README.md) adds the resource viewer and the annotation components.
- **A desktop app.** The TypeScript SDK in a webview, or the Rust or Swift SDK in a native app. A person signs in in their own browser and is sent back to the app.
- **A mobile app.** The same shape as a desktop app. Nothing in the SDK assumes a browser or a server around it, and where a session is kept is an interface, so the app keeps it in the platform's own secure store.
- **An ingestion or enrichment pipeline.** A script or a scheduled job, in any of the SDKs' languages. It signs in once, yields documents, and annotates them itself or has a model do it with `mark.delegate` and follows the job.
- **A service.** A long-running process that hears what happens in the knowledge base as it happens, and acts on it. It signs in with an account of its own. The [worker conformance suite](https://github.com/xynolog/protocol/blob/main/conformance/worker/README.md) drives a Java worker built with the Kotlin SDK. For .NET, see [Running a worker](https://github.com/xynolog/sdk/blob/main/csharp/sdk/README.md#running-a-worker).
- **A command-line program.** The Go SDK in a single binary. It can build its session over the [sign-in store](./SIGN-IN.md#the-sign-in-store), so a person whose sign-in is kept there approves nothing more.
- **An agent.** The same client a person's application uses. The [agent skills](./skills/README.md) are ready-made definitions for AI coding assistants, one per task.

How a program signs in follows from which of these it is, and no password passes through your code in any of them. [Signing in](./SIGN-IN.md) has each way side by side, and each SDK's README shows the forms it has.

## The docs

Read in this order. Most people need only the first three.

| Doc | What it is for |
|---|---|
| [Introduction](./INTRODUCTION.md) | The ideas, once: one wire, annotations as data, AI work as jobs, live data, and where your code sits |
| **[Developer Guide](./DEVELOPER-GUIDE.md)** | **How to build: the recipes, with the exact lines** |
| [Signing in](./SIGN-IN.md) | Each way a program signs in, by who is signing in, in TypeScript, Python, Rust, Go, Kotlin, C#, Swift, Haskell, and OCaml |
| [Usage](./Usage.md) | The reference: every method of every namespace, its options, what it returns, and the errors |
| [Reactive model](./REACTIVE-MODEL.md) | The return shapes the SDKs share and why each method uses its shape |
| [State units](./STATE-UNITS.md) | The pattern for coordinated page and flow state in an application |
| [Cache semantics](https://github.com/xynolog/protocol/blob/main/contract/CACHE-SEMANTICS.md) | The numbered contract every SDK's live queries are held to |

## Agent skills

[`skills/`](./skills/README.md) holds one ready-made definition per task for an AI coding assistant: ingesting, annotating, linking, and the layers a knowledge base is built in. A person and an agent use the same client and the same verbs, so nothing in these docs is for one and not the other. The Introduction's [Could your coding agent just build this?](./INTRODUCTION.md#could-your-coding-agent-just-build-this) is addressed to agents and the people directing them.

## Other readers

Writing an SDK or a service of your own, and holding it to Protocol, is in [Implementer](../README.md#implementer). Changing Protocol, the SDK or these docs is in the [contributor docs](../contributor/README.md).

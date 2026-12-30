# Package Architecture

The SDK's packages, in each of its nine languages, and what each depends on. All are in [sdk](https://github.com/xynolog/sdk), and a release has all of them at the same version.

No language's packages depend on another's. What they share is [`protocol/definitions/`](https://github.com/xynolog/protocol/tree/main/definitions). [One generator](https://github.com/xynolog/sdk/blob/main/CODEGEN.md) writes each language's types and tables from it. What it writes is committed, `make check-generated` holds it to the generator, and no package's build runs a generator.

## The npm packages

The npm packages are what a TypeScript application reaches a knowledge base with. They are organized in layers from low-level primitives up, and an application sits on top.

```mermaid
graph BT
    %% Layer 4: Application
    app["an application"]

    %% Layer 3: What an application is built from
    react["@xynolog/react-ui<br/><i>React components & hooks</i>"]

    %% Layer 2: SDK
    sdk["@xynolog/sdk<br/><i>XynologClient + namespaces + session<br/>state units, cache</i>"]

    %% Layer 1: Wire
    api["@xynolog/http-transport<br/><i>HttpTransport, HttpContentTransport</i>"]

    %% Layer 0: Foundation
    core["@xynolog/core<br/><i>OpenAPI types, typed ids,<br/>bus protocol</i>"]
    obs["@xynolog/observability<br/><i>OTel helpers</i>"]

    app --> react
    app --> sdk
    app --> api
    app --> core

    react --> sdk
    react --> api
    react --> core

    sdk --> api
    sdk --> obs
    sdk --> core

    api --> obs
    api --> core

    obs --> core

    classDef layer0 fill:#e1f5fe,stroke:#01579b,stroke-width:3px
    classDef layer1 fill:#f3e5f5,stroke:#4a148c,stroke-width:2px
    classDef layer2 fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef layer3 fill:#ffe0b2,stroke:#e65100,stroke-width:3px
    classDef layer4 fill:#e8f5e9,stroke:#1b5e20,stroke-width:3px

    class core,obs layer0
    class api layer1
    class sdk layer2
    class react layer3
    class app layer4
```

Each edge from a package is an entry in that package's `package.json` `dependencies`. The application's are the packages it can build on.

## The Rust crates

```mermaid
graph BT
    app["an application"]

    rhttp["xynolog-http-transport<br/><i>The transport over a gateway, sign-in</i>"]
    rtel["xynolog-telemetry<br/><i>Spans and counts, no exporter</i>"]
    rsdk["xynolog<br/><i>The client, sessions, state units</i>"]

    app --> rhttp
    app --> rsdk

    rhttp --> rtel
    rhttp --> rsdk
    rtel --> rsdk

    classDef app fill:#e8f5e9,stroke:#1b5e20,stroke-width:3px
    classDef published fill:#e1f5fe,stroke:#01579b,stroke-width:3px

    class app app
    class rhttp,rtel,rsdk published
```

Three crates are published to crates.io. `xynolog` links no HTTP library: a program that reaches a gateway takes `xynolog-http-transport` too. Two more in the same workspace are published nowhere: `xynolog-protocol-data`, the tests' reader of Protocol's tables, and `xynolog-conformance-drivers`, the programs the conformance suites drive the Rust SDK through.

## The Python distribution

`python/sdk` is one distribution, `xynolog`: the client, its transport over a gateway, sign-in, and telemetry with no exporter, which Rust keeps in three crates. It depends on `httpx`, `pydantic`, `cryptography` and `opentelemetry-api`.

## The Go module

The Go SDK is one module, `github.com/xynolog/sdk/go`, in [`go/`](https://github.com/xynolog/sdk/blob/main/go/README.md), package `xynolog`: the client, its transport over a gateway, sign-in, a registry of knowledge bases (package `registry`), the state units (package `state`) and the doubles a test is built on (package `xynologtest`). It depends on `google/uuid`, the OpenTelemetry API and `golang.org/x/text`. It is published by a tag of sdk named `go/v<version>`.

`go/conformance` is a module of its own, `github.com/xynolog/sdk/go/conformance`: the three programs the conformance suites drive the Go SDK through (wire, live and worker), and the only Go code that takes an OpenTelemetry exporter.

## The NuGet package

`csharp/sdk` is the C# SDK, one package, `Xynolog`, for .NET. It has no runtime package dependencies.

## The Kotlin artifact

`kotlin/sdk` is the Kotlin SDK, one artifact for Kotlin and Java programs, `org.xynolog:xynolog`, package `xynolog` and those beneath it: the client, its transport over a gateway (`xynolog.http`), sign-in, the state units (`xynolog.state`), a worker's claims (`xynolog.jobs`) and the doubles a test is built on (`xynolog.testing`). It depends on `kotlinx.coroutines`, `kotlinx.serialization`, OkHttp and the OpenTelemetry API.

Its `conformance` source set is the three programs the conformance suites drive the Kotlin SDK through (wire, live and worker), and the only Kotlin that takes an OpenTelemetry exporter.

## The Swift package

`swift/sdk` is the Swift SDK for Apple apps and Linux services, a SwiftPM package that a release writes to a repository of its own, `xynolog/sdk-swift`. The `Xynolog` library includes the client and its HTTP transport, live queries, sign-in and the registry, state units, and worker claims. `XynologTesting` is a separate product with scripted transports and sessions, shared storage, and fault and delivery assertions. An instrumented driver for Linux serves the wire, live and worker conformance suites. The package depends on `swift-crypto`, `swift-nio`, `async-http-client` and the OpenTelemetry API.

## The Haskell package

`haskell/sdk` is one Cabal package, `xynolog`. Its public library re-exports the modules an application uses from an internal library that no other package can reach. The doubles a test is built on are in `Xynolog.Testing`.

## The OCaml package

`ocaml/sdk` is one opam package, `xynolog`, for Eio programs. The doubles a test is built on are in `Xynolog.Testing`.

## Architectural principles

1. **Strict API boundary.** An application holds no service's code: every interaction with a knowledge base goes through the SDK.

2. **Layered dependencies.** A package depends only on packages in lower layers. No circular dependencies.

3. **The spec is the boundary between languages.** No package of one language depends on a package of another. What they agree on is in `protocol/definitions/`, and each language's types are generated from it.

4. **Platform independence.** The npm packages work in both a browser and Node.js. Where one has a Node-only part it is a subpath of its own (`@xynolog/observability/node`).

## See also

- **[Choose your language](../builder/README.md#choose-your-language)** — how each SDK is installed, and what it has.
- **[How the SDK's packages depend on each other](../contributor/DEPENDENCIES.md#how-the-sdks-packages-depend-on-each-other)** — how the npm packages name each other, in source and once published.

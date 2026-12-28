# Package Architecture

Xynolog's packages live in several repositories: the SDKs, in nine languages, in [sdk](https://github.com/xynolog/sdk); the Rust crates the services are built from in [images](https://github.com/xynolog/images); and the launcher's Go module in [cli](https://github.com/xynolog/cli). No language's packages depend on another's. All are built against [`protocol/definitions/`](https://github.com/xynolog/protocol/tree/main/definitions), the protocol each implements from its side.

## The npm packages

The npm packages are the client side: what a TypeScript application reaches a knowledge base with. They are organized in layers from low-level primitives up, and an application sits on top. No service is built from them.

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
    gateway["images/gateway<br/><i>xynolog-gateway</i>"]
    dispatcher["images/dispatcher<br/><i>xynolog-dispatcher</i>"]

    rcore["xynolog-core<br/><i>What the Rust services share</i>"]
    robs["xynolog-observability<br/><i>Telemetry export, log lines</i>"]
    rserve["xynolog-http-service<br/><i>Serving HTTP, verifying the issuer's tokens</i>"]
    rhttp["xynolog-http-transport<br/><i>The transport over a gateway, sign-in</i>"]
    rtel["xynolog-telemetry<br/><i>Spans and counts, no exporter</i>"]
    rsdk["xynolog<br/><i>The Rust SDK</i>"]
    codegen["xynolog-codegen<br/><i>Build-time generation from protocol/definitions/</i>"]

    gateway --> rcore
    gateway --> robs
    gateway --> rserve
    gateway --> rhttp
    gateway --> rtel
    gateway --> rsdk
    dispatcher --> rcore
    dispatcher --> robs
    dispatcher --> rhttp
    dispatcher --> rtel
    dispatcher --> rsdk

    rcore --> robs
    rcore --> rsdk
    robs --> rtel
    robs --> rsdk
    rhttp --> rtel
    rhttp --> rsdk
    rtel --> rsdk

    rsdk -.->|build| codegen
    rcore -.->|build| codegen

    classDef app fill:#e8f5e9,stroke:#1b5e20,stroke-width:3px
    classDef internal fill:#fff3e0,stroke:#e65100,stroke-width:2px
    classDef published fill:#e1f5fe,stroke:#01579b,stroke-width:3px

    class gateway,dispatcher app
    class rcore,robs,rserve internal
    class rhttp,rtel,rsdk,codegen published
```

Four crates are published to crates.io: `xynolog`, `xynolog-http-transport`, `xynolog-telemetry` and `xynolog-codegen`. `xynolog-core`, `xynolog-observability` and `xynolog-http-service` are the services' own, and so are `xynolog-service`, what a service of a knowledge base does beside the Archivist; `xynolog-logging`, a service's log lines; `xynolog-service-account`, a service's own account at its knowledge base's issuer, where the service proves it with a secret; `xynolog-supervisor`, the program each image runs its service under when the launcher asks it to; `xynolog-vectors`, the vector index and the embedding providers, each behind one interface; `xynolog-vectors-drivers`, each vendor's driver of them; `xynolog-graph`, the graph, behind one interface; `xynolog-graph-drivers`, its stores in a Neo4j and in a JanusGraph; `xynolog-bolt`, Neo4j's Bolt protocol, which the first of those stores speaks; `xynolog-text`, where a text is cut and about how many tokens it is; `xynolog-inference`, what a service asks of a model, with no provider in it; and `xynolog-inference-drivers`, each provider's driver of it. The dispatcher also has three crates of its own beside its binary, for its handlers, for its JetStream queue, and for the Steward, which asks for the jobs that rules call for. The Archivist has two as well, for its record and its staging drivers. The Weaver has one, for what it does as it follows the record. The Librarian has one, for what it answers, worked out from the graph, the vector index, the record and a model, each behind its interface; its binary takes the drivers of each. The Worker has six: what it does of a job; how a PDF becomes a text; its reader of PDFs, its OCR engine and its maker of PDFs, which run a program each, `xynolog-pdfium`, `tesseract` and `typst`; and how such a program is run, for one document and within a time and a memory. Its binary takes every provider's driver. `xynolog-pdfium` is a program of this workspace, which the image carries. It alone is linked against PDFium, as a shared library, through `pdfium-render`, a binding of it. The Smelter has one, for what it does as it follows the record.

## The Python distribution

In sdk, `python/sdk` is one distribution, `xynolog`: the client, its transport over a gateway, sign-in, and telemetry with no exporter, which Rust keeps in four crates. It depends on `httpx`, `pydantic` and `opentelemetry-api`, and on nothing else of Xynolog's. What it holds of `protocol/definitions/` is generated, committed and held by drift gates.

## The Go modules

The Go SDK is one module, `github.com/xynolog/sdk/go`, in [sdk's `go/`](https://github.com/xynolog/sdk/blob/main/go/README.md), package `xynolog`: the client, its transport over a gateway, sign-in, the state units (package `state`) and the doubles a test is built on (package `xynologtest`). It depends on `oapi-codegen`'s runtime, `google/uuid`, the OpenTelemetry API and `golang.org/x/text`, and on nothing else of Xynolog's. What it holds of `protocol/definitions/` is generated, committed and held by drift gates. It is published by a tag of sdk named `go/v<version>`.

`go/conformance` is a module of its own, `github.com/xynolog/sdk/go/conformance`: the three programs the conformance suite drives Go's SDK through (wire, live and worker), and the only Go code that takes an OpenTelemetry exporter.

The launcher is the module `github.com/xynolog/cli`, in [cli](https://github.com/xynolog/cli): the `xynolog` binary that starts and stops a stack, signs a person in, and speaks the eight verbs at a terminal. `cmd/xynolog` is the program's `main` and the tests that build it and drive it. [`internal/launcher`](https://github.com/xynolog/cli/blob/main/internal/launcher/README.md) is the engine (`init`, `start`, `stop`, `status`, codespaces, identity and custody), `stack` reads a knowledge base's project file and its stack's documents, `provenance` decides whether an image is one a release built, `images` reads what a service image declares about itself, and `verbs` is the eight verbs on the command line and over MCP, on the Go SDK; `harness` and `fakert` are what its tests are built on. Beside the Go SDK, which it requires at a published version, it depends on the MCP Go SDK, `nats-server`, `jsonschema`, `sigstore-go`, `yaml` and `golang.org/x`. It is built for each platform and released as an archive and through Homebrew.

## The Gradle build

In sdk, `kotlin/sdk` is the Kotlin SDK, one artifact for Kotlin and Java programs, package `xynolog` and those beneath it: the client, its transport over a gateway (`xynolog.http`), sign-in, the state units (`xynolog.state`), a worker's claims (`xynolog.jobs`) and the doubles a test is built on (`xynolog.testing`). It depends on `kotlinx.coroutines`, `kotlinx.serialization` and the OpenTelemetry API, and on nothing else of Xynolog's. What it holds of `protocol/specs/` its own build generates from the JSON there before every compile, and nothing generated is committed. It is published nowhere yet.

Its `conformance` source set is the three programs the conformance suite drives the Kotlin SDK through (wire, live and worker), and the only Kotlin that takes an OpenTelemetry exporter.

In sdk, `swift/sdk` is the Swift SDK for Apple apps and Linux services.
The `Xynolog` library includes the client and its HTTP transport, live queries,
sign-in and the registry, state units, and worker claims. The SwiftPM build
plugin generates its wire models and tables from the JSON in `protocol/specs/`.
`XynologTesting` is a separate product with scripted transports and sessions,
shared storage, and fault and delivery assertions. The instrumented Linux
driver serves the wire, live, and worker conformance suites.

## What each service image runs

| Image | Runs | From |
|---|---|---|
| `xynolog-worker` | `/usr/local/bin/xynolog-worker --config /etc/xynolog/worker.json`, a Rust binary | `images/worker` |
| `xynolog-gateway` | a Rust binary | `images/gateway` |
| `xynolog-archivist` | a Rust binary | `images/archivist` |
| `xynolog-dispatcher` | a Rust binary | `images/dispatcher` |
| `xynolog-smelter` | `/usr/local/bin/xynolog-smelter --config /etc/xynolog/smelter.json`, a Rust binary | `images/smelter` |
| `xynolog-weaver` | `/usr/local/bin/xynolog-weaver --config /etc/xynolog/weaver.json`, a Rust binary | `images/weaver` |
| `xynolog-librarian` | `/usr/local/bin/xynolog-librarian --config /etc/xynolog/librarian.json`, a Rust binary | `images/librarian` |

## Architectural principles

1. **One composition root per process.** Each service's entry point builds what that process needs and nothing else.

2. **Strict API boundary.** An application holds no service's code: every interaction with a knowledge base goes through the SDK over `HttpTransport`.

3. **Layered dependencies.** A package depends only on packages in lower layers. No circular dependencies.

4. **The spec is the boundary between languages.** No package of one language depends on a package of another: not a crate, an npm package, a Python project, a Go module or the Gradle build. What they agree on is in `protocol/definitions/`, and each side generates its types from it.

5. **Platform independence.** The npm packages work in both a browser and Node.js. Where one has a Node-only part it is a subpath of its own (`@xynolog/observability/node`).

## See also

- **[KNOWLEDGE-SYSTEM.md](KNOWLEDGE-SYSTEM.md)** — the seven KB actors, and the service each runs in.
- **[CONTAINER-TOPOLOGY.md](../operator/CONTAINER-TOPOLOGY.md)** — how the service images fit together in a running stack.

# Xynos Logos documentation

**One protocol for knowledge work: any app, any worker, over a record you own.**

The name Xynos Logos draws on Heraclitus’ [Fragment B2](https://tecabml.contentdm.oclc.org/digital/collection/plutei/id/963998), where the *logos* is common even as people live as if they had private understanding. The project carries that idea into knowledge work: people and AI agents build a shared, source-grounded record together.

Xynos Logos is a protocol for knowledge bases that people and AI agents build together, and an SDK
for building on them. In code, commands, package names and API symbols, the compact form remains
`xynolog`. It is three things:

- **[Protocol](https://github.com/xynolog/protocol/blob/main/README.md)** says what everyone in a knowledge base can rely on: the eight verbs,
  the event bus they travel over, the record they leave, and what each service, SDK and worker is
  held to.
- **[The SDK, in nine languages](builder/README.md)** is what applications, scripts, agents and
  workers are built on: TypeScript, Python, Rust, Go, Kotlin, C#, Swift, Haskell and OCaml. Each
  language's wire types are generated from Protocol, and all nine share one version.
- **[The conformance suites](https://github.com/xynolog/protocol/blob/main/conformance/README.md)** hold an implementation to Protocol, whatever language it is
  written in: an SDK, a worker, or any of the services behind the bus.

What a knowledge base holds is files you own. It is a git repository: your sources, and the record
of everything done with them as JSON lines and W3C Web Annotations, readable with no Xynos Logos
running. See [Your knowledge base is files you own](FILES-YOU-OWN.md).

The docs are organized by who is reading. A reader may be a person or an AI agent: nothing here is
written for one and not the other.

| You are | You want to | Start here |
|---|---|---|
| A **builder** | Build an application, a script, an agent or a worker on the SDK, in any of nine languages | [builder/](builder/README.md) |
| An **implementer** | Write an SDK, a gateway or another service of your own, and hold it to Protocol | [Implementer](#implementer) |
| A **contributor** | Change Protocol, the SDK or these docs | [contributor/](contributor/README.md) |

**[architecture/](architecture/README.md)** is for every reader: the actor model, how people reach
the bus, anchoring, media types, and the SDK's packages.

## Builder

You write code against a knowledge base, in TypeScript, Python, Rust, Go, Kotlin, Java, C#, Swift, Haskell or OCaml. You need the address of its gateway and a way to sign in.

- [Building with the Xynos Logos SDK](builder/README.md): install, where the SDK goes, the guides, the reference
- [Developer Guide](builder/DEVELOPER-GUIDE.md): the recipes, in the order you will need them
- [Embedding the React components](https://github.com/xynolog/sdk/blob/main/typescript/react-ui/README.md)
- [Agent skills](builder/skills/README.md), one ready-made definition per task

## Implementer

You write a part of Xynos Logos yourself, in any language. Protocol says what it must do, and a conformance suite says whether it does.

- [Implement the protocol](https://github.com/xynolog/protocol/blob/main/README.md#implement-the-protocol): the steps, from the contract to the suites
- [The contract](https://github.com/xynolog/protocol/blob/main/contract/README.md): the verbs, the bus, and a document for each part
- [Kinds of job](contributor/KINDS-OF-JOB.md): what can be handed to a worker, and what is required of one

### Run a conformance suite

A suite runs what you built and checks what it does. It reads none of your code, so it doesn't matter what that is written in.

1. Find [the suite for what you built](contributor/TESTING.md#the-conformance-suites). Its README says what it checks and what it needs.
2. Write a manifest that says how your program is started: [Implementation manifest](https://github.com/xynolog/protocol/blob/main/conformance/README.md#implementation-manifest) has the format, an example to begin from, and the commands that build the suites and run one.
3. Have ready what a run needs beside your program: [Runtime requirements](https://github.com/xynolog/protocol/blob/main/conformance/README.md#runtime-requirements).

An SDK or a worker library is run through a driver, a small program you write: see [the SDK suite's driver protocol](https://github.com/xynolog/protocol/blob/main/conformance/sdk/README.md#the-driver-protocol) and [the worker driver](https://github.com/xynolog/protocol/blob/main/conformance/worker/README.md#the-worker-driver).

## Contributor

You change Protocol, the SDK or these docs.

- [CONTRIBUTING.md](https://github.com/xynolog/.github/blob/main/CONTRIBUTING.md): the branch and pull-request workflow
- [Orientation](contributor/README.md): where the code lives. Then [testing](contributor/TESTING.md), [kinds of job](contributor/KINDS-OF-JOB.md), [dependencies](contributor/DEPENDENCIES.md) and [documentation](contributor/DOCUMENTATION.md)
- [Architecture](architecture/README.md): the actor model, anchoring, media types, the SDK's packages

# Xynolog documentation

**One protocol for knowledge work: any app, any worker, any host, over a record you own.**

Xynolog is a portable knowledge layer: knowledge bases that people and AI agents build together,
served by a self-hostable stack. Applications in nine languages plug into it. Three things shape
it:

- **Your knowledge base is files you own.** It is a git repository: your sources, and the record
  of everything done with them as JSON lines and W3C Web Annotations, readable with no Xynolog
  running. See [Your knowledge base is files you own](FILES-YOU-OWN.md).
- **One stack, from a laptop to an organization.** `xynolog start` runs on your machine the same
  images a hosted machine or your own platform runs, over the same repository. See
  [Deploying Xynolog](operator/administration/DEPLOYMENT.md).
- **One protocol, nine languages.** Build an application in TypeScript, Python, Rust, Go, Kotlin,
  C#, Swift, Haskell or OCaml, and it plugs into any knowledge base, wherever it runs. Each SDK's
  wire types are generated from one protocol, every SDK is held to its conformance suites, and
  all nine share one version. See [Choose your language](builder/README.md#choose-your-language).

The docs are organized by who is reading. Find yourself below. A reader may
be a person or an AI agent: nothing here is written for one and not the other.

| You are | You want to | Start here |
|---|---|---|
| An **analyst** | Work in a knowledge base: read, annotate, link, and review what agents propose | [analyst/](analyst/README.md) |
| A **builder** | Build an application, a script or an agent on the SDK, in any of nine languages, and customize annotation and generation, down to a worker running your own logic or model | [builder/](builder/README.md) |
| An **operator** | Run a knowledge base: install, configure, deploy, secure, observe, back up | [operator/](operator/README.md) |
| A **contributor** | Change Xynolog itself | [contributor/](contributor/README.md) |

Three things are for every reader:

- **[architecture/](architecture/README.md)** is how Xynolog works inside: the
  actor model, the knowledge system, anchoring, and the package layers.
- **[protocol/](https://github.com/xynolog/protocol/blob/main/README.md)** is the protocol: the contract (the
  eight verbs, the event bus, and what every SDK and transport is held to),
  the specs, and the conformance suites. Read it to implement an SDK, a
  transport or a service; the other docs point to it for the details.
- **[KNOWLEDGE-BASES.md](KNOWLEDGE-BASES.md)** is the catalog of demo and
  community knowledge bases.

## Analyst

You work in a knowledge base through the Xynolog Browser.

- [Working in the Browser](analyst/FEATURES.md): finding and adding resources, annotating, references, generation
- [Getting the Browser and signing in](analyst/README.md#get-the-browser), as a container or the desktop app
- [Keyboard shortcuts](analyst/KEYBOARD-NAV.md) and [accessibility](analyst/ACCESSIBILITY.md)
- [A knowledge base to try](KNOWLEDGE-BASES.md)

## Builder

You write code against a knowledge base, in TypeScript, Python, Rust, Go, Kotlin, Java, C#, Swift, Haskell or OCaml.

- [Quick Start](builder/QUICK-START.md): a knowledge base running on your machine, to build against
- [Building with the Xynolog SDK](builder/README.md): install, where the SDK goes, the guides, the reference
- [Embedding the React components](https://github.com/xynolog/sdk/blob/main/typescript/react-ui/README.md)
- [Agent skills](builder/skills/), one ready-made definition per task

## Operator

You run a knowledge base, on your own machine or for others.

- [Quick Start](builder/QUICK-START.md): install the launcher, create a knowledge base, start it
- [Running knowledge bases on your computer](operator/LOCAL-XYNOLOG.md), and [the launcher's manual](https://github.com/xynolog/cli/blob/main/README.md) for every command and setting
- [Deploying Xynolog](operator/administration/DEPLOYMENT.md): on your machine, on a hosted machine, or on a platform of your own
- [The service catalog](operator/services/OVERVIEW.md) and [container topology](operator/CONTAINER-TOPOLOGY.md): what a stack is made of
- [Administration](operator/administration/): configuration, authentication, security, observability, backup, scaling, troubleshooting
- [What is in a knowledge base](operator/PROJECT-LAYOUT.md), and [reading its record with no Xynolog running](FILES-YOU-OWN.md#reading-it-with-no-xynolog-running)

## Contributor

You change Xynolog itself.

- [CONTRIBUTING.md](https://github.com/xynolog/.github/blob/main/CONTRIBUTING.md): the branch and pull-request workflow
- [Orientation](contributor/README.md): where the code lives. Then [local development](contributor/LOCAL-DEVELOPMENT.md), [testing](contributor/TESTING.md), [dependencies](contributor/DEPENDENCIES.md) and [releasing](contributor/RELEASE.md)
- [Browser development](https://github.com/xynolog/images/blob/main/browser/docs/DEVELOPMENT.md): running the Browser from source against a stack
- [How Xynolog works inside](architecture/README.md): the actor model, the knowledge system, anchoring, media types, the package layers

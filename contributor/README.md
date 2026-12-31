# Contributing to Xynos Logos

Start with [CONTRIBUTING.md](https://github.com/xynolog/.github/blob/main/CONTRIBUTING.md) for branches, pull requests and review.
The [architecture](../architecture/README.md) explains the system; the
[protocol](https://github.com/xynolog/protocol/blob/main/README.md) defines what its implementations agree on.

## Where the code lives

Each part of Xynos Logos is a repository of its own, with its own CI ending in `CI Gate`. protocol and sdk have a `Makefile` whose `make help` lists its targets; their language toolchains run in containers.

| Repository | What it holds |
|---|---|
| [protocol](https://github.com/xynolog/protocol) | The definitions, the contract every implementation honours, and the conformance suites |
| [sdk](https://github.com/xynolog/sdk) | The SDK in nine languages, and the generator that writes each one's types from Protocol |
| [build-tools](https://github.com/xynolog/build-tools) | The scripts the other repositories share |
| [docs](https://github.com/xynolog/docs) | These docs |

## Find the details

| Guide | What it covers |
|---|---|
| [Testing](TESTING.md) | The SDKs' suites and the conformance suites, test doubles and CI gates |
| [Kinds of job](KINDS-OF-JOB.md) | What can be handed to a worker, what is required of one, and what adding a kind changes in Protocol and the SDK |
| [Dependencies](DEPENDENCIES.md) | Dependency updates, advisories and vulnerability fixes |
| [Documentation](DOCUMENTATION.md) | Editing builder docs and SDK examples |
| [Running a conformance suite](../README.md#run-a-conformance-suite) | Holding an implementation to Protocol |
| [Releasing the SDK](https://github.com/xynolog/sdk/blob/main/CONTRIBUTING.md#releasing) | What each registry is given, and when |

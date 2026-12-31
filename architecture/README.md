# Xynos Logos architecture

How a knowledge base and what reaches it work together: who the actors are, how they communicate, and how the SDK is laid out. Read it to understand why Xynos Logos behaves as it does; a contributor will want all of it.

For the contract between the pieces (channels, flows, W3C compliance), see **[../../protocol/contract/](https://github.com/xynolog/protocol/tree/main/contract)**.
For contributor workflow, see **[../contributor/](../contributor/)**.

Xynos Logos transforms unstructured text into a queryable knowledge graph using W3C Web Annotations as the semantic layer. The architecture is organized around **actors** communicating through a central **event bus**. Every meaningful action is an event on the bus; an actor never knows who else is listening. Humans and AI agents are the same kind of actor, and the knowledge base records what they decide.

Start with the actor model. The rest can be read in any order.

| Doc | What it covers |
|---|---|
| **[ACTOR-MODEL.md](ACTOR-MODEL.md)** | The actor topology: the actors (Reader, Analyst, Author, Marker, Generator, Linker, Feeder), the knowledge base they act on, how content enters, and why human ↔ AI peer collaboration falls out of the design. *Diagram: actor topology.* |
| **[HUMAN-UI.md](HUMAN-UI.md)** | How people reach the bus: the application as a client like any other, and what one is built from in TypeScript, with the state-unit split and the multi-KB session model. *Diagram: an application on the bus.* |
| **[ANCHORING.md](ANCHORING.md)** | How an annotation knows *where* it points: the shared `AnchoredText` vocabulary, the `locate`/`textUnder` inverse pair, and the pipeline that gives a scanned page a coordinate map — read once by a worker, kept as one of the resource's files, and taken from there by the canvas, the jobs and the vector index. Why annotation targets are fixed at birth. |
| **[MEDIA-TYPES.md](MEDIA-TYPES.md)** | What a media type declares (how it renders, what an annotation on it can point at, where its text comes from) and what each declaration changes in the yield → smelt → weave → annotate flow, walked end to end with a PDF. Ends with how to add a media type. |
| **[PACKAGE-ARCHITECTURE.md](PACKAGE-ARCHITECTURE.md)** | The SDK's packages in each language, with what each depends on, and the principles that govern dependency direction. *Diagrams: npm packages, Rust crates.* |

What each service behind the bus must do is Protocol's to say, one contract for each: the gateway ([TRANSPORT-HTTP.md](https://github.com/xynolog/protocol/blob/main/contract/TRANSPORT-HTTP.md)), the dispatcher ([JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md)), the [Steward](https://github.com/xynolog/protocol/blob/main/contract/STEWARD.md), the [Archivist](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md), the [Librarian](https://github.com/xynolog/protocol/blob/main/contract/LIBRARIAN.md), the [Weaver](https://github.com/xynolog/protocol/blob/main/contract/WEAVER.md), the [Smelter](https://github.com/xynolog/protocol/blob/main/contract/SMELTER.md) and a [Worker service](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md). The [conformance suites](https://github.com/xynolog/protocol/blob/main/conformance/README.md) hold an implementation of each to its contract.

## Cross-references

- **[../../protocol/contract/](https://github.com/xynolog/protocol/tree/main/contract)** — the eight flows, the event-bus protocol, the OpenAPI reference, the W3C compliance story.
- **[../contributor/](../contributor/README.md)** — codebase orientation for new contributors.

# Human UI

How people reach the event bus. A person works in an application, which is a client of the bus like any other. This page covers where an application sits, and what one is built from in TypeScript: the state-unit split of `@xynolog/sdk` and `@xynolog/react-ui`, and the session model for several knowledge bases.

For the actors a person can be (Reader, Analyst, Author), see [ACTOR-MODEL.md](ACTOR-MODEL.md). For the bus contract an application shares with the services, see [CONTAINER-TOPOLOGY.md](../operator/CONTAINER-TOPOLOGY.md). For the reactive KB actors an application's events drive, see [KNOWLEDGE-SYSTEM.md](KNOWLEDGE-SYSTEM.md).

## An application on the bus

```mermaid
graph TB
    HUMAN["Human Actor<br/>(Reader, Analyst, Author)"] --> FE

    subgraph ui ["Human UI"]
        subgraph app ["an application"]
            FE["User interface"]
            API["SDK Client"]
            FE --> API
        end

        BUS1["Event Bus 1"]
        BUS2["Event Bus 2"]
        BUSN["Event Bus N"]

        API -->|"REST + SSE"| BUS1
        API -->|"REST + SSE"| BUS2
        API -->|"REST + SSE"| BUSN
    end

    classDef actor fill:#4a90a4,stroke:#2c5f7a,stroke-width:2px,color:#fff
    classDef ui fill:#d4a827,stroke:#8b6914,stroke-width:2px,color:#000
    classDef bus fill:#e8a838,stroke:#b07818,stroke-width:3px,color:#000,font-weight:bold
    classDef client fill:#d4a827,stroke:#8b6914,stroke-width:2px,color:#000

    class HUMAN actor
    class FE ui
    class API client
    class BUS1,BUS2,BUSN bus
```

An application connects to one or more knowledge bases, each a separate gateway. What a person does in it becomes bus commands, through the same `/bus/emit` and `/bus/subscribe` endpoints every other Xynolog actor uses. None of Xynolog's services serves a user interface, so an application is no part of a stack: Xynolog's own desktop app and one you build stand on the same ground.

For working in a knowledge base, see **[../analyst/](../analyst/)**. For building an application, see **[../builder/](../builder/)**.

## State-unit split

The TypeScript packages divide an application as a literal Model–View–StateUnit split:

- **Model** — `@xynolog/sdk` namespaces (yield, mark, bind and frame, which write; browse, match and gather, which read; beckon, which directs attention), typed RxJS Observables, per-key caches, and bus-driven invalidation.
- **StateUnit** — one factory per flow that holds state (`createMarkStateUnit`, `createGatherStateUnit`, `createMatchStateUnit`, `createYieldStateUnit`, `createBeckonStateUnit`) plus page-level composite state units; pure RxJS, framework-agnostic, unit-testable without a renderer.
- **View** — React components in `@xynolog/react-ui` and in the application itself, reduced to three adapters (`useSessionStateUnit`, `useStateUnit`, `useObservable`) plus JSX. No component-owned fetching, caching, or subscription management.

The state unit layer is what lets the same SDK that drives an application also drive a program with no renderer, such as a knowledge base's scripts, which consumes the same Model + StateUnit layer. See **[Usage](../builder/Usage.md)** for the SDK surface.

## Multi-KB sessions

`XynologBrowser`, in `@xynolog/sdk`, is an application's register of knowledge bases — each a separate gateway with its own stored credentials, its own tabs, and its own resource state. It holds exactly **one live `XynologSession` at a time: the active KB's**. Switching KBs disposes the current session (and with it the event-bus connection) before constructing the next; `XynologBrowser.setActiveKb` documents the disposal contract. An inactive KB exists as persisted per-KB state only — its auth status (signed-out / expired / authenticated) is computed from its stored token without any session or connection existing. Per-KB authentication and the session lifecycle live in `XynologSession` (defined in `@xynolog/sdk`), the same abstraction a script built on the SDK uses.

Storage adapters thread the same `XynologSession` through every host environment:

- **`WebBrowserStorage`** (`@xynolog/react-ui`) — localStorage in a web page, with cross-tab sync.
- **`InMemorySessionStorage`** (`@xynolog/sdk`) — for scripts and tests.
- **One of your own** — a desktop application keeps its sign-ins in a file, for example.

`XynologClient` exposes namespace methods (e.g. `client.browse.resource(...)`, `client.mark.annotation(...)`) over the bus; the namespaces are the consumer surface, and `client.bus` and `client.transport` are the advanced one beneath it ([REACTIVE-MODEL § Two paths to the bus](../builder/REACTIVE-MODEL.md#two-paths-to-the-bus)). The full session lifecycle — sign-in, refresh, expiry, cross-tab sync — is documented in [XynologSession's source](https://github.com/xynolog/sdk/blob/main/typescript/sdk/src/session/xynolog-session.ts) and the [long-running session skill](../builder/skills/xynolog-session/SKILL.md).

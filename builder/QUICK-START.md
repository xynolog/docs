# Quick Start

From nothing to a knowledge base running on your machine, with a document in it and your first annotations.

## 0. Prerequisites

You'll need a container runtime — [Apple Container](https://github.com/apple/container), [Docker](https://www.docker.com/), or [Podman](https://podman.io/), auto-detected.

## 1. Install

The `xynolog` launcher is a single static binary — no npm, no Node.js:

```bash
brew install xynolog/xynolog/xynolog
```

Homebrew serves macOS and Linux. On Windows, the [GitHub Release](https://github.com/xynolog/cli/releases) carries a zip holding `xynolog.exe` — see [Xynolog on Windows](../operator/platforms/WINDOWS.md).

## 2. Configure Settings

Name your vault. By default the secrets the launcher generates for a knowledge base are plain files, which are not secure and are for development only. To keep every new knowledge base's in 1Password, set that before creating one:

```bash
xynolog settings secret-store --default op://YourVaultName
```

Then register your [Anthropic](https://www.anthropic.com/) key once, as a pointer into that vault — only the pointer is stored, read fresh on every start and passed to the containers, written nowhere:

```bash
xynolog settings secret set ANTHROPIC_API_KEY op://YourVaultName/Anthropic/credential
```

A local model needs no secret: [Ollama](https://ollama.com/) runs a small one on your own machine, selected in the next step, and no content leaves your machine.

`xynolog settings` lists every setting the launcher keeps, with its value and where it came from.

## 3. Create a knowledge base

`xynolog init` creates a KB in place, writing its project file and the documents that describe its stack, each validated before it is written:

```bash
mkdir my-kb && cd my-kb
xynolog init --yes --domain example.com:my-kb --inference anthropic
```

**Change `--domain`** — it is the KB's permanent identity, stamped into the committed event log, and has no default. Use `--inference ollama` instead if you chose the local model above.

Every step below runs from inside the knowledge base — not from this repo.

To start from a knowledge base that already has content instead, clone one of the [demo knowledge bases](../KNOWLEDGE-BASES.md) and go on to step 4.

## 4. Start it

One command starts the whole stack:

```bash
xynolog start
```

`xynolog status` reports each service's state and health, `xynolog logs` follows it, `xynolog stop` tears it down, and `xynolog start --help` lists the options.

## 5. Create a user

A fresh stack has no users. The account is created at the knowledge base's identity provider, which is what Xynolog trusts to authenticate people:

```bash
xynolog useradd --email admin@example.com   # prompts for the password
```

## 6. Sign in

```bash
xynolog login          # approve in a browser; only tokens come back
```

The command prints an address and a code. Open the address in a web browser, approve the code, and sign in with the email and password you just created. Sign-in happens at the identity provider, not at Xynolog, so no password reaches the launcher. The first time, it asks for your name.

The session renews itself, and `xynolog logout` ends it. It is the launcher's own session: an application built on the SDK signs in separately.

For the other ways to work in a knowledge base, see the **[analyst docs](../analyst/README.md)**.

## 7. Ingest content

Pull down a well-known paper and upload it with the session from step 6. The storage URI is repo-relative, so the file has to land under the KB root first:

```bash
mkdir -p papers
curl -L -o papers/attention-is-all-you-need.pdf https://arxiv.org/pdf/1706.03762
xynolog yield --upload papers/attention-is-all-you-need.pdf
```

## 8. Annotate

Have the stack read the document you just ingested and mark its references to concepts, given the resource id that step 7 printed:

```bash
xynolog mark --delegate <resourceId> --motivation linking --entity-type Concept
```

Then see what it made:

```bash
xynolog browse <resourceId> --annotations
```

What an agent marks is yours to keep, refine or delete, and you can mark the same document yourself: highlight a passage, comment on it, link a claim to the source that supports it. Every annotation records who made it, human or agent, and the two are the same kind of participant here. [What an analyst does](../analyst/FEATURES.md) has each step.

## 9. Work in it from an AI application

To work in the knowledge base from Claude or any other MCP client, register the launcher's MCP server with it. The server acts through the sign-in from step 6:

```bash
claude mcp add xynolog -- xynolog mcp
```

**[Connecting an AI application](AI-APPLICATIONS.md)** has the rest: other clients, a codespace's knowledge base, and what the tools do.

## Next

Everything you just did travelled over one event bus, spoken as [eight verbs](https://github.com/xynolog/protocol/blob/main/contract/flows/README.md): `xynolog yield` and `xynolog mark` were two of them. The launcher speaks all eight (`xynolog browse --help`, and so on), and so does your code, through the SDK.

- **[Building with the Xynolog SDK](README.md)**: the same verbs from TypeScript, Rust, Python, Go, Kotlin, Java, C#, Swift or Haskell
- **[What an analyst does](../analyst/FEATURES.md)**: what you can do with the document you just added
- **[Running knowledge bases on your computer](../operator/LOCAL-XYNOLOG.md)**: what this page leaves out about the stack you just started

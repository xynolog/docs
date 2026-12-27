---
name: xynolog-local
description: Install and run a Xynolog knowledge base locally with the xynolog launcher — no repo clone, no npm, no Node.js
disable-model-invocation: false
user-invocable: true
allowed-tools: Bash, Read, Write, Glob, Grep
---

You are helping a user get Xynolog running on their own machine. The `xynolog` launcher is a single static binary that drives their container runtime and pulls the published service images. It needs no source checkout and no Node.js.

## What they need

- **A container runtime**: Apple Container, Docker or Podman. The launcher detects which. Check with `container --version`, `docker --version` or `podman --version`.
- **The launcher**: from Homebrew on macOS and Linux. On Windows, the [GitHub Release](https://github.com/xynolog/cli/releases) carries a zip holding `xynolog.exe`; see [Xynolog on Windows](../../../operator/platforms/WINDOWS.md).
- **Inference**: an [Anthropic](https://www.anthropic.com/) key, or [Ollama](https://ollama.com/) for a model that runs on the machine and needs no key.

## Fastest path

```bash
brew install xynolog/xynolog/xynolog
```

With Anthropic, register where the key comes from. The launcher stores the pointer, never the key, and reads it at every start. Exporting `ANTHROPIC_API_KEY` in the shell works too, and wins over a registered pointer.

```bash
xynolog settings secret set ANTHROPIC_API_KEY op://YourVaultName/Anthropic/credential
```

Create a knowledge base in a new directory. `--domain` is its permanent identity, stamped into its event log, and has no default. Use `--inference ollama` for the local model.

```bash
mkdir my-kb && cd my-kb
xynolog init --yes --domain example.com:my-kb --inference anthropic
```

Start the stack, then create a person who can sign in:

```bash
xynolog start
```

```bash
xynolog useradd --email you@example.com
```

`useradd` prompts for the password. Open **http://localhost:3000**: the Browser lists the knowledge bases the launcher runs, and signing in happens at the knowledge base's identity provider.

To run a knowledge base that already exists, clone it and run `xynolog start` from inside it.

For the launcher's own verbs (`xynolog browse`, `xynolog mark`, `xynolog yield --upload`), sign the launcher in once:

```bash
xynolog login
```

## Common operations

Run each from the knowledge base's directory.

| Command | What it does |
|---|---|
| `xynolog status` | Each service's container state and health |
| `xynolog logs` | Follow the services' logs |
| `xynolog logs --service gateway` | One service's log |
| `xynolog stop` | Take the stack down; its data stays |
| `xynolog start --service gateway` | Restart one service |
| `xynolog start --dry-run` | Print what a start would run, and run nothing |
| `xynolog clean` | Delete the stack's stores; the knowledge base's own directory is untouched |
| `xynolog settings` | Every setting the launcher keeps, and where each came from |

`xynolog --help` lists every verb, and `xynolog <verb> --help` its options.

## Where things are

| Address | What answers |
|---|---|
| http://localhost:3000 | The Browser, one for every knowledge base here |
| http://localhost:4000 | The knowledge base's gateway, which scripts and SDKs connect to |

| Path in the knowledge base | Contents |
|---|---|
| `.xynolog/config.yaml` | The knowledge base's name and its permanent `did:web` identity (committed) |
| `.xynolog/stack/` | The stack's documents: its services and issuer, its indexes, its worker (committed) |
| `.xynolog/stack/inference/<name>.yaml` | An Inference document: which provider and model serve each role (committed; `--config` selects one) |
| Every other folder in `.xynolog/` | The event log, which is the record of the knowledge base (committed): [what each folder holds](../../../operator/PROJECT-LAYOUT.md#the-event-log) |

Everything derived from the event log (the database, the graph, the vectors, the job queue) is kept outside the knowledge base, in a directory the launcher keeps for it. `xynolog status --verbose` lists those directories and their sizes. The secrets the launcher generates for a stack are kept there too, or in 1Password when `xynolog settings secret-store` names a vault.

## Guidance for the AI assistant

- **Check what they need first.** The usual failures are a container runtime that is not running, and an inference key the start cannot read.
- **`xynolog status` is the first diagnostic.** It names the service that is unhealthy; `xynolog logs --service <name>` says why.
- **Configuration is in the knowledge base**, in the documents under `.xynolog/stack/`. `xynolog start --list-configs` shows the Inference documents it has. Each service's own configuration is written from them and mounted into its container at `/etc/xynolog/<service>.json`; there is no such file on the host to edit.
- **A change of configuration takes a restart**: `xynolog stop`, then `xynolog start`.
- **The knowledge base is a git repository.** Its resources and everything in `.xynolog/` are committed. Secrets never are: a document names the environment variable that holds one.
- **`xynolog` comes from Homebrew or the GitHub Release, never from npm.** If `which xynolog` resolves to an npm install, that copy is shadowing the launcher: uninstall it.
- **Going further.** [Running knowledge bases on your computer](../../../operator/LOCAL-XYNOLOG.md) covers ports, the Browser and local-network access; [Configuration](../../../operator/administration/CONFIGURATION.md) covers the documents; [Troubleshooting](../../../operator/administration/TROUBLESHOOTING.md) covers what goes wrong.

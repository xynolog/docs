# Working in a knowledge base

An analyst works in a knowledge base: reads, annotates, links, and reviews what agents propose. An analyst may be a person or an AI agent.

What you do lands in the knowledge base's own repository, beside its sources: each annotation a W3C Web Annotation that names you, in a file you can read, diff and commit. See [Your knowledge base is files you own](../FILES-YOU-OWN.md).

**[FEATURES.md](FEATURES.md)** takes you through the work, from finding a resource to annotating, linking and generating.

## The terminal and AI applications

Both write to the same record. You can start in one and pick up where you left off in the other.

- **The terminal.** The launcher, `xynolog`, has a command for each step of the work, which a person or a script can run. [Its manual](https://github.com/xynolog/cli/blob/main/README.md) covers every one.
- **An AI application.** `xynolog mcp` gives Claude Code, Claude Desktop or any other application that speaks the Model Context Protocol the same steps as tools. The application acts as you. See [Connecting an AI application](../builder/AI-APPLICATIONS.md).

To build your own application, see the [builder docs](../builder/README.md).

## Sign in

Whoever runs the knowledge base creates your account, with `xynolog useradd`.

You sign in through the launcher. The first time you sign in, the identity provider asks for your name.

- **In the terminal,** `xynolog login` prints an address and a code, and opens the address in your web browser when you press Enter. Approve the code there. Run the command in the knowledge base's directory, or add `--repo <owner/name>` for one in a codespace.
- **An AI application** uses the terminal's sign-ins, and reaches every knowledge base you are signed in to.

A sign-in renews itself for as long as the identity provider allows. `xynolog logout` ends the terminal's, and with it an AI application's.

## If something is in the way

- **A command, or an AI application, tells you to run `xynolog login`.** You have not signed in to that knowledge base, or the sign-in has ended.
- **A stack on your own Mac will not come up.** The container runtime needs local network access: see [Local network access](../operator/LOCAL-XYNOLOG.md#local-network-access).

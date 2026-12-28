# Where a knowledge base lives on disk

A knowledge base's record lives in its own working tree: the resources, and, under `.xynolog/`, the
event log, the messages of conversations and the texts read out of PDFs. Everything else is derived
from that record and is kept outside the tree.

Only the Archivist mounts the working tree. Every other service reaches content through it.

## Layout

```
<KB root>/                               # the knowledge base: a git working tree
├── …                                    # resources, where they live
└── .xynolog/                            # The rest of the record (committed); the event log is immutable
    ├── events/{ab}/{cd}/{resourceId}/   # One stream per resource
    │   └── events-{seq}.jsonl
    ├── vocabulary/                      # One stream: the entity types and the tag schemas
    │   └── events-{seq}.jsonl
    ├── principals/{ab}/{cd}/{hash}/     # One stream per person or agent: what they are called
    │   └── events-{seq}.jsonl
    ├── conversations/
    │   ├── {ab}/{cd}/{conversationId}/  # One stream per conversation, beside its messages
    │   │   ├── events-{seq}.jsonl
    │   │   └── {resourceId}             # A message
    │   └── given/{contentChecksum}      # Instructions or tool definitions a model was given
    └── anchored-text/{ab}/{cd}/{resourceId}/
        └── {contentChecksum}.json       # The text of a PDF, by the bytes it was read from

<state dir>/                             # derived from the log; safe to delete
├── resources/                           # Materialized current state, one view per resource
│   └── {ab}/{cd}/{resourceId}.json
└── projections/                         # KB-wide projections and the storage-URI index
```

The state dir is `stateHome` itself, the views and projections at its top: an Archivist serves one
knowledge base, so the volume is that knowledge base's alone, and the supervisor keeps the
Archivist's log beside them, in `archivist-supervisor/`. `stateHome` is a member of the Archivist's
configuration document, and has no default: a path nothing mounted would be written to and lost.
The launcher writes it as the mount it gives the Archivist, the one service that reaches the state
tree; every other service reads what it holds of the Archivist, on the bus or over its HTTP surface.

On the machine that runs the stack, that mount and every other store (the database, the graph, the
vectors, the job queue, and the supervisor's log of the gateway and of the
Librarian) are directories the launcher keeps for the knowledge base. Each is mounted into one
container: two containers sharing a directory can each see a file at a different length. [The launcher's README](https://github.com/xynolog/cli/blob/main/README.md#where-the-launcher-keeps-its-files)
says where, on each system, and `xynolog status --verbose` lists them with what each takes on disk.
The full layout of the log and the views is
[specified with the Archivist](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md).

## Content

Resources reference their content via a **representation's** `storageUri` (e.g.
`file://README.md`) — Xynolog reads files where they live in the working tree rather than
copying them into a separate store.

A resource can hold several files. Each is a representation, with a `rel` that says what it is for
([the roles](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/representation.ml)):
a sketch's picture is its `display`, the drawing the picture was made from is a `source`, and the
text read out of a PDF is its `anchored-text`.
**A resource's content is its display**, the file it was created with: what a reader shows, and
what annotations attach to. A resource has one, and where it is in the list says nothing.

The URI lives on the representation, not on the resource, because each file has a location of its
own. Read the display's with `getStorageUri(resource)` rather than reaching into
`representations[...]` by hand.

## The event log

Events are append-only JSONL files, one line per event:

```jsonl
{"type":"yield:created","resourceId":"75ca…","userId":"did:web:…","version":1,"payload":{…},"id":"cc61…","timestamp":"…","metadata":{"sequenceNumber":1}}
{"type":"mark:added","resourceId":"75ca…","userId":"did:web:…","version":1,"payload":{"annotation":{…}},"id":"b1b4…","timestamp":"…","metadata":{"sequenceNumber":2}}
```

The log is the history; a resource's current state is its stream replayed by the rules in
[How each event changes the views](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#how-each-event-changes-the-views).
Any program can apply them, with no Xynolog running.

Each resource's stream sits in one of 65,536 shards, chosen by a hash of the resource id and laid
out as a two-level path (`ab/cd/`). So does the stream of each person and agent, by a hash of their
DID, and that of each conversation, by a hash of its id. The vocabulary has one stream for the whole
knowledge base. Only an event in a resource's stream has a `resourceId`. A file rotates at 10,000 events.

## Views

A view is one JSON file per resource: its descriptor, its annotations, and the sequence number of
the last event applied. It is derived from the event log and can be rebuilt at any time. Abridged:

```json
{
  "resource": {
    "name": "Document Title",
    "representations": [
      {
        "rel": "display",
        "mediaType": "text/markdown",
        "storageUri": "file://README.md",
        "checksum": "d7e46c7d…",
        "byteSize": 1234
      }
    ]
  },
  "annotations": {}
}
```

## Job state

None of it is on this filesystem. The job queue is the dispatcher's, and it keeps job state in the
broker — a durable stream for delivery and lease, a key-value bucket of the jobs' records, and one of
the workers each account runs — in the layout
[protocol/definitions/tables/jobs/storage.ml](https://github.com/xynolog/protocol/blob/main/definitions/tables/jobs/storage.ml) states. See
[protocol/contract/JOBS.md](https://github.com/xynolog/protocol/blob/main/contract/JOBS.md).

## Who reaches these paths

The Archivist mounts the working tree and the state dir, and writes both: the event log in the
tree, the views and the projections in the state dir. No other service mounts either: the
Librarian reads what it needs of the views over the bus.

## Rebuilding what is derived

Each derived store has one owner, and that owner recovers it from the record:

| Store | Owner | How it recovers |
|---|---|---|
| Views | Archivist | Rebuilds them from the event log every time it starts, before it serves a request |
| Graph | Weaver | Follows the record from cursors on its container's own disk: at startup it sweeps the record and takes what it missed, then reconciles the graph against the views; `weave:rebuild` is the full rebuild |
| Vectors | Smelter | Follows the record from cursors on its container's own disk; a resource it starts with no cursor (every one, in a new container) it starts by reconciling against the catalog: re-embeds what is missing or stale, purges orphans. An index made by another embedding model, or cut by other numbers, is cleared and filled again whole, and its cursors forgotten |

A PDF's [anchored text](ANCHORING.md#why-the-text-is-kept-in-the-record) is not one of them. It belongs
to the record, as the PDF itself does, and nothing makes the same one again.

The procedures are the operator's: [backing up and restoring](../operator/administration/BACKUP.md)
and [rebuilding derived state](../operator/administration/MAINTENANCE.md#rebuilding-derived-state).

## Related

- [The Archivist's specification](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md) — the log's and the views' full layout
- [KNOWLEDGE-SYSTEM.md](KNOWLEDGE-SYSTEM.md) — the actors that read and write these stores
- [Configuration](../operator/administration/CONFIGURATION.md) — where the paths are configured

# Your knowledge base is files you own

A knowledge base is a git repository. Your sources sit in it at the paths you choose, in their
own formats. Every change that anyone, person or agent, makes to it is a line of JSON in
[a folder of its own](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#the-record-on-disk), in the same repository: every resource added,
every annotation, link and tag, every entity type, every generated document, and who did each and
when.

Xynos Logos services read and write those files, and the graph, the vector index
and the views they keep are rebuilt from them.

## What you keep

- **Your sources, where they are.** Each file of a resource is in the repository, and Xynos Logos
  reads it in place. Nothing is copied into a store owned by Xynos Logos.
- **The record.** The event log is append-only JSON lines in that folder: a stream for each
  resource, one for the knowledge base's vocabulary, one for each person and agent, which says
  what they are called, and one for each conversation, with its messages as files beside it ([where each is](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#the-event-log)). Each event names who sent it, by a
  `did:web` identifier, and when. An annotation is a
  [W3C Web Annotation](https://www.w3.org/TR/annotation-model/) in JSON-LD, anchored to the
  passage it is about by W3C selectors.
- **The texts of your PDFs.** What a worker read out of a PDF is a JSON file there too, with
  the place of each word, or why it has no text. It is a file of the PDF's resource, so the log says who added it and when, and anyone who may add a file may correct it.
- **The history.** The record is in the working tree, for you to commit with your sources, and a
  knowledge base that syncs git has the Archivist stage each file it writes. `git log`,
  `git diff`, `git blame`, branches and clones all work on it. A
  clone of the repository is the whole knowledge base, with everything that ever happened in it.
- **The identity.** A knowledge base's `did:web` domain is fixed when it is created and stamped
  into every event, so a copy of the record names the same knowledge base.

The graph, the vector index and the per-resource views are derived. Each has
one owner that rebuilds it from the record: [the Archivist](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md) the views,
[the Weaver](https://github.com/xynolog/protocol/blob/main/contract/WEAVER.md) the graph, and
[the Smelter](https://github.com/xynolog/protocol/blob/main/contract/SMELTER.md) the vector index. None of
them is in the repository. Backing up the repository backs up the knowledge base.

## What a line of the record says

Each line is one event: its `type`, the `resourceId` of the stream it belongs to, the `userId` of
whoever sent it, a `timestamp`, and a `payload`. One in any stream but a
resource's has no `resourceId`. One whose sender said what they did it with has an `instrument` too:
a model and its settings, a text extractor, an application, a pen. That is the sender's own word,
which nothing checks. A `mark:added` event's payload is the annotation
itself:

```json
{
  "type": "mark:added",
  "resourceId": "75cac8fed07641da9a9423a65108a2ce",
  "userId": "did:web:example.org:test-kb:users:ada",
  "version": 1,
  "payload": {
    "annotation": {
      "@context": "http://www.w3.org/ns/anno.jsonld",
      "type": "Annotation",
      "id": "5d22fa304e124d99864e3812c5fccbff",
      "motivation": "linking",
      "target": {
        "source": "75cac8fed07641da9a9423a65108a2ce",
        "selector": [
          { "type": "TextPositionSelector", "start": 29, "end": 35 },
          { "type": "TextQuoteSelector", "exact": "record" }
        ]
      },
      "created": "2026-10-06T00:22:25.698Z",
      "modified": "2026-10-06T00:22:25.698Z",
      "creator": { "@type": "Person", "@id": "did:web:example.org:test-kb:users:ada" },
      "generator": { "@type": "Person", "@id": "did:web:example.org:test-kb:users:ada" },
      "wasAttributedTo": [{ "@type": "Person", "@id": "did:web:example.org:test-kb:users:ada" }]
    }
  },
  "id": "b1b47f39-b704-4e62-b1ed-197dceed2826",
  "timestamp": "2026-10-06T00:22:25.698Z",
  "metadata": { "sequenceNumber": 2 }
}
```

The annotation's `target.source` is the resource the stream belongs to. Its `creator` is whom it was
made for, and its `generator` who made it, a person or software alike. They differ when somebody
asked for the work and somebody else did it. The stream's first event,
`yield:created` or `yield:cloned`, names the file that is the resource's content as its
`storageUri`, `file://` and its path in the repository. A `yield:representation-added` names a
further file of the resource, such as the drawing a picture was made from, as the `storageUri` of
its `representation`. A `yield:moved` names the path a file left as its `fromUri`, and its new one
as its `toUri`.

Protocol's conformance suite keeps
[a small knowledge base](https://github.com/xynolog/protocol/tree/main/conformance/ocaml/archivist/fixtures/typescript-tree)
whose whole record can be read on GitHub: its resources are in `kb/`, and what a knowledge base has
in its own folder is in `folder/`. The Archivist's specification states the log's layout in
full: [The event log](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#the-event-log).

## Reading it with no Xynos Logos running

The record needs nothing but a JSON reader. Each recipe runs from the knowledge base's root
with [`jq`](https://jqlang.org/), and names a path and a resource of the small knowledge base
above.

Which resource is, or has been, at a path:

```sh
find .xyno/resources -name '*.jsonl' -exec cat {} + |
  jq -r --arg uri 'file://shared/copy.md' \
    'select(.payload | .storageUri == $uri or .toUri == $uri or .representation.storageUri == $uri) |
      .resourceId' |
  sort -u
```

Every annotation added to a resource, with its motivation, the passage it quotes, whom it was made
for, who made it, and what they said they made it with:

```sh
cat .xyno/resources/*/*/75cac8fed07641da9a9423a65108a2ce/events-*.jsonl |
  jq -c 'select(.type == "mark:added") | .instrument as $instrument | .payload.annotation |
    { id, motivation,
      quote: ([.target | objects | .selector | if type == "array" then .[] else . end
               | select(.type? == "TextQuoteSelector") | .exact] | first),
      creator: .creator["@id"],
      generator: .generator["@id"],
      instrument: [$instrument[]?.name] }'
```

Everyone who has written to the knowledge base, people and agents, with how many events each sent:

```sh
find .xyno -name '*.jsonl' -exec cat {} + | jq -r .userId | sort | uniq -c | sort -rn
```

The log is the history. A resource's current state is its stream replayed by the rules in
[What each event changes](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#what-each-event-changes),
which any program can apply. The Archivist applies them as it starts, and keeps the result as one
JSON view per resource in its state directory.

## Writing to it

An application writes through [the SDK](builder/README.md).
The knowledge base's Archivist checks each write against the record before appending it.
Every derived store follows what the Archivist appends.

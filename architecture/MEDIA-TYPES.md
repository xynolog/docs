# Media Types and the Flow

Every resource in Xynos Logos travels the same path: **yield → smelt → weave →
annotate**. What differs between a Markdown note and a scanned PDF is not the
path but what each stage is *able to do* — and that is declared in one place, as
data, not scattered through the code that consumes it.

This page explains the declaration, what each part of it changes downstream, and
then walks one media type end to end. PDF is the running example because it is
the only type that exercises every axis at its hardest setting.

## The declaration

[`protocol/definitions/tables/media_types/registry.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/media_types/registry.ml)
holds one row per supported type. Every SDK generates its table from it:
TypeScript's is `MEDIA_TYPES` in sdk's `typescript/core/src/media-types.ts`, Rust's is
`xynolog::media_types`, Python's is `MEDIA_TYPES` in
`xynolog.media_types_table`, and Go's is `mediatypes.Rows` in
sdk's `go/mediatypes`. TypeScript's and Rust's tables carry every
column. Python's and Go's carry a type's extension, its `textSource`, its `anchoring` and
whether it is `authorable`; Python's says whether it is `generatable` too. A row, as
TypeScript reads it:

```ts
interface MediaTypeCapabilities {
  extension: string;
  label: string;
  render:      'text' | 'image' | 'pdf' | 'audio' | 'video' | 'none';
  anchoring:   'text-selector' | 'spatial' | 'media-fragment' | 'none';
  textSource: 'decode' | 'derived' | 'none';
  authorable: boolean;
  uploadable: boolean;
  generatable: boolean;
}
```

The generator refuses a registry and a `SupportedMediaType` enum that disagree,
and the TypeScript table is `satisfies Record<SupportedMediaType, …>`, so adding
a type to the spec enum without a capabilities row — or the reverse — fails the
build. That is why behavior can be described by reading one table.

The rules read from the table that more than one SDK applies (the format a
clone takes, the file name a title makes) are stated as cases in
[`protocol/definitions/tables/media_types/cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/media_types/cases.ml),
and each SDK runs them.

| Media type | `render` | `anchoring` | `textSource` |
|---|---|---|---|
| `text/markdown`, `text/plain`, `text/html` | `text` | `text-selector` | `decode` |
| `application/json` | `text` | `text-selector` | `decode` |
| `application/pdf` | `pdf` | `spatial` | `derived` |
| Images (`image/png`, `image/jpeg`, `image/svg+xml`, …) | `image` | `spatial` | `none` |
| Audio (`audio/mpeg`, `audio/mp4`, `audio/wav`, …) | `audio` | `media-fragment` | `none` |
| Video (`video/mp4`, `video/webm`, `video/quicktime`, …) | `video` | `media-fragment` | `none` |
| Stored text (`text/css`, `text/csv`, …) | `none` | `none` | `decode` |
| Stored binary (archives, fonts, …) | `none` | `none` | `none` |

Three axes, and they are genuinely independent. A type can be rendered but not
anchored, embedded but not rendered, or anchored spatially while yielding no text
at all. Three booleans sit alongside them — `uploadable`, `authorable`,
`generatable` — saying how a resource of that type may come into existence.

## What each axis changes

### `render` — what the browser mounts

Selects the viewer component and nothing else. `text` renders through the
markdown/prose pipeline, `pdf` mounts the PDF canvas, `image` an image surface,
`audio` and `video` the browser's own player,
`none` shows the media type and a download. A type with `render: 'none'` is
catalogued and retrievable but never displayed.

A row says which viewer a type gets, not that every browser can show the file.
A recording or a picture that the browser does not take shows what `none` shows.

### `anchoring` — what a selector is allowed to be

The consequential one. It decides what an annotation can *point at*, and that
choice is permanent for every annotation ever created against the type.

- **`text-selector`** — characters are the anchor. An annotation carries a
  `TextPositionSelector` and a `TextQuoteSelector`. Offsets count Unicode code
  points in the resource's decoded text — consumers apply selectors to the
  decoded text, not raw bytes — so nothing has to be derived before
  annotating.
- **`spatial`** — position is the anchor. Characters are drawn at coordinates
  rather than held at offsets, and the text is read out of them, so another
  reading could shift it. So a PDF annotation carries a `FragmentSelector`
  (`page=N&viewrect=x,y,width,height`, in PDF points from the page's bottom-left
  corner) and, when the text is known, a `TextQuoteSelector`. The names are
  RFC 3778's, but the RFC measures from the top-left corner, so a program that
  follows it finds another rectangle. **Never a `TextPositionSelector`** — an
  offset is not a durable anchor into a document whose text is
  recovered rather than stored.
- **`media-fragment`** — time is the anchor. An annotation of a recording
  carries a `FragmentSelector` whose value is a fragment of W3C's
  [Media Fragments](https://www.w3.org/TR/media-frags/): `t=12.5,17`, a start and
  an end in seconds. It carries no quote, since a recording has no text. On a
  video the value may name a rectangle of the picture as well, `xywh=`. How to
  read a rectangle is settled, and nothing writes one yet. Protocol has
  [the rules of the time and of the rectangle](https://github.com/xynolog/protocol/blob/main/contract/W3C-SELECTORS.md#audio-and-video-selectors),
  with the cases that hold a reader and a writer to them.
- **`none`** — not annotatable.

That single distinction is why the PDF flow below has stages the Markdown flow
does not. It is not incidental complexity; it is what "position is the anchor"
costs.

Note that these values enumerate the anchoring models in use, not the
space of possible ones. Audio and video share one, because its value *combines*
time with a place on the picture. A value for time alone would do for audio and
fail on video — see
[Time-based media](#time-based-media-what-the-model-must-absorb) below before
extending this axis.

### `textSource` — WHERE a type's text comes from

Read it with `textSourceOf(format)`. On a registry miss, base types under
`text/*` fall back to `decode` — RFC 2046 guarantees the `text` top-level type is
textual — and everything else is `none`. The Rust, Python, Go and Kotlin SDKs
read the column from their own generated tables and answer the same, a registry
miss included (`text_source_of` in Rust's and Python's `media_types`,
`TextSourceOf` in Go's `mediatypes`, `textSourceOf` within Kotlin's
`xynolog.mediatypes`); the case table `protocol/definitions/tables/media_types/cases.ml` holds
the five to one answer.

- **`decode`** — charset-aware passthrough. The text *is* the bytes. Free.
  What text the bytes are is protocol:
  [the text of a resource](https://github.com/xynolog/protocol/blob/main/contract/W3C-SELECTORS.md#the-text-of-a-resource)
  states it, as a browser reads a content type and the bytes behind it, and
  two tables every reader runs hold it
  ([`decode_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/text/decode_cases.ml) and
  [`encoding_cases.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/text/encoding_cases.ml)). An offset
  is counted in that text, so a reader that made another text of the same
  bytes would put its annotations somewhere else.
- **`derived`** — read out of the bytes: parse the content stream, and where a
  page has no words of its own, read the images on it with OCR. Roughly **2.9
  seconds per scanned page**. PDF is the only such type. What is read
  is added to the resource as its **anchored text**, one of its
  representations.
- **`none`** — no text to be had. No embedding, no vector search, no AI detection.

**The two values are not two settings of one operation.** They name different
work:

| | `decode` | `derived` |
|---|---|---|
| cost | microseconds | minutes |
| determinism | total | none, across engine versions |
| what is kept of it | nothing | one file of the resource, in the record |
| who does it | anyone holding bytes | a worker, for a job; or a person, who adds a text of their own |

So they are separate surfaces, and a call site cannot mistake one for the other:
decoding is every SDK's (`decodeRepresentation` in `@xynolog/core`); deriving is
a worker's ([WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#giving-a-resource-its-text)), and
every SDK reads what a worker added (`browse.resourceAnchoredText`), in one
request: the resource's own address, with the text's media type in `Accept`.

**Whether a type's text comes with places on a page follows from two of these
fields**, and is not stored beside them: a `derived` text of a `spatial` type
has a place for each word, and a decoded one has none. A field of its own could
contradict the two it came from.

`textSource: 'none'` is not a gap to fill. An image is annotatable
(`anchoring: 'spatial'`) and carries no text; that combination is coherent and
final.

### `generatable` — what a model may be asked to produce

The three booleans say how a resource may come into existence: `uploadable`
(a user supplies bytes), `authorable` (a user types it in the browser), and
`generatable` (`yield.delegate` may target it).
They are independent — `application/pdf` is generatable but not authorable,
because a model can write one and a person cannot type one.

`generatable` lives in the registry for the same reason as everything else
here: a constant kept where a generation is asked for would be a second
media-type table of exactly the kind this registry exists to prevent.

## Authored PDFs: geometry chosen, not recovered

`application/pdf` is the one type Xynos Logos both **reads** and **writes**, and the
two directions differ in a way worth stating, because the axes above describe
the reading direction only.

When a PDF is generated, the model writes [Typst](https://typst.app/) source
and a pinned compiler in the worker image renders it. The result is an ordinary
born-digital PDF, and its text is read exactly as that of a PDF someone
uploaded: the PDF's own text layer carries the geometry, and there is no
authored sidecar. The job that made the PDF reads that layer and adds the text,
so nobody has to ask for it. The rest of the running example below applies
unchanged.

What differs is epistemic rather than mechanical: **for an authored PDF the
system chose the coordinates rather than recovering them.** Nothing was scanned,
so there is no OCR, no confidence score, and no unread page.

Two consequences for citations, both load-bearing:

- **Citations carry page geometry, never text offsets.** A generated PDF's
  claims are anchored in the text the job reads out of it, and land
  as `FragmentSelector` rects plus the quoted text. A `TextPositionSelector`
  would index the generated *string* and render nothing — a silent wrong, which
  is why the selector type is pinned by test.
- **Unfindable claims drop loudly.** If a claim cannot be located in the text
  layer — or the layer is missing entirely — the citation is dropped with a
  warning rather than minted at a guessed position. Anchoring never guesses.

Two properties of the renderer make this work, and both are enforced rather than
assumed. The compile is **deterministic** — the creation timestamp is pinned on
every invocation, because unpinned compiles of identical source produce
different bytes, which would change the content checksum and have a document
that never changed read and embedded again. And **hyphenation stays on**: Typst
drops soft hyphens from the text layer, so a hyphenated word appears as two
runs with no hyphen character, and the citation search absorbs the break instead
of the renderer degrading the typography.

## The running example: a PDF, end to end

A PDF declares `render: 'pdf'`, `anchoring: 'spatial'`, `textSource:
'derived'` — the hardest setting on every axis. Each numbered step below
exists because of one of those three declarations.

### Ingest

1. **`yield.resource`** with the bytes. The archivist appends to the event log,
   the system of record, and emits **`yield:created`**.
2. **Four followers take that event independently**, none waiting on the others:
   - **The Archivist** builds the resource's view. This makes the resource
     openable, and says which bytes are its display's and which text was read
     from them.
   - **The Steward** finds that nobody has read this PDF's text.
   - **The Smelter** finds no text to index yet, and decides nothing.
   - **The Weaver** folds it into the graph.

### Reading the text, and the geometry that indexes it

3. **The Steward asks for a job** (`job:ask`): a `yield` job whose `yields` is
   `anchored-text`, for whoever created the resource. It goes by a rule, that
   every resource whose text is `derived` has the text of the bytes it has
   ([`rules.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/steward/rules.ml)).
   The dispatcher hands out what people asked for first, and then what a rule
   asked for, the newest first.
4. **A worker claims it and reads the PDF**, whose bytes it has from the
   gateway. A page with a text layer gives its text and the place of each word.
   A page that is a picture is read with OCR, in the language that the resource
   states ([how](ANCHORING.md#the-pipeline)). No model is asked. The PDF is
   somebody else's file, so what opens it and what reads its pictures each run in
   [a process of their own](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#a-process-for-each-document).
5. **What it read is a
   [`PageAnchoredText`](https://github.com/xynolog/protocol/blob/main/definitions/schemas/components/schemas/page_anchored_text.ml)**:
   the text, its lines with each word's place, `method`, `pdfClass`,
   `ocrConfidence` and `unreadPages`, *or* a named decline. A decline is added
   as a text is: "we read this and found nothing" costs one reading for those
   bytes.
6. **The worker adds it to the resource**, with `POST
   /resources/{id}/representations`: its `rel` is `anchored-text`, and its
   `contentChecksum` is the SHA-256 of the bytes that were read. The Archivist
   files it in the working tree, [beside the resource's events and named by
   that checksum](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#the-working-tree), and records
   **`yield:representation-added`**, with who added it and with which programs
   it was read. Of a scan, the version of `tesseract` there names the
   language data too, so it shows which language the text was read in.

### Smelting

7. **The Smelter takes that event**, reads the text, chunks and embeds it, and
   writes vectors. Each point says which bytes and which text it was made from.
8. **It emits `smelt:settled { resourceId, contentChecksum, outcome }`** —
   `indexed` or `skipped`. What it says of the resource is in the index
   *before* this fires, so whoever waited for it is guaranteed to find it. A
   PDF that was given new bytes keeps its old points until their text is there.

There is one text for the bytes a resource has, and every reader takes it: the
Smelter, the canvas and each job.

### The artifact's shape

Both directions over a PDF use one type, `AnchoredText` in `@xynolog/core`:

```ts
interface AnchoredText { text: string; items: PdfTextItem[] }
interface PdfTextItem { start; end; page; x; y; width; height }
```

Text paired with the geometry that indexes it — `items[i]` says *"the text
from `start` to `end` of `text`, two offsets counted in code points, is drawn
at this rectangle on this page."* Two
functions form an inverse pair over it:

```
locate(anchored, start, end) → rects     a model quoted text; find its geometry
textUnder(anchored, rect)    → string    a person drew a box; find its text
```

### Weaving

9. **Weaver folds `yield:created`** into the graph and emits `weave:applied`.
   Near-trivial for a bare resource; it earns its keep once reference
   annotations exist.

### When is it annotatable?

**Once the viewer holds its text, and not before.** A quote is captured when
an annotation is made (step 14) and never again, so a rectangle drawn before
the viewer has the text would keep none. That holds for every `spatial` type,
an image included: the viewer asks for the resource's text with
`browse.resourceAnchoredText(resourceId)` when it opens it, and nobody can
draw until an answer gives it the text.

A PDF's text is the one that was added to it, for every PDF, born-digital or
scanned. pdf.js draws the pages in the browser and is never asked for their
text: a second reading would be a second answer to what a rectangle quotes,
kept in step with the first forever. A reader goes by the resource's
description: take the checksum of its [display](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#what-each-event-changes) → a
media type whose text is not derived is answered `no-map` → take the text whose
`contentChecksum` is that checksum → read its bytes, by their own checksum, and
unpack them. It never waits. The answer is the map, a decline, or a named
absence: `not-yet` or `no-map`.

What the viewer does with each:

- **The map (`extracted`).** It holds the text. Annotating is on.
- **`no-map`.** This media type has no text, so the viewer holds a text that
  is empty. Annotating is on, and a shape has no quote.
- **`not-yet`, or no answer yet.** It holds nothing. Annotating is off, and
  the viewer says it is waiting for the text. It follows the resource, which
  is told of each file it gains, so it reads the text once there is one.
- **A decline.** It holds nothing. Annotating is off, and the viewer says the
  text could not be read. That stands unless somebody adds a text.
- **An ask that failed.** It holds nothing and says the same, and it asks again
  when the resource is next answered.

**Somebody reads a PDF before anybody draws on it.** One whose text was
declined cannot be drawn on, and neither can one that no worker has read yet.
An annotation with geometry and no quote is made only where the text is held
and has nothing under the shape.

### Annotating

10. **Drag a rectangle.** `textUnder(map, rect)` returns every word whose area is
    **≥50%** covered (`RUN_COVERAGE_THRESHOLD`). Any-intersection is the obvious
    rule and it does not survive a hand-drawn box: word boxes run ~10pt tall at
    12pt line pitch, so a few points of overshoot pulls in fragments of the lines
    above and below.
11. **The canvas emits `mark:create-request`** with a `FragmentSelector`, plus a
    `TextQuoteSelector` when `textUnder` found anything. The archivist appends
    **`mark:added`** and replies `mark:create-ok`.
12. **Or AI detection.** `job:create` → a worker
    [reads the anchored text](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#what-a-job-reads), as the canvas does. A `mark` job never works
    a text out: the queue keeps it back while the job for its resource's text is
    open, and gives that one its place. The model returns a verbatim quote; the
    SDK's `reconcile` finds it in the text, and `annotation_of_span` builds the
    annotation: `locate` turns the span into one `FragmentSelector` per line.

### How annotation events feed back

13. **`mark:added` reaches both actors.** Weaver folds it into the graph. Smelter
    embeds the text the annotation quotes, then reads from the resource's points
    whether their text was read from pixels — the source of `machineRead: true`,
    which marks a quote as recognized rather than authored.
14. **Selectors are fixed at birth.** No stored event mutates a target. An
    annotation made without the text would keep no quote, permanently — which is
    why nobody annotates before the text is there. The
    alternative, annotating now and patching the quote in later, would require
    mutable annotation targets, and the event log has no vocabulary for one.

### When a text is missing, or wrong

15. **The Steward finds what is missing.** It looks at every resource when it
    starts, when its stream opens again and at a set interval, so it finds one it
    never heard of too. A job that failed for a passing reason is asked for again, as
    often as the rule says.
16. **The Smelter finds what it has not indexed.** Where it reconciles the index
    with the catalog, a resource whose points were not made from the text it has
    now is indexed again.
17. **A wrong text is replaced by a better one**, added as in step 6, naming the
    one it replaces. Anyone who may add a file may. The search goes by it from
    then on, annotations keep the quotes they were made with, and the text
    before it is an earlier version of the same file.

The text is not made again from anything: it belongs to the record, and is
committed with it.

## What the other media types skip

Reading the PDF flow against a simpler row shows what each declaration bought.

**Markdown** (`text-selector`, `decode`) skips steps 3–6 entirely. The text is
the bytes, so there is nothing to recover, nothing to add and nothing to wait
for, and the Smelter indexes it as soon as it is recorded. An annotation carries
offsets into the text directly. Steps 1, 8–9 and 13–14 are identical.

**An image** (`spatial`, `none`) takes the geometry half and none of the text
half. Its viewer asks for its text as a PDF's does, and the answer is `no-map`,
given at once: the type has no text. The viewer then holds a text that is
empty, so the image opens for annotating when that answer arrives, and a
shape over it has geometry and no quote.

**A recording** (`media-fragment`, `none`) takes neither half. Its player is
given an address that is good for that one file and for an hour, and a new one
before that ends. It reads the file a range at a time, so a long film starts
without being fetched whole. A span
of it is annotated with a time and no quote, and with no text to wait for.
`@xynolog/react-ui` plays a recording and has no timeline: it neither shows a span
nor marks one. An application that shows or marks spans gives `ResourceViewer` a player of its
own, in `browseRenderers` to show spans and in `annotateRenderers` to mark them.
The Swift SDK writes the selector of a span and reads one (`mediaFragment` and
`mediaPart`), and no other SDK has a function for either.

**Stored types** (`none`, `none`) are catalogued, named and downloadable.
Stored text types additionally decode, so they are embedded and searchable while
never being rendered or annotated: a deliberate combination, not an oversight.

## Time-based media: what the model must absorb

`audio/*` and `video/*` can be played and annotated, and have no text: nothing they
say is embedded, searched or quoted. Transcripts would change that, and they are a harder
case than PDF, not an easier one. This section says which parts of the model
carry over unchanged and which parts are genuinely load-bearing decisions, so
that the first person to implement it does not discover them one at a time.

The anchoring mechanism is settled by standards rather than by us: **W3C Media
Fragments** gives `#t=start,end` for time and `#xywh=` for space, and the two
**combine** — which is what a video annotation needs, since a region on screen
exists only during an interval. That is the `media-fragment` model.

### What carries over unchanged

- **The artifact's shape.** `AnchoredText { text, items }` already says
  *"the text from `start` to `end` of `text` lives at this position"* and is
  deliberately indifferent to what "position" means. Text offsets, page
  rects, time intervals, and time-plus-rect are four coordinate spaces over one
  structure. The type survives; only `PdfTextItem`'s field set is PDF-specific.
- **The inverse pair.** `locate` (span → position, for a model that quoted text)
  and `textUnder` (position → span, for a human who selected a region) are the
  same two directions over a transcript. "What was said between 10s and 20s" is
  `textUnder` with a temporal region.
- **The three-way source classification.** A PDF is born-digital, scanned, or
  hybrid. Audio and video are the same shape: an embedded caption track
  (WebVTT, CEA-608) is the native text layer, ASR is the OCR, and a partially
  captioned file is the hybrid. The cost split is identical — one source is free
  and exact, the other is expensive and approximate.
- **How the text is kept.** Read once, by a job, and added to the resource as
  its anchored text, named by the bytes it was read from; read from there by
  everybody else; replaced by a person where it is wrong. ASR on a three-hour
  recording makes this *more* necessary than OCR did, not less.
- **Annotating that waits for the text.** With no text to wait for, a viewer
  that has a timeline can annotate a recording as soon as it is open. With a transcript, a place in
  time would be annotatable once the viewer holds it, as a rectangle on
  a PDF is once it holds the text: a quote is captured when the annotation is
  made. An embedded caption track is readable in the browser through
  `TextTrack`, as a PDF's text layer is through pdf.js — and the PDF path
  does not read it there, because a second reader is a second answer to keep
  in step. The same holds here: one text, with a caption track playing
  the text layer's role and ASR playing OCR's.
- **Selectors fixed at birth.** Unchanged, and for the same reason.

### What does not carry over

These are the real decisions. Each one is a place where the PDF model gives no
answer. The first is made, and the other four come with transcripts.

1. **`anchoring` cannot name one dimension at a time.** Audio is temporal. Video is temporal
   *and* spatial at once — a rectangle on a frame during an interval. A
   `'temporal'` alongside `'spatial'` handles audio and fails on video. Media
   Fragments composes its two dimensions rather than enumerating their
   combinations, and this axis follows it: `media-fragment` is the one value for
   both, and what an annotation's own value holds says which dimensions it uses.

2. **"One text for the bytes" breaks.** The bytes of a display have one anchored
   text, and a corrected one takes its place. A recording can have several
   transcripts that are all
   valid simultaneously: what was said, translations of it, output
   from a second engine. The content checksum alone cannot distinguish
   them, so the text needs a variant dimension — and "which transcript is *the*
   transcript" becomes a question the PDF path never had to ask.

3. **Speaker attribution has no PDF analogue.** Diarization attributes text to
   speakers, and overlapping speech means two segments legitimately cover the
   same interval with different text. `textUnder(rect)` on a page has one
   correct answer; "what was said between 10s and 20s" may have two, and
   flattening them into one string loses the fact that they were simultaneous.
   This is the transcript version of the multi-column reading-order problem, and
   it is worse: with columns, one linearization is defensible.

4. **Time is continuous where offsets are discrete.** A word occupies a
   real-valued interval, silence maps to no text, and music maps to no text. A
   coverage rule for "is this word inside the selection" needs a temporal
   analogue of `RUN_COVERAGE_THRESHOLD`, measured across genuinely different
   material (fast speech, overlapping speakers, long pauses) before a value is
   fixed.

5. **The whole-resource record comes under real size pressure.** A ten-page
   scan's map is small enough that decoding all of it to answer a question about
   one page is acceptable. A three-hour transcript is not. The deferred option —
   group the geometry by page while keeping one `text` string — has an obvious
   temporal counterpart in windowing by time, and time-based media is the case
   that forces the decision.

## Adding a media type

Add the row to the registry's module, `protocol/definitions/tables/media_types/registry.ml`,
and run protocol's `make generate`; the build will tell you what else is required. Then
decide each axis knowingly:

- **`anchoring` is the irreversible one.** Every annotation created against the
  type inherits it, and selectors are fixed at birth. Choosing `spatial` commits
  you to geometry-first anchoring and to a text-recovery story if quotes are
  wanted; choosing `text-selector` commits you to the text being the bytes. A
  time-based type takes `media-fragment`. A row that understates
  its anchoring model is not something later annotations can be migrated off.
- **`textSource: 'none'` is a valid destination**, not a placeholder. It means
  no embedding, no search, and no AI detection for that type.
- **A text that costs real time to read is `derived`.** A job reads it once and
  adds it to the resource as its anchored text, and everybody reads that. The
  Steward asks for the job by itself, and it waits in the queue until there is a
  worker that reads the type. The PDF path is the reference implementation.
- **Row order matters** for extension lookup: `.xml`, `.yaml`, `.js`, `.ts` and
  `.webm` collide, and resolve to the first row declaring them.

## Related

- **[ANCHORING.md](ANCHORING.md)** — the anchoring pipeline in depth.
- **[../../protocol/contract/W3C-SELECTORS.md](https://github.com/xynolog/protocol/blob/main/contract/W3C-SELECTORS.md)** — the selector types, and which apply to which anchoring model.
- **[../../protocol/contract/ARCHIVIST.md](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md)** — how a text is added to a resource, and which one the resource shows.
- **[../../protocol/contract/STEWARD.md](https://github.com/xynolog/protocol/blob/main/contract/STEWARD.md)** — how it is seen that a resource lacks its text, and what is asked for.
- **[../../protocol/contract/TRANSPORT-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/TRANSPORT-CONTRACT.md)** — where the artifact crosses a process boundary.

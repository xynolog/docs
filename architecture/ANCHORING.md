# Anchoring

How an annotation knows *where* it points, and how a document that has no
machine-readable text still gets annotated.

An annotation is an event over an immutable resource. It never edits the
resource, so the only thing tying it to a place in that resource is its
**selector**. What can serve as a selector depends entirely on what the resource
offers a reader: a Markdown file offers offsets into its text, counted in code
points; a scanned page offers nothing at all until something recovers it.

This doc is the pipeline that closes that gap.

## The shared vocabulary: `AnchoredText`

Everything below produces or consumes one type, in `@xynolog/core`:

```ts
interface AnchoredText { text: string; items: PdfTextItem[] }
interface PdfTextItem { start; end; page; x; y; width; height }
```

Text, paired with the geometry that indexes it. `items[i]` says *"code points
`start`..`end` of `text` are drawn at this rectangle on this page"*: `start` and
`end` are offsets, which count Unicode code points from the start of `text`, as
every text offset does.

**Only the coordinate space varies by medium.** The shape does not:

| Medium | Coordinates | Producer |
|---|---|---|
| text / markdown | code-point offsets | decode |
| PDF, born-digital | page + rect | text layer |
| PDF, scanned | page + rect | OCR |
| PDF, Xynolog-generated | page + rect | text layer, by the job that made it |

Coordinates are PDF points with the origin at the **bottom-left** of the page,
Y increasing upward. The flip to canvas pixels happens in the browser; the
server has no canvas.

## Two directions over one map

`@xynolog/core`'s `pdf-anchoring.ts` holds an inverse pair, and which one runs depends
on who is annotating.

```
locate(anchored, start, end) → rects     a model quoted text; find its geometry
textUnder(anchored, rect)    → string    a person drew a box; find its text
```

**`locate` serves AI detection.** A model returns `{ exact, start, end }` over the
extracted text, `start` and `end` being offsets in code points like the items'
own; `annotationOfSpan` turns that span into one `FragmentSelector` per line,
plus a `TextQuoteSelector` carrying the quote.

**`textUnder` serves manual annotation.** The canvas hands it the rectangle the
user dragged, and the answer becomes the `TextQuoteSelector` on an otherwise
geometry-only annotation. Without it a hand-drawn annotation is a rectangle with
no memory of what it was drawn around: the panel entry is blank, search over
annotation text misses it, and an export has nothing to print.

Both emit **selectors fixed at birth**. Nothing ever revises an annotation's
target — see *Why targets never change* below.

### `RUN_COVERAGE_THRESHOLD`

`textUnder` counts a word as covered when the rectangle overlaps **≥50% of that
word's area**, not on any intersection.

Any-intersection is the obvious rule and it does not survive a hand-drawn box.
Word boxes run ~10pt tall at 12pt line pitch, leaving roughly **2pt of headroom
between lines** — so a couple of points of overshoot, less than the height of a
comma, pulls in fragments of the lines above and below. Measured across three
real books, any-intersection is exact only while the box is machine-tight; 0.5
is the only threshold that holds on both loosely- and tightly-set typography,
from about 1pt under to 4pt over.

The same constant carries skew tolerance. Page tilt does not reach the
items — the recognizer deskews and snaps word boxes to the baseline — but if it
did, 0.5 holds to a quarter of a degree where any-intersection is already
failing most of the time.

## The pipeline

```
ask       the Steward follows the record: a PDF has no text of the bytes it has
          └─ job:ask → a yield job for its anchored text, in the dispatcher's queue
read      a worker claims it, and reads the PDF: its text layer, or OCR where a page is a picture
          └─ POST /resources/{id}/representations   rel: anchored-text, contentChecksum: the PDF's
record    the Archivist files it in the working tree and records yield:representation-added
follow    the Smelter indexes it, and a viewer that has the PDF open reads it
browser   browse.resourceAnchoredText()   every PDF and every image; pdf.js only draws
          └─ no annotating until the text is held; not-yet → read when the record says one was added
drag      textUnder(map, rect) → [FragmentSelector, TextQuoteSelector]
```

**The text is one of the resource's files.** A resource's anchored text is a
representation of it, whose `rel` is `anchored-text` and whose
`contentChecksum` says which bytes it was read from. It belongs to the record:
the Archivist files it in the working tree, [beside the resource's events and
named by that checksum](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#the-working-tree), and
the log says who added it, when, and with which programs it was read. A
resource shows the text of the bytes it has now, and no other. New bytes take
the old text out of its description, and bytes that come back bring theirs with
them.

**A reader asks for it by its type.** The resource's own address gives the text
to a reader whose `Accept` names it:

```sh
curl -H "Authorization: Bearer $TOKEN" \
     -H 'Accept: application/vnd.xynolog.anchored-text+json' \
     "$GATEWAY/resources/$RESOURCE_ID"
```

The Archivist chooses the text that was read from the bytes the resource has
now. Where there is none, the answer is a `406` whose `code` says why. With
`not-yet`, a worker may still add one. With `no-such-type`, none comes while the
resource is of this type. `Accept: application/ld+json` at the same address
gives the resource's description.

**A rule asks for it, and a worker reads it.** The Steward
follows the record. Where a resource's text has to be
read out of its bytes and nobody has done it, the Steward asks the queue for a
job, for whoever made the resource. The worker asks no model for it. It opens
the PDF, and reads a scanned page with `tesseract`, each in a
process of its own, since the PDF is somebody else's file. A scanned page is
read in the language the resource states, and in English where it states none.
It adds what it read, or a decline that says why there is no text. One is
`language-not-taken`: the PDF is nothing but scans, in a language the worker has
no data for, and it is not read as another. A PDF that a worker
generates gets its text from the job that makes it.

**Anyone who may add a file may add a text, or correct one.** A correction
names the text it replaces. It is what is searched and quoted from then on, and
the text before it is an earlier version of the same file.

**The browser reads no page itself, not even one it could.** pdf.js, which
draws the pages, can also report a born-digital page's text layer, and a canvas
that used it would have a quote without asking anyone. It would also be a
second reading of one page, to be kept quoting the same words for the same
rectangle forever. So the canvas asks for the resource's anchored text for
every PDF, and pdf.js is never asked for a page's text.

**A viewer annotates only while it holds the text.** The quote is cut when an
annotation is made and never again, so a rectangle drawn without the text
would keep no quote. A viewer asks for the text when it opens a resource, and
nobody can draw on it until an answer gives it the text. What it does with
each answer:

| Answer | What the viewer holds | Annotating |
|---|---|---|
| `extracted` | the text, which may be empty | on |
| `no-map` | a text that is empty: this media type has none | on; a shape has no quote |
| none yet, or `not-yet` | nothing | off; it says it is waiting |
| `declined` | nothing | off; it says the text could not be read |
| an ask that failed | nothing | off; it says the text could not be read, and asks again when the resource is next answered |

A document just uploaded has no text until a worker has read it. A read never
waits for that: it answers `not-yet`. The viewer follows the resource itself
(`browse.resource`), which is told of each file the resource gains and each
change of its bytes, so it reads the text once there is one, and reads again
when the text is corrected. It needs no timer.

An image is asked about as a PDF is. Its answer is `no-map`, so an image opens
for annotating when that answer arrives. A text resource is not asked about:
its viewer shows the decoded text itself, so it holds the text whenever there
is anything to select.

**Reading never derives.** A read that finds no text says so. OCR in a request
path is the thing this design exists to avoid.

**Without the text, nobody annotates by hand.** A PDF whose text was declined
cannot be drawn on, and neither can one that no worker has read yet: while no
worker runs, a new PDF stays so. An annotation with geometry and no quote is
made only where the text is held and has nothing under the shape: a media type
with no text, a document read and found empty, a rectangle over a margin.

### Why the text is kept in the record

OCR costs roughly **2.9 seconds per scanned page**, and many read the same
document: five detection motivations, each its own job, the Smelter, and every
viewer that opens it. So it is read once, and all of them take that one text.

It is a file of the resource, and not something derived beside it, because
nothing else gives the same text back. Another version of an engine reads a
scan otherwise, a person may have corrected it, and annotations quote it. So it
is kept and committed with the rest of the record. The vector index, which is
made from it, is what can be rebuilt.

## Why targets never change

The obvious design for scanned pages is asynchronous enrichment: annotate now,
recognize later, patch the annotation with the quote when it finishes. That
needs mutable annotation targets, and the event log has no vocabulary for one —
the stored events are `mark:added`, `mark:removed`, `mark:body-updated`,
`mark:entity-tag-*`, `mark:archived`/`unarchived`, and none touches a target.

It is also unnecessary, because it has the order backwards. The text is read as
soon as a worker is free after the PDF is added, and nobody draws a rectangle
before the viewer holds it. So the quote is computed before the annotation is
created, for a scanned page exactly as for a born-digital one.

So: no new stored event, no mutable targets, and an annotation born without a
quote keeps none. A text that is corrected changes no annotation: each keeps
the quote it was made with. Annotations are events over an immutable
resource, not edits to it.

## A PDF that Xynolog generates

A PDF that Xynolog *generates* knows its own layout: it does not recover
geometry, it chose it. That geometry is **in the PDF**, in its text layer. The
job that made the PDF reads its text out of that layer, as it would any PDF's,
and adds it. There is no map of another kind.

Writing a map into a PDF we did **not** author is not an option: it changes the
bytes, hence the checksum, and those bytes are new content, which has no text
until somebody has read it.

## Where the code is

| Concern | Location |
|---|---|
| `AnchoredText`, `locate`, `textUnder`, the threshold | `@xynolog/core` — `pdf-anchoring.ts` |
| Which file is a resource's text, and reading its bytes | `@xynolog/core` — `anchored-text.ts` |
| Detection's geometry tail | `@xynolog/core` — `annotationOfSpan`, in `annotation-builders.ts` |
| Holding the text for a viewer, and following it | `@xynolog/react-ui` — `hooks/useAnchoredText.ts` |
| The PDF canvas | `@xynolog/react-ui` — `PdfAnnotationCanvas.tsx` |
| The image canvas | `@xynolog/react-ui` — `SvgDrawingCanvas.tsx` |

Those are the client's side. Protocol states what each service does with a text:

| Concern | Service | Stated in |
|---|---|---|
| Asking for a text that is not there | the Steward | [`rules.ml`](https://github.com/xynolog/protocol/blob/main/definitions/tables/steward/rules.ml), and [STEWARD.md](https://github.com/xynolog/protocol/blob/main/contract/STEWARD.md) |
| Reading a PDF, and adding its text | a Worker service | [WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#giving-a-resource-its-text) |
| Taking a text in, and filing it | the Archivist | [ARCHIVIST.md](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md#the-working-tree) |
| Indexing one | the Smelter | [SMELTER.md](https://github.com/xynolog/protocol/blob/main/contract/SMELTER.md) |

`@xynolog/core` holds what *reasons over* a map, and a Worker service what
*produces* one. The split is not cosmetic: the browser needs `textUnder` at
drag time, and producing a map takes a program that opens PDFs, the
`tesseract` program and a disk to hold the PDF.

## Related

- **[../../protocol/contract/W3C-SELECTORS.md](https://github.com/xynolog/protocol/blob/main/contract/W3C-SELECTORS.md)** — the selector types an annotation may carry, which apply to which media, and how a reader takes a resource's anchored text.
- **[ACTOR-MODEL.md](ACTOR-MODEL.md)** — the actors.
- **[../../protocol/contract/ARCHIVIST.md](https://github.com/xynolog/protocol/blob/main/contract/ARCHIVIST.md)** — how a text is added to a resource, and which one the resource shows.
- **[../../protocol/contract/STEWARD.md](https://github.com/xynolog/protocol/blob/main/contract/STEWARD.md)** — how it is seen that a resource lacks its text, and what is asked for.
- **[../../protocol/contract/WORKER-SERVICE.md](https://github.com/xynolog/protocol/blob/main/contract/WORKER-SERVICE.md#giving-a-resource-its-text)** — how a worker gives a resource its text.
- **[../../protocol/contract/TRANSPORT-CONTRACT.md](https://github.com/xynolog/protocol/blob/main/contract/TRANSPORT-CONTRACT.md)** — `IContentTransport`, where the map crosses a process boundary.

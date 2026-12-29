# What an analyst does

This page takes the work in the order it usually goes: find or add a resource, read it, annotate it, link it, and generate from it. The commands are the terminal's. Most of the same work can be done in Xynolog Desktop's windows, and by an AI application with the tools of `xynolog mcp`. [README.md](README.md) introduces the three, and signing in.

A **resource** is anything a knowledge base holds: a document, an image, a PDF, any file. Every resource and every annotation has an id, which the listings print and the other commands take.

Run a command in the knowledge base's directory, or say which knowledge base you mean: `--root <path>` for one on this machine, `--repo <owner/name>` for one in a codespace. `xynolog <command> --help` lists every option.

## Find a resource

```bash
xynolog match --search "harvest 1891"   # by name, by file path or by entity type
xynolog browse --entity-type Person     # those of one entity type
xynolog browse                          # those of any
```

When nothing matches by name, a search answers with resources that discuss the subject instead. Each command lists 20, unless `--limit` says otherwise.

## Add a resource

```bash
xynolog yield --upload letters/1891-10-02.md --name "Letter of 2 October 1891"
```

The file has to be in the knowledge base's directory, because its content belongs to the repository. Commit it, together with the events the upload adds to [the knowledge base's own folder](../operator/PROJECT-LAYOUT.md#the-event-log).

Any type of file can be added. What you can do with it afterwards depends on the type:

| Type | What you can do |
|---|---|
| Markdown, plain text, HTML, JSON | Read it, and annotate passages of its text |
| PNG, JPEG | Look at it, and annotate regions |
| PDF | Read it page by page. Once a worker has read its text, annotate regions, or have a worker annotate it |
| Anything else | Keep it with the rest, and download it |

The terminal annotates passages of text. To draw a region, use Xynolog Desktop.

### Scans, and the language they are in

A scanned PDF is pictures of pages, with no text of its own. A worker reads the letters off each picture, in the language the resource states. Read in another language, letters come out wrong: a German scan read as English loses its ä, ö, ü and ß. So state the right language when you add one:

```bash
xynolog yield --upload letters/brief-1891.pdf --language de
```

| Where you add it | The language it gets |
|---|---|
| The terminal | The one `--language` names. Without it, the one your computer is set to, and the command says which |
| Xynolog Desktop | The one in the **Language** field of the window you add it in. The field may start at English whatever the scan is in, so look at it first |
| An AI application, through `xynolog mcp` | The one it states. Without it, the one your computer is set to |
| A script | The one it states. A scan that states none is read as English |

**It can't be changed afterwards.** If it was wrong, add a copy of the file, under another name, with the right one.

- **Which languages can be read:** every one that the Language field offers. A tag that says more, such as `de-AT`, is read as its language.
- **Chinese** is read in simplified characters. For traditional ones, state `zh-Hant` in the terminal: the field has one entry for both.
- **A scan in any other language is not read,** because letters guessed from another language would be wrong. You can still open it, but nobody can search its text or draw on its pages. A worker asked to annotate it makes nothing, and says that it is a scan in a language whose text can't be recognized.
- **A page that has text of its own** is read as it is, whatever the language. In a PDF with both kinds of page, only the scanned ones go by the language, and where they can't be read, the rest still is.
- **A scan that already has a text keeps it.** Nothing is read again because a language can be read now.

## Read and annotate

```bash
xynolog browse <resourceId>                 # its name, entity types and number of annotations
xynolog browse <resourceId> --annotations   # its annotations
xynolog mark <resourceId> --quote "the whole crop was lost" --body-text "The second bad year in a row."
```

A resource's content is a file in the repository, which any program can open.

An annotation has a **motivation**, which says what it is for:

| Motivation | What it records | In the terminal |
|---|---|---|
| **Highlight** | This passage matters | `--quote <text>` alone |
| **Comment** | A note on the passage | add `--body-text <text>` |
| **Assessment** | A judgement of the passage | add `--body-text <text> --motivation assessing` |
| **Tag** | What kind of passage it is | add `--entity-type <name>` |
| **Reference** | The passage refers to something | add `--link <resourceId>` when you know what, or `--motivation linking` when you don't yet |

With no `--quote`, the annotation is on the resource as a whole. To remove one:

```bash
xynolog mark --delete <annotationId> --resource <resourceId>
```

## Let a worker annotate, then review

The knowledge base's worker can read a whole resource and annotate it, with one motivation at a time:

```bash
xynolog mark --delegate <resourceId> --motivation linking --entity-type Person --entity-type Place
```

| `--motivation` | What you can set |
|---|---|
| `highlighting` | Instructions, and a density: how many annotations to aim for in each 2,000 words |
| `commenting` | The same, and a tone: `scholarly`, `explanatory`, `conversational` or `technical` |
| `assessing` | The same, and a tone: `analytical`, `critical`, `balanced` or `constructive` |
| `tagging` | A tag schema and its categories, which `xynolog browse --tag-schemas` lists |
| `linking` | The entity types to look for, and `--descriptive` to catch phrases such as "the senator" as well as names |

`--source-language` says which language the resource is in, and `--language` which one to write the annotations in, each as a tag such as `fr`. A highlight has no words of its own, so `highlighting` takes only the first.

The command shows the pass's progress and says what it made. An AI application can cancel a pass, with the `job_cancel` tool. The pass stops after the part of the resource it is working on, and what it had made by then stays.

What a pass makes are ordinary annotations, like your own. Read them, and delete the ones you don't want.

## References

A reference may start as a **stub**: the passage is marked, but nothing is linked. To link it, look for what it refers to:

```bash
xynolog match <resourceId> <annotationId>                     # what it could refer to, the likeliest first
xynolog bind <resourceId> <annotationId> <targetResourceId>   # link it
```

`match` works from the context of the passage: the text around it, the annotations beside it, what cites the resource, and its neighbourhood in the graph. `xynolog gather <resourceId> <annotationId>` shows you that context.

When the knowledge base holds nothing suitable, the worker can write it from the same context. The reference is linked to the new resource:

```bash
xynolog yield --delegate <resourceId> <annotationId> --title "The harvest of 1891" --storage-uri file://topics/harvest-1891.md
```

`xynolog bind <resourceId> <annotationId> --unbind <targetResourceId>` takes a link away.

## Generate a resource from another

```bash
xynolog yield --delegate <resourceId> --title "The letters in brief" --task summary --storage-uri file://summaries/letters.md
```

The worker writes it from the resource and its neighbourhood in the graph. `--prompt` tells it what you want, and `--language`, `--task` and `--structure` set the language, the purpose and the shape.

The new resource records that it was derived from the other one. A generation cancelled before it saves the resource makes nothing. One that has begun to save it finishes.

## Entity types and tag schemas

Entity types are the knowledge base's own words for what its resources and references are, such as Person or Place. Tag schemas are the frameworks a tagging pass works by.

```bash
xynolog browse --entity-types                 # the entity types it has
xynolog browse --tag-schemas                  # the tag schemas it has, with their categories
xynolog frame --entity-type Harvest           # add an entity type
```

A tag schema is added by an AI application, or [by a script](../builder/skills/xynolog-tag/SKILL.md).

## Follow what happens

`xynolog listen` prints the knowledge base's events as they arrive.

What has happened is in the repository: every event, with who did it and when. See [Your knowledge base is files you own](../FILES-YOU-OWN.md).

## Archive a resource

An archived resource leaves the listings, and nothing is deleted. An AI application archives one with the `mark_archive` tool, and a script does it with the SDK.

## See also

- [The launcher's manual](https://github.com/xynolog/cli/blob/main/README.md): every command
- [Builder docs](../builder/README.md): doing the same work from code

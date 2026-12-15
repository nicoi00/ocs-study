# Adding a course

A course is one JSON file in `content/`, plus one entry in `content/index.json`.
No JavaScript. The study engine — the 9-day plan, line-by-line learning, mock
board, flashcards, ordering, timed drill and the hands-free Drive mode — reads
whatever the pack gives it.

## 1. Register it

Add to `courses` in `content/index.json`:

```json
{
  "id": "blc",
  "title": "Basic Leader Course (BLC)",
  "short": "BLC",
  "branch": "Army",
  "kind": "NCO school",
  "ready": true
}
```

`id` is the filename and the URL (`#/blc` loads `content/blc.json`). Leave
`ready: false` and the course is listed as not built yet and can't be opened.

## 2. Write the pack

`content/blc.json`:

```json
{
  "id": "blc",
  "title": "Basic Leader Course",
  "short": "BLC",
  "reqLabel": "Required Knowledge",
  "reqTag": "★ Required Knowledge",
  "authority": "TC 7-22.7 / your course handbook",
  "recitals":  [ ... ],
  "sequences": [ ... ],
  "facts":     [ ... ],
  "plan":      [ ... ]
}
```

### recitals — things recited word for word

```json
{ "id": "ncocreed", "title": "NCO Creed", "ref": "TC 7-22.7",
  "lines": ["No one is more professional than I.", "..."] }
```

One sentence or clause per line. Lines are the unit of everything: the build-up
mode adds one at a time, fill-in-the-blank hides words inside them, and Drive
reads them back one at a time.

Optional, for items a board calls one piece at a time:

| field | meaning |
|---|---|
| `partial` | prompt for a single line, e.g. `"General Order number {n}."` — the board asks for one line instead of the whole item about half the time |
| `linePrefix` | how a numbered line is read aloud, e.g. `"General Order {n}. "` so `"1. I will guard…"` is spoken as `"General Order 1. I will guard…"` |
| `noArticle` | `true` when the title shouldn't take "the" — `"Marshall's Definition"`, not `"the Marshall's Definition"` |

`{n}` is the line number, `{roman}` is `I`–`VI`, `{word}` is `one`–`six`.

### sequences — ordered lists

```json
{ "id": "tlp", "title": "Troop Leading Procedures", "ref": "ADP 5-0",
  "steps": ["Receive the Mission", "Issue the Warning Order", "..."] }
```

These feed the Order tab (drag into sequence) and are recited as numbered lines.

### facts — flashcards and multiple choice

```json
{ "cat": "Courtesies", "q": "How is a candidate titled?",
  "a": "\"Officer Candidate (Last Name)\"",
  "w": ["\"Candidate (Last Name)\"", "\"Cadet (Last Name)\""],
  "req": "B-7" }
```

`w` holds wrong answers for the timed drill; without it the fact is flashcards
only. `cat` groups them in the Cards tab. `req` marks it as required knowledge
and tags it with a reference.

### plan — the day-by-day schedule

```json
[ { "t": "Foundations", "ids": ["ncocreed", "L-tlp"], "note": "Short items first." } ]
```

`ids` are recital ids, and sequence ids prefixed with `L-`. An empty `ids` makes
a review or mock-board day. The plan's length sets the countdown.

## Rules of thumb

- **Check the distribution statement first.** US government works carry no
  copyright, but public domain is not the same as publicly releasable — a pub
  marked CUI/FOUO or Distribution B–F doesn't belong on a public site even
  though nobody owns the copyright. Unit SOPs usually fall here.
- **Cite the source in `ref` and `authority`** so anyone can check a line
  against the publication. The engine shows `ref` on every item.
- **Don't reproduce controlled test items.** ASVAB, SIFT and AFOQT item banks
  are not published; practice material has to be written from the public topic
  outlines.
- **No DoD seals or unit crests** in the branding — separate statutes from
  copyright, and they imply endorsement.

## The home screen: a track, or a plan

A pack carries one of two shapes, and the Plan tab picks whichever it finds.

A `plan` is a countdown of numbered days to a date, which suits board prep.

A `track` is stages of preparation, which suits getting ready to attend a course —
nothing about it is due on one date:

```json
"track": { "title": "Getting ready for OCS", "sub": "…",
  "stages": [ { "id": "before", "t": "Before you report", "why": "…",
                "lists": ["pack-winter"], "cats": ["Fitness"], "items": "*" } ] }
```

`cats` are fact categories, `lists` are checklist ids, `items` is a list of recital or
sequence ids (or `"*"` for all of them). A stage is done when every unit under it is:
a card answered right twice running, an item board-ready, a checklist row ticked.

A checklist may sit in more than one stage — the room list is both an arrival task and a
daily standard. Each stage counts it, but the headline total counts every unit once.

## Checklists

A pack may carry a `checklists` array. Each entry becomes a tickable list in the Kit tab,
which only appears for courses that have one:

```json
{ "id": "pack-winter", "title": "Packing list — Winter Accelerated",
  "src": "Appendix I", "kind": "packing", "note": "shown under the title",
  "groups": [ { "name": "ISSUED CLOTHING",
                 "items": [ { "q": "10-pair", "t": "Socks, Wool, Boot", "n": "a warning" } ] } ] }
```

`q` (quantity) and `n` (note) are optional; `t` is the item. Ticks are keyed by the item’s
own text rather than its position, so adding or re-ordering items never moves someone’s ticks.
They are stored with the rest of that course’s progress, so the backup code carries them.

Transcribe quantities from a source table with a geometry-aware extractor and check a rendered
page before you trust it. A plain text dump of a multi-column table can slide the quantity
column off its items, which looks plausible and is wrong.

## Working from a source document

Put the document in `source/` — that folder is gitignored, and so are
`*.pdf` and `*.docx` anywhere in the repo. Check its cover page first:

- **Distribution A / unmarked** — the content can be published.
- **CUI, FOUO, or Distribution B–F** — the document stays local. Distilled
  study questions in your own words can still be published, but no verbatim
  text, no forms, no rosters, no names or phone numbers, and nothing that only
  makes sense as a copy of the document.

Distilling means writing what a candidate has to *know* as a question and an
answer, not transcribing paragraphs. "How many demerits before a board?" is
study material. A scanned page is a copy.

## Checking your pack

```powershell
python -c "import json;d=json.load(open('content/blc.json',encoding='utf-8'));print(len(d['recitals']),'recitals',len(d['sequences']),'sequences',len(d['facts']),'facts')"
```

Then serve the folder and open `#/blc`:

```powershell
python -m http.server 8777
```

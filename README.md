# Course Prep

Memorization and board practice for military courses, schools and selection
tests. Pick a course, learn each item line by line, then let a mock board call
them at random until you can recite cold.

**Use it:** https://nicoi00.github.io/ocs-study/

Progress is saved in your own browser — no account, nothing uploaded. The
catalog page has a backup code and file so you can move it between devices.

## What it does

- **Plan** — a day-by-day schedule with a countdown to your board or test
- **Learn** — first letters, fill in the blanks, build up a line at a time, then cold recall
- **Board** — random calls, graded out loud with the microphone
- **Cards / Order / Drill** — flashcards, put a list in sequence, timed multiple choice
- **Drive** — hands-free audio for the car: it calls an item, leaves silence to recite into, then reads it back. Say “hint”, “skip”, “repeat”, “check”, “pause” or “stop”. Keep the phone plugged in; the screen has to stay on.

## Courses

| Course | Status |
|---|---|
| ARNG Officer Candidate School | Ready |
| BLC / ALC / SLC, promotion board | Needs content |
| Air Assault, Airborne, BOLC | Needs content |
| ASVAB / SIFT / AFOQT practice | Needs content |

The engine is course-agnostic: a course is one JSON file and no code. See
[CONTENT.md](CONTENT.md) to add one — it also covers what may and may not go on
a public site.

## Running it locally

The course packs are fetched, so it needs to be served rather than opened off
the disk:

```powershell
python -m http.server 8777
```

Then open http://localhost:8777.


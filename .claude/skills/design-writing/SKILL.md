---
name: design-writing
description: Use when writing or changing any words in ProxyCut, such as a button, menu item, heading, hint, error, tooltip or help text, so that the app keeps one voice and one name for each thing.
---

# Words in the app

Plain and short, for someone who plays Magic and has never made a print file.

## Rules

- **Sentence case** everywhere: "Add card", "Search by name", "Get deck". Names keep their capitals: ProxyCut, Archidekt, Silhouette Cameo, PDF.
- **Buttons start with a verb** and say what happens: "Load deck", "Make correction set". Not "OK" or "Submit".
- **One name for one thing**, on the button, in the title of what it opens, and in Help.
- **Cancel** leaves without doing something. **Close** leaves when there is nothing to undo.
- **Errors** say what happened and what to do next. They do not blame anyone or show a code.
- **Hints** say what a choice changes on paper, not how it works.
- No em dashes. No exclamation marks. "You", not "the user".

## Names

| Say | Not |
|---|---|
| deck, decklist | list, project |
| page (on screen), sheet (paper) | either one for both |
| copy, copies | instance |
| art, version | image, printing |
| upscale | enhance |
| bleed, cut marks, Cameo marks | crop area, registration marks (only when naming the setting in Silhouette Studio) |
| two-sided | double-sided, DFC. "Double-faced" is only for the card itself |
| Simple view, Advanced view | basic mode, expert mode |

## When words change

Search `src`, `tests` and `README.md` for the old words, with Help (`helpTopics.tsx`) and the tour (`tourSteps.ts`) in mind. Leave old lines in `CHANGELOG.md` as they are, because they describe the app at that time.

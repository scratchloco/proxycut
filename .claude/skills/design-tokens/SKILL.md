---
name: design-tokens
description: Use when choosing, adding or changing a color, text size, corner, control height, gap, shadow, layer or breakpoint in ProxyCut, or when tests/designSystem.test.ts fails on a style.
---

# Design tokens

The tokens are at the top of `src/ui/styles.css`, and their values are only there. This page says which one to pick. Rules below `:root` never have a color of their own, and only use the sizes listed here.

## Color

Pick by meaning, never by how it looks. `light-dark()` gives each token its two modes, so a rule never checks the mode.

| For | Token |
|---|---|
| Panels, buttons and fields | `--surface` |
| The space behind the pages, and quiet fills | `--canvas` |
| Text, and quieter text | `--text`, `--muted` |
| Lines that only separate | `--line` |
| Outlines that show where a control is | `--control-line`, never `--line` |
| Links, and what is chosen | `--accent` |
| The fill of what is pointed at or chosen | `--accent-soft` |
| The fill of what is pointed at right on the canvas | `--canvas-hover` |
| Checkboxes, sliders and progress bars | `--accent-core` |
| The main button, and a switch that is on | `--primary` with `--on-primary` |
| Keyboard focus | `--focus` |
| Done, and not done | `--good`, `--bad`. Icons and dots only |
| Errors, and deleting | `--danger` |
| A notice that needs a decision | `--warning-soft` with `--text` |
| Anything on the drawing of a sheet | `--paper-*` and `--ink`. Paper is white in both modes |
| On top of card art | `--overlay-*` |
| The logo | `--logo-*`. Change the files in `public/` at the same time |

`--accent-soft` hardly shows on the light canvas (1.03:1), so a button without an outline that sits right on the canvas uses `--canvas-hover`. `--muted` text on it changes to `--text`, because it would be too light. Do not add an outline on hover. Casper found that too strong.

`#0fa387` itself is too light for text or controls on white (3.18:1) and on the canvas (2.89:1). Use `--accent`.

## Text

Quicksand. Body text is `1rem`.

| Token | For |
|---|---|
| `--type-title` | The title of a dialog |
| `1rem`, weight 600 | A heading inside a dialog, and the label of a field |
| `--type-heading` | The heading of a page of cards |
| `--type-small` | Hints, card names, tooltips and tools |
| `--type-label` | Pills, badges and page numbers |
| `--type-tiny` | Text on top of card art |

Weights: 400 for text, 500 for card names only, 600 for headings, labels and strong buttons, 700 for the logo and the current page. Numbers that change use `font-variant-numeric: tabular-nums`.

## Corners

| Token | For |
|---|---|
| `--radius-button` | Buttons, pills, badges, switches and bars |
| `--radius-control` | Fields, dropdowns, notices, and rows inside a panel |
| `--radius-panel` | Dialogs, menus and floating panels |
| `--radius-small` | Tooltips and labels on art |
| `--radius-card` | Anything shaped like a real card |

A box that wraps round buttons closely adds its padding: `calc(var(--radius-button) + 6px)`. `50%` is for true circles.

## Heights

| Token | Mouse | Finger | For |
|---|---|---|---|
| `--control` | 40px | 44px | Every button, field, dropdown and menu item |
| `--control-compact` | 32px | 44px | Rows of tools, "?" and dismiss buttons, checkbox rows |
| `--control-touch` | 44px | 44px | Icon buttons |

The base rules set these already. A new button or field needs no height.

The only other heights are the ones below. `design-accessibility` lists the ones that stay small on a phone.

- 24px: links in text, folded headings, and what belongs to one card row
- 28px: the saved pill and the page numbers
- 52px and 56px: rows with two lines, in My decks and Settings
- 58px: the deck link field on the opening page
- 64px: the tab that hides the card list

## Space

Gaps are 2, 4, 6, 8, 12, 16, 20, 24 or 28px. Start with 4 inside a control, 8 between controls that belong together, 12 between groups, and 16 to 24 between sections. 28 is only the space between pages, and `CanvasDock.tsx` has the same number.

## Depth and layers

`--shadow` is for a sheet on the canvas. `--shadow-float` is for what floats over the app.

| Layer | What |
|---|---|
| 1 | Raised inside its own part, such as a focused button |
| 2 | Page headings that stay in view |
| 3 | Tooltips and the selection bar |
| 4 | Menus, and titles that stay in view |
| 5 | The deck panel and the account menu |
| 10 | A card being dragged |

Dialogs use `showModal()`, which is above all of these.

## Screen sizes and motion

- 860px and narrower: one column, and dialogs with a title bar fill the screen. This is the main breakpoint.
- 1040px, 480px, 430px and 360px only make room in one place each. Do not add another without a reason.
- `(hover: none)` is a finger. It decides sizes, never the width of the screen.
- Movement is short (`240ms ease-out`) and only inside `@media (prefers-reduced-motion: no-preference)`.

## Changing a token

- **Additive:** a new token, or a new use of one. Nothing that exists looks different.
- **Breaking:** a token is renamed or removed, or its value or meaning changes. Search for every use, run `design-audit` before and after, and show both pictures in the pull request.

Add a token only when two places need the value and no token means the same. Name it for its purpose, not its look. Add a color to the contrast pairs in `tests/designSystem.test.ts`, with every background it is used on.

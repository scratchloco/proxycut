---
name: design-components
description: Use when adding or changing a button, field, dropdown, menu, dialog, tooltip, icon, notice, list row or screen in ProxyCut. Says which existing component to use and how each one behaves.
---

# Components

Use what is here before you make something new. Plain HTML elements already look right, because `src/ui/styles.css` styles `button`, `input` and `textarea` directly. Dropdowns use `Select`.

## What to use

| Need | Use | Not |
|---|---|---|
| The main action | `<button className="primary">` | A second one for a different action on the same screen |
| Any other action | `<button type="button">` | A class for its size or corners |
| An action inside a sentence | `<button className="link">` | `<a>` without an address |
| To delete for good | `<button className="danger">`, after a first click asked | A single click that deletes |
| A button with only an icon | `IconButton` | An icon without a `label` |
| A button with a hint or a shortcut | `TippedButton`, `TippedLink` | The `title` attribute |
| A picture inside a button or row | `Icon` | An `<svg>` of its own |
| A dropdown to pick one value | `Select` | A plain `<select>`, whose arrow is tight against the edge |
| A list of actions | `Menu` | A custom popup |
| A question or a short form | `Modal` with `className="move-dialog"` | A custom overlay |
| A window with a title and Close | `PanelDialog` | |
| A window with several pages | `TopicDialog` | Tabs |
| What a setting means | `HelpTip`, inside a `help-area` | A tooltip, which a finger cannot open |
| Something to decide or fix | `<div className="notice">` | A dialog |
| Quieter text | `className="hint"` | A lighter color of its own |

`move-dialog` is the base style of every dialog, although its name only mentions moving.

## Buttons

- One main action on a screen or in a dialog. Files that belong to it, such as the two PDFs, can share the style.
- In a dialog the main action comes first, then Cancel, inside `dialog-actions`.
- A button that is off but can be explained uses `aria-disabled`, so it keeps focus, and says why with `tip` and `aria-description`. Use `disabled` only when the reason is plain to see.
- A button that stays on uses `aria-pressed`. One that opens something uses `aria-expanded`, or `aria-haspopup="dialog"`.

## Fields

- A visible `<label>` above the field, in weight 600. Only a search or link field with a clear example can hide its label with `visually-hidden`.
- Hints go between the label and the field, and errors below it. Connect both with `aria-describedby`.
- The arrow in a `Select` is the `down` icon, 12px from the edge, the same as the text on the other side.
- Checkboxes and radio buttons go before their words, inside `<label className="field-inline">`. Related ones share a `<fieldset>` with a `<legend>`.

## Dialogs

- `Modal` closes on Escape and on a click outside. Set `data-keep-open` to a reason while a click outside would lose something.
- Focus goes back to what opened it. If that is gone, send it to the closest thing that is left.
- `CuttingQuestion` uses `<dialog>` directly, because a click outside must not answer it.

## Tooltips

- They repeat or add to a label, and nothing depends on them, because a finger never sees them.
- They open below. In the zoom controls, the selection bar and on cards they open above. Near an edge, anchor them to that side so they are not cut off.
- `title` is only for the full text of something that is cut off, such as a card name, and for hints about a field's format.

## Icons

All of them are in `src/ui/Icon.tsx`: lines, 2 wide, with round ends, on a 24 by 24 grid. Add a new one there, named for its meaning. They are 18px, or 20px in an `IconButton`. The logo, `UpscaleMark` and the drawing of a sheet are not icons, and keep their own files.

## A new component

Make one when the same markup shows up a third time, or when it has behavior that must not be copied, such as focus. Give it a comment that says what it is for, add it to the table above, and test it with axe as the other tests do.

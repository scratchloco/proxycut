---
name: design-accessibility
description: Use for every interface change in ProxyCut, before calling it done. The WCAG 2.2 AA checks that block a pull request, covering contrast, tap size, keyboard, focus and what screen readers say.
---

# Accessibility

WCAG 2.2 AA is the least that ProxyCut does. **A failure here blocks the pull request.** It is not a follow-up.

## Blockers

1. **Contrast.** Text has 4.5:1. Outlines, icons and dots that carry meaning have 3:1. Check both modes, and the color while pointed at or chosen. The logo is exempt.
2. **Not by color alone.** A state also has a shape, word or mark. The saved dot is filled for "Saved" and a ring for "Saving".
3. **Tap size.** 44px for a finger. The exceptions below never go under 24px.
4. **Keyboard.** Everything works without a mouse, in the order it shows on the screen. Dragging has a button that does the same.
5. **Focus.** The outline is 3px of `--focus`, and shows on all four sides. A bar that stays in view never covers it. Focus never disappears when its button does.
6. **Names.** Every control has one, and it starts with the words people see. A button in a row also names its card, such as "Remove Sol Ring from page 1".
7. **Announcements.** A change that is not where focus is goes to a `role="status"`. A problem goes to a `role="alert"`. Both are on the page before their text is, or they are not read.
8. **Reading order.** The order in the code is the order on the screen. Headings do not skip a level.
9. **Motion.** Nothing moves for people who asked for less.

## Smaller than 44px on a phone

These are the only ones. Each has another way to do the same thing at full size, or sits in a line of text. Do not add to the list without asking Casper.

| What | Size | Why |
|---|---|---|
| Buttons on a card in the list | 38px, or 30px on the narrowest phones | Three of them share a row with the name |
| Buttons on a card on its page | 25px | Three just fit across a card |
| The saved pill | 28px | It only repeats when the deck was saved |
| Links in text, and the set and status in a card row | 24px | They are part of a line of text |

## How it is checked

- `tests/designSystem.test.ts` works out the contrast of the tokens in both modes.
- The other tests run axe on each screen. They turn off `color-contrast`, because the test browser does not draw anything.
- `design-audit` runs axe in a real browser, with contrast, and measures tap sizes.
- By hand: go through the change with Tab, Shift+Tab, Enter, Space, arrows and Escape. Tools do not find a bad order.

## Known results that are not failures

- Low contrast on "Cut" in the logo. Logos are exempt.
- `label-content-name-mismatch` on the two cutting choices. Their name is the title, and the rest is their description.
- `target-size` on a page's "…" button while it is scrolled partly under the selection bar. Scrolling clears it, and keyboard focus scrolls it into view.

---
name: design-system
description: Start here for any change to how ProxyCut looks, reads or behaves on screen. Says what the design system is, which design skill to use next, and the steps every interface change follows.
---

# ProxyCut design system

One system for every screen, in light and dark mode, on a phone and a computer. It has three parts, and each fact lives in only one of them:

| Part | Where | Holds |
|---|---|---|
| Values | `:root` in `src/ui/styles.css` | Every color, size, corner and shadow |
| Parts | `src/ui/*.tsx` | The components screens are made of |
| Rules | These skills | When to use which, and why |

If a skill and the code disagree, find out which one is wrong and fix it in the same pull request. Do not leave both.

## Which skill to use

| The change | Skill |
|---|---|
| A color, text size, corner, height, gap, shadow or breakpoint | `design-tokens` |
| A button, field, menu, dialog, tooltip, icon or a new screen | `design-components` |
| Anything people see, tap or hear | `design-accessibility` |
| A label, message or help text | `design-writing` |
| A check of the whole app, or proof that a change is safe | `design-audit` |

Most changes need `design-components` and `design-accessibility`.

## What Casper decided

Do not change these without asking Casper. Bring a reason and an alternative.

- **Color:** Jade Emerald, `#0fa387`. The logo uses it as it is. Most other things use a shade that passes contrast.
- **Font:** Quicksand, bundled with the app.
- **Buttons:** fully rounded ends. The "…" menu button is only its icon, with nothing behind it until it is pointed at.
- **Fields and dropdowns:** rounded rectangles, not fully rounded ends. The one exception is the deck link field on the opening page, which holds its button.

## Steps for every change

1. Look for a component that already does it. Then look for a token. Only then add something new.
2. Build it in light and dark mode, on a phone and a computer.
3. Go through the blockers in `design-accessibility`.
4. Run `npm run check`. `tests/designSystem.test.ts` fails when a style leaves the system.
5. For a change that people can see, run `design-audit` and look at the pictures.
6. In the pull request, say if a token or component change is **additive** or **breaking** (see `design-tokens`).

## When a rule does not fit

Change the rule, not only the one screen. Edit the token or component, its skill, and the test together, and say why in the pull request. Never weaken the test only to make it pass.

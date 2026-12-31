---
name: design-audit
description: Use to check all of ProxyCut against its design system, before and after a change that affects many screens, or when asked for a design, consistency or accessibility review.
---

# Design audit

## 1. Rules in the code

```
npx vitest run tests/designSystem.test.ts
```

This finds values that are not tokens, icons drawn outside `Icon`, and token colors with too little contrast.

## 2. Every screen, in a real browser

Start the app with `npm run dev -- --port 5199`. In another terminal, from the root of the repository:

```
node .claude/skills/design-audit/scripts/audit.cjs /tmp/audit
```

It opens every main screen in light and dark mode, on a computer and a phone, with made-up cards, so it calls no other site. It needs Playwright, which is not a dependency of this repository. Claude's cloud sessions have it already. Add a mode, such as `phone-dark`, to run only that one.

It saves a picture of every screen in the folder, and prints:

- **axe:** accessibility failures, with contrast
- **size:** anything under 24px, and anything under 44px on a phone that is not a known exception
- **height:** a button or field whose height is not a token
- **scroll:** a screen that scrolls sideways
- **missed:** a screen it could not reach, usually because a label changed. Fix the script, because that screen was not checked

`design-accessibility` lists the results that are not failures.

## 3. What tools do not see

Look at the pictures, and compare them with ones from before the change. Check that:

- The same thing looks the same on every screen
- There is one main action
- Nothing is cut off or overlaps, above all in dark mode and on a phone
- The words follow `design-writing`
- Tab goes in the order on the screen

## 4. Report

List blockers first (see `design-accessibility`), then what does not match the system, then gaps where the system has no answer. For each: where it is, what is wrong with the measured number, and the fix. Say which fixes are breaking and which are additive. A gap ends with a new rule in a skill, and in the test if a machine can check it.

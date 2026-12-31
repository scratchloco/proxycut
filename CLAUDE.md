# Working on ProxyCut

## Design

For any change to how the app looks, reads or behaves on screen, start with the `design-system` skill in `.claude/skills`. It says which of the other design skills to use, and what blocks a pull request.

## Changelog

Every pull request adds its own line to `CHANGELOG.md`.

- Put it under the date in US Central time, newest date first. Add the date if it is not there yet. If the pull request merges on a later day, move the line.
- Use "Features" for something new people can do, and "Small changes and fixes" for everything else.
- Say what changed for the person using the app, in plain language, and end with a link to the pull request. The number exists only once the pull request is open, so add the line in a follow-up commit.
- If the change undoes an earlier one, say so on the earlier line too.
- If two pull requests conflict in this file, keep both lines.

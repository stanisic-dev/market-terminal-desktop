# 5. Repair settings on load, validate strictly on save

- Status: accepted
- Date: 2026-12-09

## Context

`settings.json` is a plain file in the user's app data folder. It can be edited by hand, written by an older version
or cut short by a crash. Refusing to start on a bad file is the worst outcome for a desktop app.

## Decision

Two paths with different strictness:

- **Load** (`Settings::from_json` + `sanitize`): never fails. Unknown keys are ignored, missing keys take defaults, a
  bad value falls back to its default, and every repair is reported. The repaired document is written back, and the
  shell shows each repair once as a toast.
- **Save** (`Settings::validate`): every problem is a field error shown under its input; nothing is written.

Schema changes go through `store::migrate` keyed on a stored `schemaVersion` (v1 → v2 moved the flat ticker keys
into a `ticker` object).

## Consequences

- A broken file costs the user one toast, not a crash.
- The UI can rely on the settings it receives being valid.
- Each migration is a unit test with the old document shape.

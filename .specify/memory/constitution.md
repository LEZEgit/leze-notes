# LEZE Notes Constitution

## Core Principles

### I. Never Lose a Word
Data safety beats every other concern. No code path may silently discard a user edit. Conflicts keep both versions. Local writes are atomic (write temp, then rename). The sync base is updated only after the remote confirms. Any change to sync logic needs tests for the affected rows of the decision table.

### II. Offline-First, Local Is the Source of Truth for the UI
The UI reads and writes local storage only. Sync is a background reconciliation process, never a precondition for reading or writing a note.

### III. The User Owns Their Data, in Open Formats
Notes are plain UTF-8 `.md` files in real folders; images are ordinary files linked by relative paths. Notes must stay fully usable without LEZE. No LEZE server, no account, no telemetry. Credentials live only in the OS keychain.

### IV. Polish Is a Feature
The app must feel at home on iOS, at the level of Apple Notes: native navigation and gestures, Dynamic Type, Dark Mode, typography first, minimal chrome. A feature that works but feels clumsy is not done.

### V. Test the Logic That Can Lose Data
The sync engine is written as pure, deterministic functions wherever possible and covered by table-driven tests, plus integration tests against an S3-compatible store (MinIO or a scratch R2 bucket). UI is verified on a real iPhone and, where possible, in a browser preview.

### VI. Small and Simple
Six-week time box. Prefer the simplest design that satisfies the spec (YAGNI). New ideas go to `/parking-lot.md`, not into code. Any added complexity must be justified in the plan.

## Technology Constraints

- No Mac is available: the iOS app is built with Expo (React Native, TypeScript) and EAS cloud builds. Any native module must build on EAS.
- Storage backends sit behind one interface so Google Drive (and others) can be added without changing the on-bucket format.
- No AI features, handwriting, iPad layout, desktop app, or Android in v1.

## Development Workflow

- Spec-driven: `/speckit-specify` → `/speckit-clarify` → `/speckit-plan` → `/speckit-tasks` → `/speckit-implement`.
- Work happens on feature branches, merged by pull request.
- Each user story must be independently testable as described in its spec.

## Governance

This constitution overrides other practices. Amendments are made by the owner, recorded here with a version bump and date. Plans must state how they comply with each principle or justify the exception.

**Version**: 1.0.0 | **Ratified**: 2026-11-30 | **Last Amended**: 2026-11-30

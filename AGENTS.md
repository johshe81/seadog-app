# SeaDog

## Working rules
- Edit code directly in this checkout. Do not create git worktrees or branches.
- Never commit or push unless the user explicitly asks. Otherwise leave all changes uncommitted for the user to review.
- Only write comments when absolutely necessary: a non-obvious why, a format/contract, or a known limitation (`ponytail:`). Never comment what the code already says, section headers, or commented-out code.
- Creating or updating a feature always includes tests covering its logic (validation, permissions, branches, state changes) in the same change. Run them before finishing: `dotnet test SeaDog.slnx` and `npm test` in `frontend/`.

## Breaking changes
- Installed apps update slowly, so every backend change must keep working with apps already released. Before finishing a change to an endpoint, SignalR message, push payload or encrypted message format, check it and tell the user whether it is breaking.
- Breaking: removing or renaming an endpoint or field, changing a type or meaning, adding a required request field, stricter validation, or a message format older apps can't read. Not breaking: new endpoints, optional request fields, extra response fields.
- Prefer a non-breaking way: add the new next to the old. If it must break, follow the release steps in `frontend/src/version.ts`, and never raise `serverRequires` unless the user confirms the new apps are in the stores.

## Backend
- `SeaDog.Server` uses Vertical Slice Architecture with Wolverine (Pattern B). Follow `.claude/skills/vertical-slice/SKILL.md`.
- Tests live in `SeaDog.Server.Tests`, mirroring `Features/<Feature>/`. Call the slice's `Handle` directly using the helpers in `Fakes.cs`; every guard clause and every appended event or outgoing message is a test case.

## Frontend
- Before using a component's props, query `docs-list` and `docs-show` on `seadog-sb-mcp`.
- Use `get-storybook-story-instructions` for story conventions.
- Always check Storybook (`docs-list`) for a component to reuse before building UI. If none fits, update an existing component or create a new one with a story. Don't hand-roll UI elements inline in views.
- Tests are Vitest + Testing Library, colocated as `*.test.ts(x)` next to the code. Stub the network with `fakeServer` (`src/fakeServer.ts`).

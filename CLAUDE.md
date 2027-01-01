# CLAUDE.md

Buddy is a family coordination app for guardians of children with ADHD; see [README.md](README.md).

## Stack

- **Backend** (`src/backend`): .NET 11 (C# `LangVersion preview` for unions), vertical slices in `buddy/Features/<Domain>/<UseCase>/`, Marten event sourcing with inline snapshot projections, WolverineFx, FluentValidation, minimal APIs, `Result<T>` union. Integration tests in `buddy.IntegrationTests` (xunit, Alba, Testcontainers; needs Docker).
- **Frontend** (`src/frontend/buddy`): Angular 22, zoneless, standalone, signals, Tailwind 4, Vitest unit specs, Playwright e2e. UI strings are typed English/Danish dictionaries in `src/app/core/i18n`.
- **Services** (devcontainer): Postgres `db:5432`, Keycloak `http://keycloak:8080` (realm `buddy`), Mailpit `http://mailpit:8025`. From inside the container, use these hostnames, not `localhost:9080`/`9025`; those reach a different nested stack.
- **Ports**: API `http://localhost:5193` / `https://localhost:7076`; frontend `http://localhost:4300`.

## Commands (from repo root)

- `task test` (all), `task test:backend`, `task test:frontend`, `task test:e2e`
- One frontend spec: `cd src/frontend/buddy && npx ng test --watch=false --include src/app/path/foo.spec.ts`
- One backend test: `dotnet test src/backend/backend.slnx --filter FullyQualifiedName~<Name>`
- Load tests (k6, `src/load-tests`): `task load:stack:up`, `task test:load PROFILE=smoke|load|stress|spike|soak|breakpoint|rate-limit`, `task load:stack:down`; `task test:load:typecheck` after an API contract change. The load stack has its own database, Keycloak and ports (5280, 3300), so it can run next to the dev servers, but only one worktree at a time can run it
- Accessibility check (axe-core, every page, overlay and Keycloak screen, light/dark × desktop/phone; report in `src/frontend/buddy/test-results/a11y/`; see [docs/frontend/accessibility.md](docs/frontend/accessibility.md)): `task test:a11y` (needs the stack), `task test:a11y:selftest` (no stack)
- Translation parity: `node .claude/skills/i18n/check-parity.mjs`
- Markdown (Prettier + markdownlint, every tracked `.md`): `task lint:markdown`; `FIX=1` to fix
- API contract: `task docs:openapi` regenerates `docs/backend/openapi/buddy.json` and the frontend's generated types (`src/app/core/api/buddy-api.ts`) after an endpoint, DTO or error-code change
- Wolverine handler code: `task codegen:backend` regenerates the committed `src/backend/buddy/Internal/Generated` after adding, removing or re-signing a handler, or changing Wolverine middleware; CI fails when it's stale
- Inspect events: `task db:marten:streams SCHEMA=<schema>` (`SCHEMA` is required)

## Project skills (`.claude/skills/`)

Use the matching skill instead of improvising. Each one holds the verified conventions for its area.

| Area                                                                               | Skill                                             |
| ---------------------------------------------------------------------------------- | ------------------------------------------------- |
| Backend conventions                                                                | `claude-backend`                                  |
| New endpoint / use case / aggregate                                                | `backend-feature`                                 |
| Angular components, services, specs                                                | `buddy-frontend`                                  |
| UI strings (en + da)                                                               | `i18n`                                            |
| Playwright e2e                                                                     | `e2e-test`                                        |
| Run / screenshot the app                                                           | `run-buddy`                                       |
| Docs screenshots of every page (`task docs:screenshots`)                           | `doc-screenshots`                                 |
| Pictograms (SVG, drawn by Codex's `.agents/skills/pictogram`)                      | `codex-pictogram`                                 |
| Full feature from a design doc                                                     | `feature-from-analysis`                           |
| Review a diff                                                                      | `backend-aware-review`                            |
| Mutation testing                                                                   | `mutation-fix` (frontend), `mutation-fix-backend` |
| SonarCloud findings                                                                | `sonar-triage`                                    |
| Commit, open a GitHub PR to land on master, then clean up the worktree once merged | `rebase-commit`                                   |
| Production deploy (always confirm first)                                           | `deploy`                                          |

`agents/` holds Codex/Copilot packages; Claude Code doesn't load them. `.agents/skills/` holds skills the Codex CLI loads (e.g. `pictogram`).

After adding a skill or changing a skill's `description`, check that it still triggers, and doesn't steal prompts from its neighbours, with `skill-creator`'s description eval.

## Parallel work in worktrees

Several features are developed at once, each in its own git worktree, so they don't touch each other's files.

- Start a session for each feature with `claude --worktree <feature>` (`-w`). The worktree is created in `.claude/worktrees/<feature>` on the branch `worktree-<feature>`. It branches from the local HEAD (`worktree.baseRef: "head"` in `.claude/settings.json`). So keep the main checkout on `master`, synced with `origin/master` (`rebase-commit` fast-forwards it after each merged PR; otherwise `git pull --ff-only`).
- Every Agent call that may edit files passes `isolation: "worktree"`. This includes implementation, fixes, tests, mutation runs and doc generation. Read-only agents (Explore, Plan, claude-code-guide, reviews) are the exception.
- `.worktreeinclude` copies the git-ignored local files (`taskfile.yml`, `appsettings.Development.json`, `.env`) into each new worktree. Run `npm ci` in `src/frontend/buddy` before the first frontend command in a fresh worktree.
- Worktrees share the dev ports (4300, 5193, 7076), the database and Keycloak. Only one worktree at a time may run the dev servers, e2e tests, `task docs:screenshots` or `task test:a11y`. Unit specs and backend integration tests can run in parallel, because Testcontainers gives each run its own database.
- Code lands on `master` only through a GitHub pull request (`kimipsen/buddy`); never commit or push to `master` directly. `rebase-commit` rebases the worktree branch onto `origin/master`, pushes it and opens the PR. The user merges it; after that, `rebase-commit` fast-forwards the local `master` and removes the worktree and its branch.

## Conventions

- Every page appears in the documentation screenshots (`docs/screenshots`). A new route or a visible change to a page means updating `src/frontend/buddy/screenshots/pages.ts` (plus demo data in `demo-family.ts`) and running `task docs:screenshots`. `src/app/screenshot-coverage.spec.ts` enforces the route list. See the `doc-screenshots` skill.
- Plan before non-trivial changes. Design docs live in `docs/backend/analysis/` and `docs/frontend/analysis/`. Every analysis states its complexity, the estimated time for a single developer and the estimated time for an AI agent (an `## Estimate` section; see `feature-from-analysis`).
- Change tests rather than production code when hardening specs; ask before changing production code for a bug a test uncovers.
- Task checklists (`TODO.md` and the root `README.md` `## Features` list) keep open items on top:
  - `TODO.md` has `## Open` first and `## Done` below it. Add a new task as a `### <Title> (YYYY-MM-DD)` section at the top of `## Open`. When you tick an item (`- [ ]` → `- [x]`), move it, under its section heading, to the bottom of `## Done`; open items of the same section stay in `## Open`. Never leave a ticked item in `## Open` or an unticked one in `## Done`.
  - In each README Features group (Guardian / Child / Platform), unchecked items come first, a new one at the top of the group, and a ticked item moves to the end of its group.
  - `TODO.md`, like every markdown file, follows Prettier and markdownlint: `task lint:markdown FIX=1`.
- Never commit secrets. `appsettings.*.json` and `.env` are git-ignored.
- `task hooks:install` adds a pre-commit hook (Prettier/ESLint, Prettier/markdownlint for markdown, i18n parity and C# whitespace on staged files; fix what it reports rather than using `--no-verify`) and a post-commit hook that may add a `docs: sync documentation (auto)` commit. Add `[skip-docs]` to the commit message to skip the latter.
- Stop dev servers by port (`fuser -k -TERM 4300/tcp 5193/tcp 7076/tcp`), not with `pkill -f`, which can match your own shell.

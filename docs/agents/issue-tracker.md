# Issue tracker: files in `specs/`

Where Matt Pocock's skills (`/to-spec`, `/to-tickets`, `/implement-spec`, ...) publish and read specs and tickets in this repo. They are committed Markdown files, not GitHub issues, because the review panel and the dashboard read them.

## Conventions

- One folder per feature, named after its branch: `specs/NNN-feature-name/`. It exists on the feature's branch, in the feature's worktree (`docs/worktrees.md`).
- The spec is `specs/NNN-feature-name/spec.md`. Its first line is `# <Feature name>`.
- Tickets are one file each at `specs/NNN-feature-name/issues/<NN>-<slug>.md`, numbered from `01`, blockers first. Never one combined file.
- Each ticket has a `**Status:**` line near the top. The dashboard counts tickets whose status is `resolved`.
- Comments and history go at the bottom of the file under `## Comments`.
- Features 001–021 were made with Spec Kit and have `plan.md` and `tasks.md` instead. Leave them as they are.

| Status | Meaning |
|--------|---------|
| `ready-for-agent` | Can be built by an agent once its blockers are resolved |
| `ready-for-human` | A step only a person can do. Say in the ticket whether it comes before or after the merge |
| `claimed` | Someone is building it |
| `resolved` | Built, tested and on the feature branch |

The other triage roles are in `triage-labels.md`.

## When a skill says "publish to the issue tracker"

Write the spec or the ticket files above and commit them on the feature branch. This tracker has no labels: "apply the `ready-for-agent` label" means set the `**Status:**` line.

In a spec, also:

- Say where each requirement comes from: a Product Owner decision or a PRD section. Nothing else may add one (`CLAUDE.md`, No Invented Requirements).
- Cover every screen and state listed in `mockup.md`, if there is one.
- In Implementation Decisions, answer the constitution's Architecture and Changeability Review questions that apply.

In tickets, also:

- Between them, the acceptance criteria cover every user story in the spec, including its error cases.
- Name the validation gates that apply (`docs/development/ai-assisted-development-workflow.md`).

## When a skill says "fetch the relevant ticket"

Read the file. The user normally passes a path, or a feature and ticket number such as `022/03`.

## Building tickets

- **The integration branch is the feature branch**, `NNN-feature-name`, already checked out in the feature's worktree. Don't create another.
- **Implementer worktrees** go in `.claude/worktrees/`, on branches named `ticket/NNN-<ticket number>-<slug>`, based on the feature branch. Never start a ticket branch with the feature number: the dashboard would show it as a feature.
- Implementers can run the unit, integration and frontend tests at the same time. Only one at a time, on the whole machine, can run the app or Playwright, because those ports are fixed (`docs/worktrees.md`).
- **To claim a ticket**, set its status to `claimed`.
- **To close a ticket**, tick its acceptance criteria and set its status to `resolved`, in the commit that merges its work into the feature branch.
- **Work isn't closed through pull requests.** Don't open a draft PR during `/implement-spec`. The PR comes after the review panel approves (`CLAUDE.md`, Workflow).

## Wayfinding operations

Used by `/wayfinder`, on a branch of its own.

- **Map**: `specs/NNN-<effort>/map.md` (the Notes / Decisions-so-far / Fog body).
- **Child ticket**: `specs/NNN-<effort>/issues/NN-<slug>.md`, with the question in the body. A `Type:` line records `research`, `prototype`, `grilling` or `task`; the `**Status:**` line records `claimed` or `resolved`.
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every file it lists is `resolved`.
- **Frontier**: the files that are open, unblocked and unclaimed; first by number wins.
- **Resolve**: append the answer under `## Answer`, set the status to `resolved`, then add a gist and link under `## Decisions so far` in `map.md`.

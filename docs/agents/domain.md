# Domain docs

How the engineering skills should use this repo's domain documentation. Single context: one glossary and one ADR folder, at the root.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root. If it doesn't exist yet, proceed silently: `/grill-with-docs` creates it when the first term is settled.
- **`docs/adr/`**: the ADRs that touch the area you're working in.
- **`docs/decisions/`**: Product Owner decisions, such as the visual design language.
- **`docs/constitution.md`**: the engineering rules. This and `CLAUDE.md` are the coding standards for `code-review`.

## Use the glossary's vocabulary

When your output names a domain concept (a ticket title, a refactor proposal, a test name), use the term as `GLOSSARY.md` defines it. If the concept isn't there, either you're inventing language the project doesn't use, or there's a real gap to settle with `/grill-with-docs`.

The glossary describes the PRD's language; it doesn't change it. A term that would change product behavior is a Product Owner decision.

## ADRs

If your output contradicts an ADR, say so explicitly rather than overriding it. `docs/adr/README.md` has this repo's ADR rules. Where they differ from the `domain-modeling` skill, they win: a superseded ADR is kept and marked, not deleted.

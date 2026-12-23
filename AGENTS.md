# Commits and merge requests

- Use semantic commit messages and semantic MR/PR titles following Conventional Commits.
- Never include ticket numbers in commit titles or MR/PR titles.

## Write readable code from the first edit

- Write each patch in the surrounding style. Use two spaces, one statement per line, and blank lines between logical steps. Never generate compressed code and rely on a formatter to make it readable.
- Name variables for their meaning. Extract validation, policy and persistence into focused functions. Prefer clear branches over nested ternaries and long inline callbacks.
- Keep JSX readable by moving nontrivial handlers out of markup. Explain important invariants and tradeoffs where they matter.
- Read the finished diff as a reviewer before running `pnpm check`. Fix awkward names, structure and control flow even when the formatter accepts them.

## TypeSafe

- Use the `typesafe-ai` skill when building, reviewing, or debugging Letterdesk's Jev integration, including inbox questions, conversation state, and decision rules.
- If the skill is missing in a fresh checkout, run `npx skills add typesafe-ai/skills --skill typesafe-ai --agent codex` from the repository root.

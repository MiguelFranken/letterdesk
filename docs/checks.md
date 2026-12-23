# Workspace checks

Use Node 24 and the pinned pnpm version. Run `pnpm check` for the workspace gate, `pnpm lint` for diagnostics, `pnpm format` for layout, and `pnpm typecheck` for compiler checks alone. Use `pnpm test:coverage` with Docker and `pnpm build` for release validation. Live AI evaluations remain opt-in.

Oxlint runs the [Cloudflare preset](https://github.com/cloudflare/oxlint-config), Next.js and the local spacing plugin. Use `pnpm exec oxlint --print-config apps/web/lib/api/reads.ts` to see the resolved rules and overrides. Every warning fails lint. Type-aware lint now also reports compiler errors. Standalone tsrs checks still include files outside the lint set, including generated Next.js types. Next retains its framework build check. No Vue, ESLint, project references or emit tasks required migration.

## Local trial against b825b2c

Node 24.22.3 on Apple silicon, TypeScript 7.1.2 unchanged, tsrs 7.1.0, Oxlint 1.99.0, Cloudflare 0.4.0. Three runs per command with Turbo forced and web build info cleared, no generated Next.js output. Times are median wall seconds. Memory is the median of each run's peak RSS in MiB from macOS time -l, not the sum of concurrent processes. CI also runs coverage concurrently on Linux.

| Command        | Before (s / MiB) | After (s / MiB) |
| -------------- | ---------------: | --------------: |
| pnpm lint      |      0.344 / 149 |     0.612 / 477 |
| pnpm typecheck |      1.303 / 709 |     0.997 / 336 |
| pnpm check     |      1.365 / 718 |     1.191 / 475 |

The compiler comparison alternated order on the same revised inputs, with the original project configs plus explicit coverage of hidden OAuth routes. Run each compiler with `--noEmit -p tsconfig.json` in the project directory, keeping TSRS_FAST unset for the default run. Compare `--listFiles` separately after normalizing bundled library paths.

| Project | Files (workspace) | tsc (s / MiB) | tsrs (s / MiB) | tsrs --fast (s / MiB) |
| ------- | ----------------: | ------------: | -------------: | --------------------: |
| Root    |            70 (4) |    0.063 / 55 |     0.053 / 38 |            0.055 / 39 |
| Web     |        4066 (211) |   0.545 / 743 |    0.276 / 336 |           0.291 / 337 |
| UI      |          872 (18) |   0.104 / 120 |     0.074 / 76 |            0.069 / 78 |
| Emails  |           166 (4) |    0.068 / 73 |     0.057 / 49 |            0.056 / 49 |

The initial comparison before lint fixes also favored default tsrs on web (0.587 / 709, 0.286 / 329, 0.287 / 328 respectively). Default mode avoids a fast-mode tradeoff for negligible gains on smaller packages. Recheck on compiler upgrades, new frameworks or materially larger projects.

All compiler modes matched file sets and returned zero clean diagnostics. Disposable probes in tooling/trial.ts, apps/web/lib/trial.ts and both packages' src/trial.ts produced TS2322 at 1:14 in all three modes. Previous lint passed the probes. New lint failed with TS2322, no-floating-promises at 4:3 and no-misused-promises at 11:22 in each file. All probes were removed.

## Lint review

Oxlint debug files retained all 219 original files and added lib/form.ts. Both clean gates reported zero findings, with 167 rules before and 337 after. The five most expensive rules in one debug timings sample were react/static-components (59.6 ms), typescript/no-misused-promises (12.5), typescript/no-unsafe-argument (6.5), letterdesk/module-spacing (6.2) and quality/no-array-filter-map (6.0).

The initial preset run had 927 findings including three TS2307 diagnostics. Explicitly including app/.well-known resolved those and six downstream findings. The table counts the remaining 918 before fixes. Rules absent from the table had no findings in that run. Each failing rule was reintroduced separately in the trial.

| Rule                                            | Count |
| ----------------------------------------------- | ----: |
| eslint/curly                                    |   476 |
| typescript/array-type                           |    88 |
| unicorn/numeric-separators-style                |    86 |
| import/consistent-type-specifier-style          |    47 |
| typescript/no-unsafe-member-access              |    40 |
| jsx-a11y/prefer-tag-over-role                   |    26 |
| typescript/no-unsafe-assignment                 |    17 |
| typescript/no-non-null-assertion                |    16 |
| quality/no-unknown-returns                      |    12 |
| jsx-a11y/label-has-associated-control           |    12 |
| typescript/no-base-to-string                    |    12 |
| typescript/no-unsafe-type-assertion             |    11 |
| typescript/consistent-type-imports              |     9 |
| typescript/no-misused-promises                  |     9 |
| import/no-duplicates                            |     8 |
| typescript/no-unsafe-argument                   |     6 |
| typescript/no-unsafe-return                     |     6 |
| import/no-namespace                             |     5 |
| unicorn/prefer-string-replace-all               |     4 |
| typescript/no-unsafe-call                       |     4 |
| unicorn/prefer-array-index-of                   |     3 |
| unicorn/prefer-number-properties                |     2 |
| typescript/no-import-type-side-effects          |     2 |
| quality/no-array-filter-map                     |     2 |
| quality/no-chained-type-assertions              |     2 |
| quality/no-conditional-empty-object-spread      |     2 |
| quality/no-unsafe-dictionary-type               |     2 |
| unicorn/prefer-single-call                      |     2 |
| @nkzw/no-instanceof                             |     2 |
| jsx-a11y/no-noninteractive-tabindex             |     1 |
| jsx-a11y/no-noninteractive-element-interactions |     1 |
| unicorn/catch-error-name                        |     1 |
| typescript/no-unnecessary-type-assertion        |     1 |
| typescript/require-array-sort-compare           |     1 |

## Local exceptions to the preset

- Keep explicit ARIA roles for status regions, labelled images, groups and the interactive separator. The tag preference is off. Only the splitter permits keyboard focus on a separator and only the draft panel allows Escape handling on its enclosing aside. The label check recognizes the shared Input.
- Allow namespace imports for Drizzle's auth schema and test mocks. The UI compatibility test deliberately imports two paths for the same component.
- Keep unknown return types at the vault and channel validation boundaries and in mocks. MCP tool arguments have provider-defined keys, so the dictionary check excludes that client.
- Permit assertions at the Undici to DOM adapter, the Eve dynamic mock and the OpenAPI document adapter. Only the first two permit chained assertions.

## Deployments

CI checks and the Next.js build run on separate runners. This adds a dependency install but overlaps the build with tests. Production migrations require both jobs. Vercel checks migration history and probes the runtime projection before publishing. A migration can therefore take longer than a code-only deployment. Compare time to ready separately from post-deployment cache uploads and inspect migration wait logs before changing cache settings.

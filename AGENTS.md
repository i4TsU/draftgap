# DraftGap Development Guide

This guide is for agentic coding assistants working in this repository. DraftGap is a League of Legends draft analyzer built as a Tauri desktop app and web app.

## Build, Lint, and Test Commands

### Root Commands

- `bun typecheck` - Run TypeScript type checking across all packages (uses turbo)
- `bun dev` - Start frontend development server
- `bun tauri` - Run Tauri commands for desktop app

### Frontend Specific (apps/frontend)

- `bun dev` - Start Vite dev server (port 3000)
- `bun build` - Build frontend with Vite; run typecheck separately
- `bun serve` - Preview production build
- `bun run test` - Run Bun tests once
- `bun test <test-file>` - Run a specific test file
- `bun lint` - Run ESLint on src directory
- `bun typecheck` - TypeScript type checking (tsc --noEmit)

### Core Package Specific (packages/core)

- `bun typecheck` - TypeScript type checking (tsc --noEmit)
- `bun test` - Run the core tests (synthetic data only)

### Dataset Specific (apps/dataset)

- `bun run test` - Run the tests of the measuring code (synthetic data only)

### Running Commands in Specific Packages

- `bun run --filter @draftgap/frontend <command>` - Run command in frontend
- `bun run --filter @draftgap/core <command>` - Run command in core

## Code Style Guidelines

### Tech Stack

- SolidJS for reactive UI (TSX)
- TypeScript with strict mode
- Tauri v2 for desktop app
- Vite for bundling
- Bun's built-in test runner
- Tailwind CSS for styling
- Kobalte for component primitives

### File Organization

- `/packages/core` - Core business logic, data models, statistical analysis
- `/apps/frontend` - SolidJS web/desktop app
- Components: `/src/components/` split by feature and common utilities
- Contexts: `/src/contexts/` for SolidJS global state
- Hooks: `/src/hooks/` for custom hooks
- Utils: `/src/utils/` for pure functions

### TypeScript Patterns

- Use `type` over `interface`
- No explicit types for return values (let ts infer)
- Use optional chaining `?.` and nullish coalescing `??` for safety
- Use `!` non-null assertion sparingly (allowed by eslint rule)

### SolidJS Component Patterns

- Use PascalCase for component names
- Define Props interface at top of component
- Access reactive values with `value()` functions from signals/stores
- Use `batch()` for multiple state updates to avoid multiple renders
- Prefer `createStore` for objects with multiple reactive properties
- Use `createSignal` for single primitive values
- Forgetting `;` after directive imports is intentional (e.g., `tooltip;`)

### Naming Conventions

- Components: PascalCase (e.g., `Dialog`, `PickOptions`)
- Functions/Variables: camelCase (e.g., `pickChampion`, `formatPercentage`)
- Types/Interfaces: PascalCase (e.g., `Props`, `TeamPick`, `Dataset`)
- Constants: UPPER_SNAKE_CASE (when truly constant)
- Context hooks: `use*` pattern (e.g., `useDraft`, `useDataset`)

### Error Handling

- Use null/undefined returns for expected failures
- Type narrowing with optional chaining and null checks
- Return early with guards instead of deep nesting
- Don't throw for expected error states
- Use `??` to provide fallback values

### Styling

- Use Tailwind CSS classes
- Utility function `cn()` from `utils/style.ts` for class merging (uses clsx and tailwind-merge)
- 4-space indentation (Prettier config)
- Use `classList` prop for conditional classes in SolidJS components
- Inline style objects for dynamic CSS values

### State Management

- Use Context API for global state with custom `use*` hooks
- Context providers wrap relevant component trees
- Throw error in use hook when context is missing: `if (!useCtx) throw new Error("No Context found")`

### Code Style Configuration

- ESLint rules: TypeScript recommended, SolidJS recommended
- Disabled rules: `@typescript-eslint/ban-ts-comment`, `@typescript-eslint/no-non-null-assertion`
- Strict TypeScript mode enabled
- ESNext target with Node module resolution

### Important Notes

- This is a Tauri v2 desktop app with League of Legends client integration
- LCU API functions invoke Tauri commands
- Desktop-specific code checks `isDesktop` from `useMedia` hook
- Datasets are loaded in `apps/frontend/src/workers`. Loaded datasets keep their
  matchup and duo counts in `dataset.pairs`, and the `matchup`/`synergy` objects
  are empty, so read them only through `getStats`. When the preparation in
  `loadDataset` changes, increase `PREPARED_VERSION`, or saved copies stay as
  they were
- Workspace package references use `workspace:*` protocol
- All packages use bun@1.3.6

## Draft suggestions: what looks wrong but is intended

- The pick list is ordered by `Suggestion.score`, not by a win rate: the
  champion's own win rate, plus the matchup against the lane opponent times
  `LANE_MATCHUP_WEIGHT`, plus the other enemies' matchups once. The bot lane
  has two lane opponents (`isLaneOpponent`). An enemy whose
  role is only a guess gets the full lane weight. Duos with allies do not
  count: the sortable Allies column shows them (`evidence.synergy`) beside the
  score. The owner asked for all of this; do not put synergy into the score,
  scale the lane by how certain a role is, or call the score a win rate. The
  team win rates, the Draft Analysis tab and the ban suggestions still read the
  unweighted `analyzeDraft` numbers, duos included.
- `getSuggestions` (`packages/core/src/draft/suggestions.ts`) analyzes the
  draft without the candidate once and adds each candidate's own rows. A test
  holds each `draftResult` equal to one `analyzeDraft` per candidate; keep the
  row and summation order when changing either.
- There are two matchup prior tables in `role-pair-priors.ts`.
  `CENTRED_MATCHUP_PRIOR_GAMES` applies exactly when the 30-day dataset
  carries `rankOffsets` (`rank-offsets.ts`), `MATCHUP_PRIOR_GAMES` when it
  does not; pass `centred` to `getMatchupPriorGames` accordingly. Without
  offsets the analysis must stay as it was.
- `Dataset.rankOffsets` is never part of the published files. `loadDataset`
  (`apps/frontend/src/workers/load-dataset.ts`) fits it on the 30-days dataset
  with `withRankOffsets(dataset, fitRankOffsets(dataset))`, in the worker (the
  fit takes a few tenths of a second) and before the dataset reaches the UI,
  so that a list is not shown uncorrected and then reordered. Saved copies
  carry it; a change of `RANK_OFFSETS_FIT_VERSION` makes them be prepared
  again. `RANK_NEUTRAL_BASE` stays false: which base is right depends on the
  cause of the offset, and that is not settled (header of `rank-offsets.ts`).
- `apps/dataset/src/draft-model-check.ts` prints the model's assumptions
  against a dataset. It has no pass or fail on purpose.
- `Suggestion.evidence` is display data. `own` follows the risk setting,
  `measured` is always the medium level, and the error, the probability of
  being best and the verdict are defined on `measured`. They do not move with
  the risk setting on purpose.
- The verdict (`describeSuggestions`, `landscape.ts`) is per role, names its
  champion and never means "the first row": the risk level, pinned favourites
  and a user sort all change the order. Read the rules at the top of
  `landscape.ts` before rendering it. Banned, unowned and picked champions
  are left out of the comparison by `apps/frontend/src/utils/suggestion-pool.ts`.
- The error (`uncertainty.ts`) covers sampling noise and shrinkage only and
  was checked in simulation only. `clear` is withheld from a leader played
  mostly in another role for that reason. Word results as what the numbers
  show; do not show simulated percentages to users.
- The constants in `landscape.ts` and `uncertainty.ts` were set on the hosted
  Emerald+ dataset; each comment says how. Do not inline them.
- The draft table shows the contenders, the edge over the field and the thin
  mark through `apps/frontend/src/components/draft/draft-evidence.ts`: every
  sentence, threshold and width step is there, with Bun tests, and the
  components only draw. Its rules are at the top of that file and of
  `DraftTableCells.tsx`. What looks like an omission is intended: rows join
  into a bracket only when one role is listed; the edge bars are left out
  with the advanced win rate columns; and a table narrower than the first
  step in `TABLE_STEPS` shows the rail and the thin mark only. The steps
  follow the table's measured width, not the window's, because the team
  sidebars are fixed.
- The owner had the line above the table (the verdict and the sentence about
  the list), the "Open counters" column and the "mostly top" mark beside a
  name removed as clutter, and later the "Own" column of the advanced win
  rates: it reads 50 on every row while champion win rates are ignored, which
  is how the owner plays. Do not bring them back. `landscape.ts` still
  computes the verdict and the contenders, because the bracket and its
  tooltip read them.
- The columns run Lane, Others, Allies, Score. Others and Allies have their
  own colour scales (`getOthersRatingClass`, `getAlliesRatingClass`), because
  `getRatingClass` leaves nearly all of their values white. Others is coloured
  from small differences on, so the same number can be blue there and white
  under Lane. Allies has no hue: a better value is a lighter grey, so that the
  column can be ranked at a glance without drawing the eye. The owner asked
  for all of this.
- `columns` and `filteredSuggestions` in `DraftTable.tsx` are memos on
  purpose. The table makes all columns and rows anew for a list it has not
  seen, and it reads both lists many times per pick. Rows are also made as
  they scroll into view, so what a row adds is kept to few elements (the edge
  bars are one element's background), and a row made while the table moves
  gets its edge bars only once the table has stood still for
  `SCROLL_SETTLE_MS`. Empty cells during a scroll are that rule, not a bug.
- Tests use `packages/core/src/draft/testing/synthetic-dataset.ts`. Real
  dataset files never enter the repository.

## LoLMix panel: what looks wrong but is intended

- The app asks LoLMix for `win_tables`. With the block the Builds tab shows
  `LolmixWinPanel`; without it (older server, or the server could not compute
  it) `CardRecommendations` shows the rune card and the build card exactly as
  before. Keep that path and its output; `docs/cross-repo.md` lists what each
  shows.
- The win-rate panel leads with the win-rate difference and keeps the server's
  order and picks. A rare item with a big difference stays; its games, share
  and margin stand beside it at every width. Only the small alternatives beside
  a step's pick are drawn without their margin; it is in their tooltip and in
  the table behind the step. Do not add filters or ranking in the app.
- In champ select the win-rate panel shows runes and summoners only: the
  keystone table, the rune page drawn large, the summoners row and the lobby
  shifts of those decisions (`LOLMIX_PREGAME_DECISIONS`). Starter, items,
  boots and skills are in the in-game layout only. The owner asked for this;
  do not put build steps back into champ select.
- Logic is in plain modules in `apps/frontend/src/components/lolmix/` with Bun
  tests beside them: `lolmix-win.ts` (numbers, words, names, tables, keystones,
  rune page), `lolmix-win-steps.ts` (build steps and their tables),
  `lolmix-win-path.ts` (the items the player chose), `lolmix-win-items.ts` (all
  items whatever the slot),
  `lolmix-win-lobby.ts` (shifts against this lobby), `lolmix-win-notes.ts`
  (failed pages and notes), `lolmix-layout.ts` (which block stands where per
  stage). The `LolmixWin*.tsx` files only draw.
- Every word about a number, a pick, a baseline or a failure is in those
  modules. The components own only fixed labels: headings, column heads, the
  legend of the rune page and the tooltips that explain a drawing. The wording
  says what the pages show ("wins most", "tied", "most picked", "low sample",
  "under 1%"), never "best" or "because"; tests hold that for the steps and the
  tables.
- A step's pick can differ from the pick of the table behind it: items the
  build already holds are no options in a later slot. The table then tags the
  build's row and says why (`lolmixWinTableOfStep`). The reason is the server's
  (`skipped`); do not guess it here. A table's pick that is not in the build can
  be a legal item, so only `excluded` may say that the game forbids it.
- "Tied" beside a step's pick means tied with that pick (`close` of a step,
  `pick_ties` of a table). In a table it means tied with the highest row (the
  table's `close`), which can include a row that the pick clearly beats.
- The pick is the row with the highest difference, also when others are tied
  with it ("wins most · tied"). The owner asked for the order and the picks to
  follow the number shown and not its margin; that holds for the lobby section
  too. Only a server set to break ties by games sends a pick that was taken
  over a higher row for its games ("tied · more games", "tied · most picked").
  "most played" is not used beside "most picked": it named another row and read
  as a contradiction.
- The ticks under a step's pick (`lolmixWinStrip`) are its table in one
  element: one tick per option at its difference, taller with more games.
  Marked rows and items the build already has are left out, and so are rows
  under the cutoff, unless no option is above it: then all of them are drawn.
- The cutoff is 2,000 games and the minimum pick rate in Settings
  (`lolmixPickRateFloor`, 1% by default). The app sends the pick rate as
  `min_share` and LoLMix decides with it; the panel reads `low_sample`,
  `low_share` and `min_share` from the response and compares no share itself.
  Both floors work alike: such a row is faded, folds away, is not in the lobby
  section and is the pick only when no row is above the cutoff. It is not
  dropped.
- The lobby section shows `LOLMIX_WIN_LOBBY_ROWS` options over all decisions and
  the rest behind one control. Those of the shown build with a shift of half a
  point or more (`LOLMIX_WIN_LOBBY_BUILD_SHIFT`) get a place first, then the
  largest shifts, whoever takes them. Within a decision the build's option
  stands first.
- The player can choose the quest item, boots and items of a build
  (`LolmixContext.winPath`, sent as `item_path`). LoLMix works the rest of the
  build out again; the app only marks what is on its way: the chosen item shows
  at once and the steps it can change are faded until the response is there
  (`lolmixWinPending`). Do not work out a build in the app. Only a first item
  (a support's quest item, `lolmixWinBranchStep`) changes the numbers of other
  steps, because Lolalytics splits its games by nothing later; a choice further
  on changes what the other steps may take, and the panel says so.
  `instead_of` is what the step takes without its own choice alone, so when
  several choices change at once the steps given back only fade: each one's item
  may be the same. Its numbers can be from another view (`instead_of_view`);
  name that view beside them.
- While an answer is on its way the steps, the tables behind them, the tags of
  "All items" and the rings of the lobby section are drawn from
  `lolmixWinBuildNow`, never from the build of the last answer, or they name two
  builds at once. The query holds a failed request like an answer; when it or
  another request is made then, the last good answer shows (`lastAnswer` in
  `LolmixContext`, `lolmixShownValue`).
- The player's items need a way back in every state of the panel. The line of
  choices has it when there is a build, also one without steps;
  `lolmixWinPathWayBack` says when a link in its place is needed (the request
  failed, or the answer has no build).
- The choices belong to one champion and lane and are dropped when either
  changes. They are not remembered: the next game starts with the picks.
- "All items" has no pick and no tie tags: a build takes one item per slot, and
  the list is there to look an item up. Its numbers are within the slots, not
  plain win rates, which would put the last items of won games on top. The
  order is the server's (against this lobby). The line under it, that most of
  the gap between Lobby and All games is chance, is measured; keep it.
- Skill order and first levels can point at different skills. They are two
  separate tables, and the panel says so.
- The LoLMix query holds a `LolmixQueryValue` (`lolmix-refresh.ts`), a class
  instance and not the plain response. solid-query keeps the value in a Solid
  store, which would walk and proxy the whole response on every switch to the
  Builds tab. The panel follows the response through a memo for the same
  reason: the state around it is a new object whenever a fetch starts or ends.
- A complete answer is not asked for again for five minutes when its request
  comes back (`lolmixStaleTime`): a choice taken back, or the Builds tab opened
  again. It is then there at once, also when LoLMix has stopped since. Refresh
  asks in any case, and counts every held answer as old.
- A keystone whose page is loaded never folds into the rows under the cutoff,
  because its row is the control that selects its build.
- Closed tables are not mounted, rows, icons and tags are drawn with `<Index>`,
  and what is open is remembered per champion and lane in `LolmixContext`,
  because the response is replaced several times during champion select.
- LoLMix is asked about locked picks only. The League client puts a champion
  into a slot as soon as its player clicks it on their turn, and the draft
  shows it as picked; `LolmixContext` leaves it out until its pick action is
  completed (`unlockedClientPicks`, `lolmixLockedTeam`), also after a champ
  select that ended first (`unlockedPicksStillInDraft`), and guesses roles from
  the locked picks alone. So the panel can name fewer enemies than the sidebar
  shows, and a lane there can differ from the draft's until the lock-in. Do not
  feed the draft analysis' team comps into the request again: they include
  hovers, and each hover would cost Lolalytics requests.
- Tests use small hand-made objects. Real LoLMix responses never enter the
  repository.

## Coordinated LoLMix work and Codex Cloud

Keep `draftgap/` and `lolmix/` as separate sibling repositories; select both in
the same cloud environment. If paths differ, set `LOLMIX_REPO` to its checkout.
Read `docs/cross-repo.md`, including its Install script and Start skill.
`bun run --bun setup:all` installs locked dependencies; `bun run --bun check:all` runs both
test suites, Python lint/format checks, TS typecheck, frontend lint/build, and
the real HTTP cross-repo contract test. `bun run --bun dev:all` supervises both services
on loopback. Commit coordinated changes in each repository independently.
The deterministic tests need no production secrets or live League client.
Windows desktop/LCU/cookie behavior still requires local Windows acceptance.

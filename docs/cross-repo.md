# DraftGap + LoLMix development

Keep these Git repositories separate. DraftGap owns the SolidJS/Tauri app,
dataset pipeline and TypeScript analysis. LoLMix owns its Python engine,
CLI/GUI and local HTTP API. DraftGap sends JSON to LoLMix; it does not import
Python code or bundle the server. A submodule is not needed for cross-repo work.

## Checkouts and commands

Use sibling directories:

```text
<workspace>/
  draftgap/  # https://github.com/i4TsU/draftgap
  lolmix/    # https://github.com/i4TsU/lolmix
```

If LoLMix is elsewhere, set `LOLMIX_REPO` to its checkout before running commands.
The scripts find DraftGap relative to themselves, so they work from any shell
directory. Do not copy `.venv`, `node_modules`, credentials, browser cookies,
raw fixtures or local `.codex` settings between machines.

Use Bun **1.3.6** (the workspace package-manager version), `uv`, and Python
**3.10 or later** (`requires-python` in LoLMix's `pyproject.toml`). LoLMix pins
no exact Python version, so `uv` chooses the interpreter. From DraftGap:

```sh
bun run --bun setup:all
bun run --bun check:all
bun run --bun dev:all
```

Setup installs all LoLMix extras (including GUI dependencies for its pandas/
matplotlib test) and DraftGap's frozen Bun
lockfile. Checks print both source SHAs, run Python tests/lint/format checks,
workspace TS typechecking, frontend Bun tests/lint/build, and the HTTP contract
test. The frontend build does not run typechecking itself.
The `--bun` flag keeps nested package scripts on the selected Bun executable,
including when a different Bun installation is also on PATH.

`dev:all` starts LoLMix on `127.0.0.1:8765`, checks its health/schema, and starts
Vite on `127.0.0.1:3000` with a strict port. Stop the supervising command when
finished with Ctrl+C or by typing `stop` followed by Enter. It stops its own
child processes, and never kills existing services. The Python service has an
owned stdin shutdown channel; Vite is launched directly to avoid orphaning a
package-runner child on Windows. Shutdown has a short grace period, followed
by bounded termination of only the owned Windows process tree or Unix process
group. Typing `stop`, Ctrl+C, or closing stdin initiates the same cleanup.
Use a terminal session with stdin kept open
(for example, `tty=true` in Codex's terminal tool).
Use a separate worktree per concurrent task; pytest's temp root, which it
empties when a run starts, is one per LoLMix checkout (`.pytest-tmp` inside it,
and on Windows a folder beside the one `pyproject.toml` names). Avoid concurrent dependency installs in one checkout.

To run the contract check alone:

```sh
bun run --bun test:integration
```

It launches LoLMix's real HTTP handlers, validation, section filtering and JSON
exporter on an OS-assigned loopback port, and calls them through DraftGap's real
request builder, HTTP client, parser and display helpers. Only the catalog and
analysis inputs are synthetic; no Lolalytics/Riot requests or personal data are
needed. It checks contextual rates, null matchup entries, warnings, observed
and optimal rune pages, field validation, schema incompatibility and CORS.

### Optional blocks of an `/analyze` response

Beside the sections, LoLMix sends top-level blocks. Each has its own parser in
`apps/frontend/src/api/`, and a block that is absent or unreadable leaves the
rest of the response usable.

| key | sent when | parser |
| --- | --- | --- |
| `rune_recommendation` | `rune_page` is requested | `lolmix-rune-recommendation.ts` |
| `build_plan` | `"build_plan"` is in `sections` | `lolmix-build-plan.ts` |
| `matchup_outlook` | always, when it can be computed | `lolmix-matchup-outlook.ts` |
| `win_tables` | `"win_tables"` is in `sections` | `lolmix-win-tables.ts` |

`build_plan` and `win_tables` are request-only names, never sections. A request
without a section list gets every block.

An older app version gets new blocks and changed numbers from a newer LoLMix
too (`matchup_outlook` is sent to everyone); its parsers ignore keys they do
not know. The one promise to it is about cost: a request that lists sections
without `"win_tables"` causes no filter-page requests.

`win_tables` holds one table per decision sorted by win-rate difference and one
build per loaded keystone; its fields are described in the LoLMix README. It is
the only block that costs Lolalytics requests of its own: up to six more pages
per request, cached by LoLMix for a day. An app version that does not list the
name causes none of them. The app lists it (`LOLMIX_PSEUDO_SECTIONS`), and the
name has to stay in that list: a LoLMix server from before the block answers
with an empty section of that name, and `parseLolmixResponse` drops the names
in that list. Without the block, or with one that holds no readable table, the
panel shows the rune card and the build card as before (see "What the panel
shows" below). A keystone or first-item page that fails to load arrives as a
warning with `slot` `"keystone"` or `"first_item"` and the rune or item in
`enemy_name`, and in `win_tables.pages.failed`. The contract test compares the
parsed block with the raw one value by value, so a key added on the Python side
fails it until the parser reads the key.

The request carries the user's minimum pick rate as `min_share`, a fraction from
0 to 1 (Settings, `lolmixPickRateFloor`, 1% by default, 0 is off). LoLMix holds
every table to it beside its games floor: a row under either one is flagged
(`low_share`, `low_sample`), stays in its table and is the pick only when no
other row is above both. It also decides which filter pages are fetched, so a
changed setting is a new request; the pages already in LoLMix's cache are
reused. The block repeats the value as `min_share`, and the panel takes its
wording from there.

The items the player chose themselves go out as `item_path`, an object of build
step to item id (`support_item`, `boots`, `item_1` to `item_4`), empty until
something is chosen. LoLMix answers with builds that follow them:
`win_tables.item_path` repeats the choices, a step says `chosen` and
`instead_of` (with `instead_of_view`, the page of that row's numbers), and
`dropped_choices` lists what a build could not follow. A
chosen first item (a support's quest item) costs the page of that item, one
Lolalytics request per item and day. The other choices cost none, because
Lolalytics splits its games by a first item only, unless a build's own first
item is chosen for a later slot, or is not allowed beside the chosen one: that
build starts with another item then, whose page is asked for.
`win_tables.items` is the list of all items whatever the slot, over all games
and against the lobby.

### How long a request may take

The app gives up on a request after `LOLMIX_REQUEST_TIMEOUT_MS` (20 seconds,
the response's body included), says that it timed out and offers to try again.
It then has none of the answer, so LoLMix stops waiting for Lolalytics
`REQUEST_BUDGET_S` (15 seconds) after the request arrived. That one budget
covers the ordinary pages and both rounds of filter pages; the limit of six
seconds per round is inside it and would not be enough alone, because the
ordinary pages come first. A matchup or filter page that is late is a warning
and the rest is answered. A late overall page is an HTTP 504 with the type
`upstream_timeout`. Lower the app's limit only together with that budget.

### When the app asks LoLMix

The request is built from locked picks only (`LolmixContext`). A hover is left
out, and so is a champion the League client already shows in a slot while its
player is still choosing: `unlockedClientPicks` (`lolmix-stage.ts`) reads that
from the session's pick actions, where a pick is locked once its action is
`completed`. When champ select ends before that (a dodge, a failed poll), the
draft keeps the champion and it stays left out until its slot is cleared or
gets another one, or a new champ select starts. The roles LoLMix is sent are guessed from the locked picks alone,
so a hover cannot move a locked enemy to another lane either. The draft views
keep their own rule and show such a champion as picked. A draft made by hand
has no pick actions, and every pick in it counts as locked.

### What the panel shows

`LolmixRecommendationsPanel.tsx` draws the header and the enemy bar
(`matchup_outlook`) and then chooses: a response with `win_tables` gets
`LolmixWinPanel`, any other the rune card and the build card from
`rune_recommendation` and `build_plan`. The two are never shown together.

The lists by pick rate ("Details") stand under the cards only; the win-rate
panel does not show them.

`LolmixWinPanel` shows, from `win_tables` only:

- the keystone table over all games; a row whose keystone page is loaded
  selects that build, and the panel opens on `start_keystone_id`;
- the selected build. In champ select: its rune page with the numbers of every
  option, and its summoners. In game: its `steps` in play order, with the
  keystone table and the rune page behind one line. A step has the options of
  its table as a line of ticks, and says so when it is from a `first_item`
  view. An item, boots or quest item can be swapped: a click on an option beside
  the pick, or on a row of the step's table, chooses it, and the rest of the
  build is asked for again. "Your picks" above the steps lists the choices with
  a way to take each or all of them back, and says when one could not be
  followed;
- in game, "All items" (`win_tables.items`): every completed item against the
  average of the slots it was bought in, in the games against this lobby and
  over all games. A row opens the same number per enemy;
- behind every rune row and step, the full table of that decision, and for a
  step the same decision in the keystone's view and in the `all` view;
- "Against this lobby": options of the `all` view with a notable shift that is
  not under the cutoff; in champ select only those set before the game
  (`LOLMIX_PREGAME_DECISIONS`). Absent when there is none;
- one line per kind of filter page that failed (`pages.failed` with the text of
  its warning) and for the notes a reader needs. Warnings about filter pages
  are left out of the warning band for that reason. Champ select leaves out
  what is about `first_item` pages.

Without a loaded keystone page there is no build, and the steps (in champ
select the summoners) are what each table of the `all` view picks on its own.
Nothing can be chosen then.

`bun run --bun test:orchestration` additionally checks repeated cleanup,
startup timeout/interruption, child-process/listener cleanup, existing-service
ownership and Bun runtime selection. `check:all` runs these regression tests.
On Linux, the cleanup assertions distinguish exited zombies from running
processes and still verify that owned listeners close. Minimal containers whose
PID 1 does not reap orphaned children can retain zombie process-table entries
after forced shutdown; these are not running services.

For desktop development, `bun run --bun tauri dev` works from the root. Native builds
also need Rust and platform prerequisites; keep them separate from web checks.

## Windows desktop LoLMix lifecycle

Opening DraftGap automatically starts LoLMix for `127.0.0.1` or `localhost`
using the port in Settings (default `8765`). The connection waits for startup
and verifies the HTTP health/schema. Retry reports startup errors and can retry
after they are fixed. Remote hosts and other platforms still use an external server.

Run `setup:all` once to prepare the sibling LoLMix checkout and its `.venv`.
The EXE runs that environment's Python directly, without a terminal, `uv`,
dependency installation, or a package-runner process. LoLMix remains a separate
checkout; Python and its dependencies are not bundled into the EXE. Discovery
uses `LOLMIX_REPO` if set (an absolute path), a `lolmix` sibling beside/above the
EXE, then the build-time sibling checkout for a copied local EXE.

Only one DraftGap instance runs; opening the EXE again focuses the existing
window. Native startup requests are serialized, and obsolete queued settings
are discarded before they can change the server. An already-running compatible
server is reused and remains externally owned: DraftGap never stops it. An
occupied port with an incompatible service produces an error instead of spawning.

Each owned server tree is placed in a Windows Job Object **during process
creation**, including the Windows Python venv launcher and any descendants.
On close/restart, EOF asks LoLMix to shut down; after a bounded grace period,
the job is terminated and its processes are awaited. Windows also kills the
job on a DraftGap crash/forced termination. Changing the host or port stops the
previous owned server before starting another. Logs go to `lolmix-server.log`
in Tauri's app log directory; startup errors show the full path.

Native regression tests: `cargo test --manifest-path apps/frontend/src-tauri/Cargo.toml`.
These require the prepared LoLMix `.venv` on Windows, use synthetic catalog
data, and exercise real process/HTTP cleanup without live League or Lolalytics.
Also run `check:all`, rebuild the EXE and verify open, duplicate open, close,
reopen and forced termination on Windows. Native checks are separate from the
portable cloud checks.

## Codex Cloud environment

### Reproducible bootstrap for the combined saved environment

The two `main` branches do not yet contain coordinated setup. For the reviewed
3.2.2 integration, select DraftGap branch
`codex/integrate-draftgap-v3.2.2-20261014` **after it has been pushed**, and LoLMix
branch `codex/cloud-cross-repo-setup-20260930` at
`c2b870b0053362e7dc649411b869727f96b96800`. The latter already exists remotely.
Do not substitute a local-only companion branch in saved selectors.

With mounts `/workspace/draftgap` and `/workspace/lolmix`, set the saved Install
script to:

```sh
bash /workspace/draftgap/scripts/cloud-install.sh
```

This tracked bootstrap requires Git, npm, uv and Python 3.12 availability. It
installs pinned Bun into the sibling `.cloud-tools` directory, creates writable
caches and a non-secret `.cloud-setup/env.sh`, installs both locked dependency
sets, and runs the complete checks under the tracked Linux child subreaper.
It preserves selected revisions and dirty files; it never fetches, switches
branches, changes authentication/network policy or publishes. A LoLMix revision
without locked setup fails explicitly. No old untracked `install.sh` or
`run-reaped.py` is required.

Replace the saved Start instructions that force September branches with:

> Keep the selected repository revisions. Read both AGENTS.md files and
> draftgap/docs/cross-repo.md. Source /workspace/.cloud-setup/env.sh in every
> Bash shell. If it or dependencies are missing, run
> bash /workspace/draftgap/scripts/cloud-install.sh. Print both source SHAs and
> statuses. Run bun run --bun setup:all when dependencies change. From DraftGap,
> run uv run --project "$LOLMIX_REPO" --locked --no-sync python
> scripts/lib/run-reaped.py bun run --bun check:all after relevant changes.
> Never automatically switch back to a setup branch. Preserve network/auth
> settings. Do not run publishing scripts. Windows runtime checks remain separate.

Save/publish these product settings, then launch a fresh task and verify the
selected source pair and bootstrap exit status. Updating files in one running
task does not update the saved environment. Until the integration branch is
delivered and these settings are applied, fresh-launch reproducibility is not
verified. Selecting `main` would omit the coordinated scripts and Python lockfile;
the former untracked installer instead forced older setup revisions and would
omit the latest user/upstream integration.

### General environment guidance

Create a **new combined environment**, preserving the existing migrated
LoLMix environment. Select **both** `i4TsU/lolmix` and `i4TsU/draftgap` in the
repository selector. Inspect the resulting mount paths; if they are not siblings,
set `LOLMIX_REPO` to the actual LoLMix path. Do not assume an existing environment
has a control for adding another repository.

Ask setup to install Bun 1.3.6, `uv`, and Python 3.12, then use the following
Install script after substituting the two **observed** checkout paths:

```sh
set -eu
export LOLMIX_REPO="<absolute-lolmix-checkout>"
cd "<absolute-draftgap-checkout>"
bun run --bun setup:all
bun run --bun check:all
```

Use this Start skill:

> Locate the DraftGap and LoLMix checkouts and set LOLMIX_REPO if they are not
> siblings. Read both AGENTS.md files and draftgap/docs/cross-repo.md. Check Bun
> 1.3.6, Python 3.12 and uv are available, and print both Git SHAs/statuses.
> Run `bun run --bun check:all` from DraftGap after relevant changes; run
> `bun run --bun setup:all` first if dependencies changed. For interactive web/service
> development, use `bun run --bun dev:all` in a managed terminal with stdin kept open
> (tty=true for Codex terminal tools), only when the existing network policy
> permits DDragon metadata requests. Confirm
> `/health` reports app=lolmix and schema_version=1, and Vite is ready on
> 127.0.0.1:3000. Stop only the services started by this task. Keep changes in
> each repository and report both diffs/tests; commit/push independently only
> when authorized. If live-service startup is blocked by network access, use the
> deterministic integration check; do not change the network policy. Do not run
> dataset publishing or update publishing scripts.

Keep the environment private and retain existing network/auth settings. The
deterministic check requires package-install access, but no production secrets,
S3 publishing credentials, Riot keys, browser clearance files or new recipients.
Live external data checks are optional and may need separately approved access.
Real service startup loads DDragon metadata from `ddragon.leagueoflegends.com`
unless it is cached. Frontend data comes from `bucket.draftgap.com`; live build
requests involve Lolalytics. These destinations are not needed by the contract
test. Do not silently add them to the environment's allowed domains.

Review setup results, publish the prepared environment, and launch a **fresh**
task to verify both repos are present and writable and `check:all` passes. Existing
tasks retain their own state; environment setup is not a backup of local dirty
files. Commit/review intended local source before expecting it in cloud checkouts.
Official guidance: https://learn.chatgpt.com/docs/environments/cloud-environments

## Validation limits and coordinated changes

Linux cloud can validate Python math/parser tests, TypeScript behavior, builds,
and the HTTP boundary. It cannot establish Windows desktop/WebView2 acceptance,
DPAPI browser-cookie access, or interaction with a local League client. Run those
on Windows when relevant. The current CORS policy allows localhost/Tauri origins,
not arbitrary remote previews; do not broaden it just to make a preview work.
Live Lolalytics fetches can still be affected by network policy or Cloudflare.

Record the tested commit pair in coordinated PR descriptions. Source history
remains independent: changes to both projects need two commits/PRs. The current
contract is schema version 1; schema changes require compatibility decisions and
the contract check in both directions before rollout. New top-level keys are
additive and leave the version alone. A package version shown in
health does not prove which source commit a running server uses.

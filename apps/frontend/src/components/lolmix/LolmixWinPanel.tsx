import { Component, Index, Match, Show, Switch, createMemo } from "solid-js";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type { LolmixAnalyzeResponse } from "../../api/lolmix-api";
import type {
    LolmixWinBuild,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import { useLolClient } from "../../contexts/LolClientContext";
import { useLolmix } from "../../contexts/LolmixContext";
import { cn } from "../../utils/style";
import { LolmixSizedColumn } from "./LolmixSizedColumn";
import { LolmixWinItems } from "./LolmixWinItems";
import { LolmixWinLobbySection } from "./LolmixWinLobbySection";
import { LolmixWinNotes } from "./LolmixWinNotes";
import { WinDiff, WinGamesShare, WinRuneIcon, WinTags } from "./LolmixWinParts";
import { LolmixWinRunePage } from "./LolmixWinRunePage";
import { LolmixWinSteps } from "./LolmixWinSteps";
import {
    LolmixWinDecisionTable,
    LolmixWinFullTable,
    type LolmixWinDisclosure,
} from "./LolmixWinTable";
import {
    LOLMIX_PREGAME_DECISIONS,
    LOLMIX_PREGAME_STEPS,
    lolmixLayoutStage,
    lolmixSelectedWinKeystoneId,
    lolmixWinIsOpen,
    lolmixWinStageLayout,
    type LolmixLayoutBlock,
    type LolmixRowSize,
    type LolmixStageLayout,
} from "./lolmix-layout";
import {
    lolmixWinBuildHeading,
    lolmixWinContext,
    lolmixWinKeystoneTable,
    lolmixWinRunes,
    lolmixWinShownBuild,
    type LolmixWinBuildHeading,
    type LolmixWinContext,
    type LolmixWinRunes,
    type LolmixWinTableModel,
} from "./lolmix-win";
import { lolmixWinBuildNow, type LolmixWinChooser } from "./lolmix-win-path";

// The panel for a response that carries `win_tables`: every decision as a
// table sorted by win-rate difference, and one build per loaded keystone page.
//
// Blocks, placed by lolmixWinStageLayout (lolmix-layout.ts):
//   winKeystones  the keystone table over all games; a row with a loaded page
//                 selects that build
//   winHeading    the shown build's keystone with its numbers
//   winRunes      the build's rune page with the numbers of every option
//   winSteps      the build steps (LolmixWinSteps), in game; the player can
//                 take other items there, and the build follows
//   winSummoners  the summoner spells alone, in champ select
//   winItems      every completed item against this lobby, whatever the slot
//                 (LolmixWinItems), in game
//   winLobby      options this lobby moves (LolmixWinLobbySection); in champ
//                 select the keystones and summoners only
//   winNotes      failed pages and notes (LolmixWinNotes); in champ select
//                 without those about first items
//   winSummary    in game: one line for keystone and runes that can be opened
//
// The view models are memos on the response, so a selection or a stage change
// rebuilds nothing but its own part, and rows are drawn with <Index>, so a new
// response for the same champion updates the numbers in place.

type BlockProps = {
    data: LolmixAnalyzeResponse;
    block: LolmixWinTables;
    ctx: LolmixWinContext;
    layout: LolmixStageLayout;
    keystones: LolmixWinTableModel | undefined;
    build: LolmixWinBuild | undefined;
    // With what the player changed since the answer.
    buildNow: LolmixWinBuild | undefined;
    heading: LolmixWinBuildHeading | undefined;
    runes: LolmixWinRunes | undefined;
    disclosure: LolmixWinDisclosure;
    chooser: LolmixWinChooser;
    onSelectKeystone: (keystoneId: number) => void;
};

export const LolmixWinPanel: Component<{
    data: LolmixAnalyzeResponse;
    block: LolmixWinTables;
    dataset: Dataset | undefined;
}> = (props) => {
    const { stage } = useLolClient();
    const {
        runePageScope,
        winKeystoneSelection,
        selectWinKeystone,
        winOpenState,
        setWinOpen,
        winPath,
        chooseWinItem,
        clearWinPath,
        isUpdating,
    } = useLolmix();
    const ctx = createMemo(() => lolmixWinContext(props.data, props.dataset));
    const keystones = createMemo(() =>
        lolmixWinKeystoneTable(props.block, ctx()),
    );
    const build = createMemo(() =>
        lolmixWinShownBuild(
            props.block,
            lolmixSelectedWinKeystoneId(
                winKeystoneSelection(),
                runePageScope(),
            ),
        ),
    );
    const heading = createMemo(() => {
        const current = build();
        return current
            ? lolmixWinBuildHeading(props.block, current, ctx(), keystones())
            : undefined;
    });
    const runes = createMemo(() => {
        const current = build();
        return current
            ? lolmixWinRunes(props.block, current, ctx())
            : undefined;
    });
    // The layout depends on the stage and on what there is to show, not on
    // the response itself: a new response for the same champion keeps it, and
    // with it every mounted block.
    const hasKeystones = createMemo(() => keystones() !== undefined);
    const hasBuild = createMemo(() => build() !== undefined);
    const hasRunes = createMemo(() => runes() !== undefined);
    const hasItems = createMemo(() => props.block.items !== undefined);
    const layout = createMemo(() =>
        lolmixWinStageLayout({
            stage: lolmixLayoutStage(stage()),
            hasKeystones: hasKeystones(),
            hasBuild: hasBuild(),
            hasRunes: hasRunes(),
            hasItems: hasItems(),
        }),
    );
    const disclosure: LolmixWinDisclosure = {
        isOpen: (key) => lolmixWinIsOpen(winOpenState(), runePageScope(), key),
        setOpen: setWinOpen,
    };
    const chooser = createMemo(
        (): LolmixWinChooser => ({
            path: winPath(),
            updating: isUpdating(),
            choose: chooseWinItem,
            clear: clearWinPath,
        }),
    );
    const buildNow = createMemo(() =>
        lolmixWinBuildNow(props.block, build(), chooser()),
    );
    // Getters, so a block reads only what it draws.
    const blockProps: BlockProps = {
        get data() {
            return props.data;
        },
        get block() {
            return props.block;
        },
        get ctx() {
            return ctx();
        },
        get layout() {
            return layout();
        },
        get keystones() {
            return keystones();
        },
        get build() {
            return build();
        },
        get buildNow() {
            return buildNow();
        },
        get heading() {
            return heading();
        },
        get runes() {
            return runes();
        },
        disclosure,
        get chooser() {
            return chooser();
        },
        onSelectKeystone: selectWinKeystone,
    };
    const twoColumns = () =>
        layout().main.length > 0 && layout().side.length > 0;
    const column = (blocks: () => LolmixLayoutBlock[]) => (
        <LolmixSizedColumn
            stage={layout().stage}
            blocks={blocks()}
            render={(slot) => (
                <WinBlock {...blockProps} name={slot.block} size={slot.size} />
            )}
        />
    );

    return (
        <div class="flex flex-col gap-2">
            <Show when={layout().strip.length > 0}>
                {column(() => layout().strip)}
            </Show>
            <Show when={layout().main.length > 0}>
                <div
                    class={cn(
                        "grid grid-cols-1 items-start gap-x-4 gap-y-2",
                        // Side by side, the rune page (the side blocks)
                        // stands left over both rows with at least the width
                        // at which it is drawn large, and the summoners and
                        // the lobby stand right. Stacked, the summoners come
                        // first: they are one row.
                        twoColumns() &&
                            "@min-[63rem]/lolmix:grid-cols-[minmax(40rem,1fr)_minmax(22rem,30rem)] @min-[63rem]/lolmix:grid-rows-[auto_1fr]",
                    )}
                >
                    {column(() => layout().main)}
                    <Show when={layout().side.length > 0}>
                        <div class="min-w-0 @min-[63rem]/lolmix:col-start-1 @min-[63rem]/lolmix:row-span-2 @min-[63rem]/lolmix:row-start-1">
                            {column(() => layout().side)}
                        </div>
                    </Show>
                    <Show when={layout().under.length > 0}>
                        {column(() => layout().under)}
                    </Show>
                </div>
            </Show>
            <Show when={layout().foot.length > 0}>
                {column(() => layout().foot)}
            </Show>
        </div>
    );
};

const WinBlock: Component<
    BlockProps & { name: LolmixLayoutBlock; size: LolmixRowSize }
> = (props) => (
    <Switch>
        <Match when={props.name === "winKeystones" && props.keystones}>
            {(table) => <Keystones {...props} table={table()} />}
        </Match>
        <Match when={props.name === "winHeading" && props.heading}>
            {(heading) => <Heading heading={heading()} />}
        </Match>
        <Match when={props.name === "winRunes" && props.runes}>
            {(runes) => <Runes {...props} runes={runes()} />}
        </Match>
        <Match when={props.name === "winSummary"}>
            <Summary {...props} />
        </Match>
        <Match when={props.name === "winSteps"}>
            <LolmixWinSteps
                block={props.block}
                build={props.build}
                ctx={props.ctx}
                size={props.size}
                width="panel"
                disclosure={props.disclosure}
                chooser={props.chooser}
            />
        </Match>
        <Match when={props.name === "winItems"}>
            <LolmixWinItems
                block={props.block}
                build={props.buildNow}
                ctx={props.ctx}
                disclosure={props.disclosure}
            />
        </Match>
        <Match when={props.name === "winSummoners"}>
            <LolmixWinSteps
                block={props.block}
                build={props.build}
                ctx={props.ctx}
                // One row, read before anything else: always large.
                size="large"
                // Beside the rune page a column of the panel, otherwise its
                // whole width.
                width={props.layout.side.length > 0 ? "column" : "panel"}
                disclosure={props.disclosure}
                only={LOLMIX_PREGAME_STEPS}
            />
        </Match>
        <Match when={props.name === "winLobby"}>
            <LolmixWinLobbySection
                block={props.block}
                build={props.buildNow}
                ctx={props.ctx}
                disclosure={props.disclosure}
                decisions={
                    props.layout.stage === "champ-select"
                        ? LOLMIX_PREGAME_DECISIONS
                        : undefined
                }
            />
        </Match>
        <Match when={props.name === "winNotes"}>
            <LolmixWinNotes
                data={props.data}
                block={props.block}
                ctx={props.ctx}
                pregame={props.layout.stage === "champ-select"}
            />
        </Match>
    </Switch>
);

const Keystones: Component<BlockProps & { table: LolmixWinTableModel }> = (
    props,
) => {
    const selectedKey = () =>
        props.table.rows.find((row) => row.ids[0] === props.build?.keystone_id)
            ?.key;
    return (
        <LolmixWinDecisionTable
            table={props.table}
            disclosure={props.disclosure}
            selectedKey={selectedKey()}
            width="panel"
            onSelect={(row) => {
                const id = row.ids[0];
                if (id !== undefined) props.onSelectKeystone(id);
            }}
        />
    );
};

// The shown build: its keystone, the difference of that keystone's games, and
// the games and share that number rests on.
const Heading: Component<{ heading: LolmixWinBuildHeading }> = (props) => (
    <div
        class="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 border-t border-neutral-800 pt-2"
        title={props.heading.title}
    >
        <WinRuneIcon
            src={props.heading.icon}
            name={props.heading.name}
            class="h-7 w-7"
        />
        <h3 class="text-sm font-bold uppercase tracking-wide text-neutral-50">
            {props.heading.name}
        </h3>
        <Show when={props.heading.diff}>
            {(diff) => <WinDiff number={diff()} class="text-base" />}
        </Show>
        <span class="whitespace-nowrap text-xs tabular-nums text-neutral-300">
            <Show when={props.heading.wrText}>
                {props.heading.wrText}
                <span class="text-neutral-500"> WR</span>
            </Show>
            <Show when={props.heading.gamesText}>
                <span class="ml-2">{props.heading.gamesText}</span>
                <span class="text-neutral-500"> games</span>
            </Show>
            <Show when={props.heading.shareText}>
                <span class="ml-2">{props.heading.shareText}</span>
                <span class="text-neutral-500"> share</span>
            </Show>
        </span>
        <WinTags tags={props.heading.tags} />
    </div>
);

const Runes: Component<
    BlockProps & { runes: LolmixWinRunes; size: LolmixRowSize }
> = (props) => (
    <LolmixWinRunePage
        runes={props.runes}
        size={props.size}
        disclosure={props.disclosure}
        renderTable={(viewKey, decision) => (
            <LolmixWinFullTable
                block={props.block}
                ctx={props.ctx}
                viewKey={viewKey}
                decision={decision}
                disclosure={props.disclosure}
            />
        )}
    />
);

// In game the runes are fixed: one line with the build's keystone and its
// numbers. "Show" brings back the keystone table and the rune page.
const Summary: Component<BlockProps> = (props) => {
    const { runeCardOpen, setRuneCardOpen } = useLolmix();
    // Without a build the line is about the row the keystone table picks.
    const pick = () =>
        props.heading ? undefined : props.keystones?.rows.find((r) => r.picked);
    const hidden: LolmixLayoutBlock[] = ["winKeystones", "winRunes"];

    return (
        <div class="flex flex-col gap-2">
            <div
                class="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-md bg-neutral-950/30 px-2.5 py-1.5 text-xs"
                title={props.heading?.title ?? pick()?.title}
            >
                <span class="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                    Runes
                </span>
                <Show when={props.heading ?? pick()}>
                    <WinRuneIcon
                        src={props.heading?.icon ?? iconOf(pick())}
                        name={props.heading?.name ?? pick()?.name ?? ""}
                        class="h-5 w-5"
                    />
                    <span class="font-semibold text-neutral-100">
                        {props.heading?.name ?? pick()?.name}
                    </span>
                    <Show when={props.heading?.diff ?? pick()?.diff}>
                        {(diff) => <WinDiff number={diff()} class="text-sm" />}
                    </Show>
                    <WinGamesShare
                        gamesText={
                            props.heading?.gamesText ?? pick()?.gamesText
                        }
                        shareText={
                            props.heading?.shareText ?? pick()?.shareText
                        }
                    />
                    <Show when={props.heading?.treesText}>
                        <span class="text-neutral-400">
                            {props.heading?.treesText}
                        </span>
                    </Show>
                </Show>
                <button
                    type="button"
                    aria-expanded={runeCardOpen()}
                    class="text-[11px] font-semibold uppercase text-blue-300 hover:text-blue-200"
                    onClick={() => setRuneCardOpen(!runeCardOpen())}
                >
                    {runeCardOpen() ? "Hide" : "Show"}
                </button>
            </div>
            <Show when={runeCardOpen()}>
                <Index each={hidden}>
                    {(name) => (
                        <div
                            class={cn(name() === "winRunes" && "max-w-[30rem]")}
                        >
                            <WinBlock {...props} name={name()} size="regular" />
                        </div>
                    )}
                </Index>
            </Show>
        </div>
    );
};

function iconOf(row: LolmixWinTableModel["rows"][number] | undefined) {
    const icon = row?.icons[0];
    return icon && "src" in icon ? icon.src : undefined;
}

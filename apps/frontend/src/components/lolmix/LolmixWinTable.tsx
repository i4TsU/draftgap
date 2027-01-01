import { Icon } from "solid-heroicons";
import { chevronRight } from "solid-heroicons/solid";
import { Component, Index, Show, createMemo } from "solid-js";
import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import { cn } from "../../utils/style";
import {
    WinAxisMark,
    WinAxisScale,
    WinDiff,
    WinIcons,
    WinLobbyMark,
    WinTags,
} from "./LolmixWinParts";
import {
    type LolmixWinContext,
    type LolmixWinLobby,
    type LolmixWinRowModel,
    type LolmixWinTableModel,
} from "./lolmix-win";
import { lolmixWinChooserTable } from "./lolmix-win-path";
import { lolmixWinTableOfStep } from "./lolmix-win-steps";

// One decision as a table: every row the server sent, highest win-rate
// difference first, with the same columns everywhere. Per row: icons and name
// with its tags, the difference with its margin (the loudest number), the mark
// on the table's common axis, win rate, games and share. Games and share are
// never dropped; the win rate column and the wide axis need room (`width`)
// (LolmixWinTableModel carries every number in the row's title as well).
//
// Rows under the cutoff and rows that are no option are dimmed and
// tagged. A long tail folds behind one control. A row the lobby moves shows
// the shift in a few characters, and the per-enemy numbers when opened.
//
// With `onSelect` the table is a chooser: rows whose `select.available` is
// true can be clicked, and `selectedKey` marks the chosen one. The keystone
// table uses that, and so do the tables behind the item steps.

// What the player opened, kept by the caller so that it outlives the panel.
export type LolmixWinDisclosure = {
    isOpen: (key: string) => boolean;
    setOpen: (key: string, open: boolean) => void;
};

// How much room a table has. "panel": it spans the LoLMix panel and follows
// the panel's width (the win rate column and a wider axis appear when there
// is room). "column": it sits in a column of the panel and stays narrow. The
// panel is the only size container: a container of the table's own made
// every table cost a second pass of style and layout.
export type LolmixWinTableWidth = "panel" | "column";

// Columns: [select] name | difference | games | share | [win rate] | axis.
// Games and share sit right beside the difference at every width.
// The class names are written out so that Tailwind finds them.
//
// Below 24rem (the side column of champ select) a name has no room beside the
// numbers, so a row takes two lines: the name, then the numbers. The step is
// measured on the column (LolmixSizedColumn), which is a container already.
const NARROW = {
    plain: "grid-cols-[max-content_max-content_max-content_minmax(3rem,1fr)] @sm:grid-cols-[minmax(0,1fr)_max-content_max-content_max-content_3.5rem]",
    select: "grid-cols-[1rem_minmax(0,1fr)_max-content_max-content_max-content_3.5rem]",
};
const WIDE = {
    plain: "@lg/lolmix:grid-cols-[minmax(0,1fr)_max-content_max-content_max-content_max-content_7rem] @2xl/lolmix:grid-cols-[minmax(0,1fr)_max-content_max-content_max-content_max-content_11rem]",
    select: "@lg/lolmix:grid-cols-[1rem_minmax(0,1fr)_max-content_max-content_max-content_max-content_7rem] @2xl/lolmix:grid-cols-[1rem_minmax(0,1fr)_max-content_max-content_max-content_max-content_11rem]",
};
// The win rate cell: only where the wide columns have a place for it.
const WR_CELL = {
    panel: "hidden @lg/lolmix:block",
    column: "hidden",
};

const HEAD_CLASS =
    "text-[10px] font-semibold uppercase leading-4 tracking-wide text-neutral-500";

export const LolmixWinDecisionTable: Component<{
    table: LolmixWinTableModel;
    disclosure: LolmixWinDisclosure;
    selectedKey?: string;
    onSelect?: (row: LolmixWinRowModel) => void;
    // Defaults to "column".
    width?: LolmixWinTableWidth;
    class?: string;
}> = (props) => {
    const width = () => props.width ?? "column";
    const tailKey = () => `${props.table.id}/tail`;
    const tailOpen = () => props.disclosure.isOpen(tailKey());
    const rows = createMemo(() =>
        tailOpen()
            ? props.table.rows
            : props.table.rows.filter((row) => !row.tail),
    );
    const chooser = () => !!props.onSelect;

    return (
        <div class={cn("min-w-0", props.class)}>
            <div
                class={cn(
                    "grid items-center gap-x-2.5",
                    NARROW[chooser() ? "select" : "plain"],
                    width() === "panel" && WIDE[chooser() ? "select" : "plain"],
                )}
                role="table"
                aria-label={`${props.table.label}, ${props.table.viewLabel}`}
            >
                <div
                    class="col-span-full grid grid-cols-subgrid items-end border-b border-l-2 border-neutral-800 border-l-transparent pb-0.5 pl-1"
                    role="row"
                >
                    <Show when={chooser()}>
                        <span />
                    </Show>
                    <span
                        class={cn(
                            HEAD_CLASS,
                            "min-w-0",
                            chooser()
                                ? "truncate"
                                : "col-span-full @sm:col-span-1",
                        )}
                        title={props.table.headText}
                    >
                        <span class="text-neutral-300">
                            {props.table.label}
                        </span>
                        <span class="ml-2 font-normal normal-case tracking-normal">
                            {props.table.headText}
                        </span>
                    </span>
                    <span
                        class={cn(HEAD_CLASS, "text-right")}
                        title={`Win-rate difference in points ${props.table.baselineText}, with its 95% margin. Coloured when it is outside that margin.`}
                    >
                        Diff
                    </span>
                    <span class={cn(HEAD_CLASS, "text-right")}>Games</span>
                    <span
                        class={cn(HEAD_CLASS, "text-right")}
                        title="Share of the games in this table"
                    >
                        Share
                    </span>
                    <span
                        class={cn(HEAD_CLASS, "text-right", WR_CELL[width()])}
                    >
                        WR
                    </span>
                    <WinAxisScale axis={props.table.axis} />
                </div>
                <Index each={rows()}>
                    {(row) => (
                        <Row
                            row={row()}
                            table={props.table}
                            disclosure={props.disclosure}
                            chooser={chooser()}
                            selected={
                                props.selectedKey !== undefined &&
                                props.selectedKey === row().key
                            }
                            width={width()}
                            onSelect={props.onSelect}
                        />
                    )}
                </Index>
            </div>
            <Show when={props.table.tailLabel}>
                <button
                    type="button"
                    aria-expanded={tailOpen()}
                    class="mt-0.5 flex items-center gap-1 rounded-sm px-0.5 text-[11px] text-neutral-500 transition hover:text-neutral-200"
                    onClick={() =>
                        props.disclosure.setOpen(tailKey(), !tailOpen())
                    }
                >
                    <Icon
                        path={chevronRight}
                        class={cn(
                            "h-3 w-3 shrink-0 transition",
                            tailOpen() && "rotate-90",
                        )}
                    />
                    {tailOpen()
                        ? `Hide the ${props.table.tailCount} rows under the cutoff`
                        : props.table.tailLabel}
                </button>
            </Show>
            <Show when={props.table.note}>
                <p class="mt-0.5 text-[11px] text-neutral-400">
                    {props.table.note}
                </p>
            </Show>
            <Show when={props.table.cutText}>
                <p class="mt-0.5 text-[11px] text-neutral-500">
                    {props.table.cutText}
                </p>
            </Show>
        </div>
    );
};

const Row: Component<{
    row: LolmixWinRowModel;
    table: LolmixWinTableModel;
    disclosure: LolmixWinDisclosure;
    chooser: boolean;
    selected: boolean;
    width: LolmixWinTableWidth;
    onSelect: ((row: LolmixWinRowModel) => void) | undefined;
}> = (props) => {
    const selectable = () => props.chooser && !!props.row.select?.available;
    // Under the cutoff or no option: quieter, never hidden.
    const dim = () => props.row.underCutoff || props.row.marked;
    const lobbyKey = () => `${props.table.id}/lobby/${props.row.key}`;
    const lobbyOpen = () =>
        !!props.row.lobby?.mark && props.disclosure.isOpen(lobbyKey());
    // Every shift against this lobby is here, also on a row without a mark.
    const title = () =>
        [
            props.row.title,
            props.chooser ? props.row.select?.title : undefined,
            props.row.lobby?.title,
        ]
            .filter(Boolean)
            .join("\n");

    return (
        <div
            class={cn(
                "col-span-full grid grid-cols-subgrid items-center rounded-sm border-l-2 border-transparent py-px pl-1",
                selectable() && "cursor-pointer hover:bg-neutral-800/50",
                props.selected && "border-neutral-200 bg-neutral-800/70",
            )}
            role="row"
            title={title()}
            onClick={() => selectable() && props.onSelect?.(props.row)}
        >
            <Show when={props.chooser}>
                <Show when={selectable()} fallback={<span />}>
                    <button
                        type="button"
                        role="radio"
                        aria-checked={props.selected}
                        aria-label={props.row.select?.title}
                        class={cn(
                            "h-2.5 w-2.5 justify-self-end rounded-full border",
                            props.selected
                                ? "border-neutral-100 bg-neutral-100"
                                : "border-neutral-500",
                        )}
                    />
                </Show>
            </Show>
            <span
                class={cn(
                    "flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5",
                    !props.chooser && "col-span-full @sm:col-span-1",
                )}
            >
                <WinIcons
                    icons={props.row.icons}
                    size="sm"
                    class={dim() ? "opacity-60" : undefined}
                />
                <span
                    class={cn(
                        "truncate text-xs",
                        props.row.picked
                            ? "font-semibold text-neutral-50"
                            : selectable()
                              ? "text-neutral-200"
                              : "text-neutral-300",
                        dim() && "opacity-60",
                    )}
                >
                    {props.row.name}
                </span>
                <WinTags tags={props.row.tags} />
                <Show when={props.row.lobby?.mark}>
                    {(mark) => (
                        <button
                            type="button"
                            aria-expanded={lobbyOpen()}
                            class="ml-auto whitespace-nowrap rounded-sm px-0.5 text-[11px] tabular-nums text-neutral-200 hover:bg-neutral-700/60"
                            title={props.row.lobby?.title}
                            onClick={(event) => {
                                event.stopPropagation();
                                props.disclosure.setOpen(
                                    lobbyKey(),
                                    !lobbyOpen(),
                                );
                            }}
                        >
                            <WinLobbyMark mark={mark()} />
                        </button>
                    )}
                </Show>
            </span>
            <Show
                when={props.row.diff}
                fallback={
                    <span class="text-right text-xs text-neutral-600">–</span>
                }
            >
                {(diff) => (
                    <WinDiff
                        number={diff()}
                        class={cn(
                            "text-right text-sm leading-5",
                            dim() && "opacity-75",
                        )}
                    />
                )}
            </Show>
            <span
                class={cn(
                    "text-right text-xs tabular-nums",
                    props.row.underCutoff
                        ? "text-neutral-500"
                        : "text-neutral-200",
                )}
            >
                {props.row.gamesText}
            </span>
            <span class="text-right text-xs tabular-nums text-neutral-400">
                {props.row.shareText}
            </span>
            <span
                class={cn(
                    "text-right text-xs tabular-nums text-neutral-400",
                    WR_CELL[props.width],
                    dim() && "opacity-60",
                )}
            >
                {props.row.wrText}
            </span>
            <WinAxisMark
                axis={props.table.axis}
                mark={props.row.axis}
                number={props.row.diff}
                class={cn("self-stretch", dim() && "opacity-60")}
            />
            <Show when={lobbyOpen() && props.row.lobby}>
                {(lobby) => <LobbyDetail lobby={lobby()} />}
            </Show>
        </div>
    );
};

// The per-enemy shifts of one row, on demand.
const LobbyDetail: Component<{ lobby: LolmixWinLobby }> = (props) => (
    <div
        class="col-span-full flex flex-wrap items-baseline gap-x-3 gap-y-0.5 pb-1 pl-7 text-[11px] text-neutral-500"
        title={props.lobby.title}
    >
        <span>against this lobby, compared with the other games</span>
        <Index each={props.lobby.enemies}>
            {(entry) => (
                <span
                    class={cn(
                        "whitespace-nowrap",
                        (!entry().notable || entry().lowSample) && "opacity-70",
                    )}
                    title={entry().title}
                >
                    <span class="text-neutral-300">{entry().enemy}</span>{" "}
                    <WinDiff number={entry().shift} class="text-xs" />{" "}
                    <span class="tabular-nums">{entry().gamesText}</span>
                </span>
            )}
        </Index>
        <Show when={props.lobby.average}>
            {(average) => (
                <span class="whitespace-nowrap">
                    <span class="text-neutral-300">average</span>{" "}
                    <WinDiff number={average()} class="text-xs" />
                </span>
            )}
        </Show>
    </div>
);

// The full table of one decision in one view (`viewKey` as in the block:
// "all", "keystone:8229", "first_item:2503"), with the games it is from.
// Mount it only while it is open: it builds its rows when mounted.
export const LolmixWinFullTable: Component<{
    block: LolmixWinTables;
    ctx: LolmixWinContext;
    viewKey: string;
    decision: LolmixWinDecision;
    // The build whose step this table is behind: the tags then follow what the
    // build takes, which can differ from the table's own pick.
    build?: LolmixWinBuild;
    disclosure: LolmixWinDisclosure;
    // Defaults to "column".
    width?: LolmixWinTableWidth;
    class?: string;
    // Makes the table a chooser for the step of `chooseFor`.
    chooseFor?: LolmixWinBuild;
    onSelect?: (row: LolmixWinRowModel) => void;
}> = (props) => {
    const table = createMemo(() => {
        const model = lolmixWinTableOfStep(
            props.block,
            props.viewKey,
            props.decision,
            props.build,
            props.ctx,
        );
        return model && props.chooseFor
            ? lolmixWinChooserTable(model, props.chooseFor)
            : model;
    });
    const selectedKey = () =>
        props.chooseFor?.steps.find((step) => step.decision === props.decision)
            ?.pick.key;
    return (
        <Show when={table()}>
            {(current) => (
                <div
                    class={cn(
                        "rounded-md bg-neutral-950/30 px-2 py-1.5",
                        props.class,
                    )}
                >
                    <LolmixWinDecisionTable
                        table={current()}
                        disclosure={props.disclosure}
                        width={props.width}
                        selectedKey={selectedKey()}
                        onSelect={props.chooseFor ? props.onSelect : undefined}
                    />
                </div>
            )}
        </Show>
    );
};

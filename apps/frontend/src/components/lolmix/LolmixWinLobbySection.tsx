import { Icon } from "solid-heroicons";
import { chevronRight } from "solid-heroicons/solid";
import { Component, Index, Show, createMemo } from "solid-js";
import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import { cn } from "../../utils/style";
import { WinDiff, WinIcons } from "./LolmixWinParts";
import { LolmixWinFullTable, type LolmixWinDisclosure } from "./LolmixWinTable";
import type { LolmixWinContext } from "./lolmix-win";
import {
    lolmixWinLobbySection,
    type LolmixWinLobbyGroup,
    type LolmixWinLobbyRow,
} from "./lolmix-win-lobby";

// "Against this lobby": the options whose difference moves notably against one
// of these enemies or on average, grouped by decision. What counts is decided
// in lolmix-win-lobby.ts; nothing is drawn when nothing does. A group's heading
// opens the full table over all games, where every row has its shifts.

const MORE_KEY = "lobby/more";
const groupKey = (group: LolmixWinLobbyGroup) => `lobby/${group.decision}`;

export const LolmixWinLobbySection: Component<{
    block: LolmixWinTables;
    build: LolmixWinBuild | undefined;
    ctx: LolmixWinContext;
    disclosure: LolmixWinDisclosure;
    // The only decisions to report, when given.
    decisions?: readonly LolmixWinDecision[];
}> = (props) => {
    const section = createMemo(() =>
        lolmixWinLobbySection(
            props.block,
            props.build,
            props.ctx,
            props.decisions,
        ),
    );
    const all = () => props.disclosure.isOpen(MORE_KEY);
    // A group with nothing among the first rows waits behind "more", unless
    // its table is open.
    const groups = () =>
        section()?.groups.filter(
            (group) =>
                all() ||
                group.rows.some((row) => row.first) ||
                props.disclosure.isOpen(groupKey(group)),
        ) ?? [];

    return (
        <Show when={section()}>
            {(current) => (
                <section
                    class="border-t border-neutral-800 pt-2"
                    aria-label="Against this lobby"
                >
                    <div
                        class="flex flex-wrap items-baseline gap-x-2 pb-1"
                        title={current().title}
                    >
                        <h3 class="text-[11px] font-semibold uppercase tracking-wide text-neutral-300">
                            Against this lobby
                        </h3>
                        <span class="text-[11px] text-neutral-500">
                            {current().sourceText}
                        </span>
                        <Show when={current().hasBuildRows}>
                            <span class="text-[11px] text-neutral-500">
                                ring: in the build
                            </span>
                        </Show>
                    </div>
                    <div class="gap-x-6 @2xl:columns-2">
                        <Index each={groups()}>
                            {(group) => (
                                <Group {...props} group={group()} all={all()} />
                            )}
                        </Index>
                    </div>
                    <Show when={current().moreCount > 0}>
                        <button
                            type="button"
                            aria-expanded={all()}
                            class="flex items-center gap-1 rounded-sm px-0.5 text-[11px] text-neutral-500 transition hover:text-neutral-200"
                            onClick={() =>
                                props.disclosure.setOpen(MORE_KEY, !all())
                            }
                        >
                            <Icon
                                path={chevronRight}
                                class={cn(
                                    "h-3 w-3 shrink-0 transition",
                                    all() && "rotate-90",
                                )}
                            />
                            {all()
                                ? "Show fewer"
                                : `${current().moreCount} more ${current().moreCount === 1 ? "option" : "options"}`}
                        </button>
                    </Show>
                </section>
            )}
        </Show>
    );
};

const Group: Component<{
    group: LolmixWinLobbyGroup;
    all: boolean;
    block: LolmixWinTables;
    ctx: LolmixWinContext;
    disclosure: LolmixWinDisclosure;
}> = (props) => {
    const key = () => groupKey(props.group);
    const open = () => props.disclosure.isOpen(key());
    const rows = () =>
        props.all
            ? props.group.rows
            : props.group.rows.filter((row) => row.first);
    return (
        <div class="break-inside-avoid pb-1.5">
            <button
                type="button"
                aria-expanded={open()}
                title="Every row over all games. Hover a row for its shift against each enemy."
                class="flex items-center gap-1 text-[10px] font-semibold uppercase leading-4 tracking-wide text-neutral-500 transition hover:text-neutral-200"
                onClick={() => props.disclosure.setOpen(key(), !open())}
            >
                <Icon
                    path={chevronRight}
                    class={cn(
                        "h-3 w-3 shrink-0 transition",
                        open() && "rotate-90",
                    )}
                />
                {props.group.label}
            </button>
            <Index each={rows()}>{(row) => <Row row={row()} />}</Index>
            <Show when={open()}>
                <LolmixWinFullTable
                    block={props.block}
                    ctx={props.ctx}
                    viewKey="all"
                    decision={props.group.decision}
                    disclosure={props.disclosure}
                />
            </Show>
        </div>
    );
};

const Row: Component<{ row: LolmixWinLobbyRow }> = (props) => (
    <div class="grid grid-cols-[8.5rem_minmax(0,1fr)] items-start gap-x-2 py-0.5 text-xs">
        <span
            class="flex min-h-5 min-w-0 items-center gap-1 pl-0.5"
            title={
                props.row.inBuild
                    ? `${props.row.name}, in the build shown above`
                    : props.row.name
            }
        >
            <span
                class={cn(
                    "flex shrink-0 items-center gap-px rounded-sm",
                    props.row.inBuild &&
                        "ring-2 ring-neutral-200 ring-offset-1 ring-offset-neutral-900",
                )}
            >
                <WinIcons icons={props.row.icons} size="sm" />
            </span>
            <Show when={props.row.icons.length === 1}>
                <span
                    class={cn(
                        "ml-1 line-clamp-2 min-w-0 leading-4",
                        props.row.inBuild
                            ? "font-semibold text-neutral-50"
                            : "text-neutral-300",
                    )}
                >
                    {props.row.name}
                </span>
            </Show>
        </span>
        <span class="grid min-w-0 grid-cols-1 gap-x-4 @md:grid-cols-2 @2xl:grid-cols-1">
            <Index each={props.row.shifts}>
                {(shift) => (
                    <span
                        class={cn(
                            "flex min-w-0 items-baseline gap-x-1 leading-5",
                            shift().key === "average" && "col-span-full",
                        )}
                        title={shift().title}
                    >
                        <span
                            class={cn(
                                "w-2.5 shrink-0 text-[9px]",
                                shift().number.direction === "up"
                                    ? "text-winrate-good"
                                    : "text-winrate-meh",
                            )}
                            aria-hidden="true"
                        >
                            {shift().number.direction === "up" ? "▲" : "▼"}
                        </span>
                        <WinDiff
                            number={shift().number}
                            class="w-[3.75rem] shrink-0"
                        />
                        <span class="min-w-0 truncate text-neutral-300">
                            {shift().label}
                        </span>
                        <span class="shrink-0 tabular-nums text-neutral-400">
                            {shift().gamesText}
                        </span>
                    </span>
                )}
            </Index>
        </span>
    </div>
);

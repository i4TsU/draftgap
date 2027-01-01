import { Icon } from "solid-heroicons";
import { chevronRight } from "solid-heroicons/solid";
import { Component, Index, Show, createMemo } from "solid-js";
import type {
    LolmixWinBuild,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import { cn } from "../../utils/style";
import {
    WinAxisMark,
    WinAxisScale,
    WinDiff,
    WinIcon,
    WinTags,
} from "./LolmixWinParts";
import type { LolmixWinDisclosure } from "./LolmixWinTable";
import type { LolmixWinContext } from "./lolmix-win";
import {
    lolmixWinItems,
    type LolmixWinItemModel,
    type LolmixWinItemsModel,
} from "./lolmix-win-items";

// Every completed item in the games against this lobby, whatever the slot
// (lolmix-win-items.ts). A row opens the same number per enemy. In game only,
// below the build.
//
// Columns: name | against the lobby | games | [win rate] | all games | share |
// axis. Without an enemy the lobby columns hold the numbers over all games and
// the column for those is gone. In a narrow column a name has its own line.

const GRID = {
    lobby: "grid-cols-[max-content_max-content_max-content_max-content_minmax(0,1fr)] @md:grid-cols-[minmax(0,1fr)_max-content_max-content_max-content_max-content_3.5rem] @2xl:grid-cols-[minmax(0,1fr)_max-content_max-content_max-content_max-content_max-content_11rem]",
    all: "grid-cols-[max-content_max-content_max-content_minmax(0,1fr)] @md:grid-cols-[minmax(0,1fr)_max-content_max-content_max-content_3.5rem] @2xl:grid-cols-[minmax(0,1fr)_max-content_max-content_max-content_max-content_11rem]",
};
const WIDE_ONLY = "hidden @2xl:block";

const HEAD_CLASS =
    "text-right text-[10px] font-semibold uppercase leading-4 tracking-wide text-neutral-500";

const TAIL_KEY = "items/tail";

export const LolmixWinItems: Component<{
    block: LolmixWinTables;
    // Names the slot of an item the shown build takes.
    build: LolmixWinBuild | undefined;
    ctx: LolmixWinContext;
    disclosure: LolmixWinDisclosure;
}> = (props) => {
    const items = createMemo(() =>
        lolmixWinItems(props.block, props.build, props.ctx),
    );
    return (
        <Show when={items()}>
            {(current) => (
                <Table items={current()} disclosure={props.disclosure} />
            )}
        </Show>
    );
};

const Table: Component<{
    items: LolmixWinItemsModel;
    disclosure: LolmixWinDisclosure;
}> = (props) => {
    const tailOpen = () => props.disclosure.isOpen(TAIL_KEY);
    const rows = createMemo(() =>
        tailOpen()
            ? props.items.rows
            : props.items.rows.filter((row) => !row.tail),
    );
    return (
        <section
            class="border-t border-neutral-800 pt-2"
            aria-label="All items"
        >
            <div class="flex flex-wrap items-baseline gap-x-2 pb-1">
                <h3 class="text-[11px] font-semibold uppercase tracking-wide text-neutral-300">
                    All items
                </h3>
                <span class="text-[11px] text-neutral-500">
                    {props.items.headText}
                </span>
            </div>
            <div
                class={cn(
                    "grid items-center gap-x-2.5 @2xl:gap-x-4",
                    GRID[props.items.hasLobby ? "lobby" : "all"],
                )}
                role="table"
                aria-label="All items"
            >
                <div
                    class="col-span-full grid grid-cols-subgrid items-end border-b border-neutral-800 pb-0.5"
                    role="row"
                >
                    <span
                        class={cn(
                            HEAD_CLASS,
                            "col-span-full text-left @md:col-span-1",
                        )}
                    >
                        Item
                    </span>
                    <span
                        class={cn(HEAD_CLASS, "text-neutral-300")}
                        title={props.items.mainTitle}
                    >
                        {props.items.mainLabel}
                    </span>
                    <span class={HEAD_CLASS}>Games</span>
                    <span
                        class={cn(HEAD_CLASS, WIDE_ONLY)}
                        title="Plain win rate of the games with the item"
                    >
                        WR
                    </span>
                    <Show when={props.items.hasLobby}>
                        <span class={HEAD_CLASS} title={props.items.allTitle}>
                            All games
                        </span>
                    </Show>
                    <span
                        class={HEAD_CLASS}
                        title="Share of all the champion's games that have the item"
                    >
                        Share
                    </span>
                    <WinAxisScale
                        axis={props.items.axis}
                        class="hidden @md:block"
                    />
                </div>
                <Index each={rows()}>
                    {(row) => (
                        <Row
                            row={row()}
                            items={props.items}
                            disclosure={props.disclosure}
                        />
                    )}
                </Index>
            </div>
            <Show when={props.items.tailLabel}>
                <button
                    type="button"
                    aria-expanded={tailOpen()}
                    class="mt-0.5 flex items-center gap-1 rounded-sm px-0.5 text-[11px] text-neutral-500 transition hover:text-neutral-200"
                    onClick={() =>
                        props.disclosure.setOpen(TAIL_KEY, !tailOpen())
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
                        ? `Hide the ${props.items.tailCount} items under the cutoff`
                        : props.items.tailLabel}
                </button>
            </Show>
            <Show when={props.items.cutText}>
                <p class="mt-0.5 text-[11px] text-neutral-500">
                    {props.items.cutText}
                </p>
            </Show>
            <Show when={props.items.note}>
                <p class="mt-0.5 text-[11px] text-neutral-400">
                    {props.items.note}
                </p>
            </Show>
        </section>
    );
};

const Row: Component<{
    row: LolmixWinItemModel;
    items: LolmixWinItemsModel;
    disclosure: LolmixWinDisclosure;
}> = (props) => {
    const key = () => `items/${props.row.key}`;
    const canOpen = () => props.row.enemies.length > 0;
    const open = () => canOpen() && props.disclosure.isOpen(key());
    const main = () => (props.items.hasLobby ? props.row.lobby : props.row.all);
    const mainGames = () =>
        props.items.hasLobby ? props.row.lobbyGamesText : props.row.gamesText;
    const mainWr = () =>
        props.items.hasLobby ? props.row.lobbyWrText : props.row.wrText;
    const number = () =>
        cn(
            "text-right text-xs tabular-nums",
            props.row.dim ? "text-neutral-500" : "text-neutral-200",
        );
    return (
        <div
            class={cn(
                "col-span-full grid grid-cols-subgrid items-center rounded-sm py-px",
                canOpen() && "cursor-pointer hover:bg-neutral-800/50",
                open() && "bg-neutral-800/40",
            )}
            role="row"
            title={props.row.title}
            onClick={() =>
                canOpen() && props.disclosure.setOpen(key(), !open())
            }
        >
            <span class="col-span-full flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 @md:col-span-1">
                <Show when={canOpen()} fallback={<span class="w-3 shrink-0" />}>
                    <button
                        type="button"
                        aria-expanded={open()}
                        aria-label={`${props.row.name} against each enemy`}
                        class="shrink-0"
                    >
                        <Icon
                            path={chevronRight}
                            class={cn(
                                "h-3 w-3 text-neutral-500 transition",
                                open() && "rotate-90",
                            )}
                        />
                    </button>
                </Show>
                <WinIcon
                    icon={props.row.icon}
                    size="sm"
                    class={props.row.dim ? "opacity-60" : undefined}
                />
                <span
                    class={cn(
                        "truncate text-xs",
                        props.row.inBuild
                            ? "font-semibold text-neutral-50"
                            : "text-neutral-200",
                        props.row.dim && "opacity-60",
                    )}
                >
                    {props.row.name}
                </span>
                <WinTags tags={props.row.tags} />
            </span>
            <Show
                when={main()}
                fallback={
                    <span class="text-right text-xs text-neutral-600">–</span>
                }
            >
                {(diff) => (
                    <WinDiff
                        number={diff()}
                        class={cn(
                            "text-right text-sm leading-5",
                            props.row.dim && "opacity-75",
                        )}
                    />
                )}
            </Show>
            <span class={number()}>{mainGames()}</span>
            <span class={cn(number(), WIDE_ONLY, "text-neutral-400")}>
                {mainWr()}
            </span>
            <Show when={props.items.hasLobby}>
                <WinDiff
                    number={props.row.all}
                    class={cn(
                        "text-right text-xs",
                        props.row.dim && "opacity-75",
                    )}
                />
            </Show>
            <span class="text-right text-xs tabular-nums text-neutral-400">
                {props.row.shareText}
            </span>
            <WinAxisMark
                axis={props.items.axis}
                mark={props.row.axis}
                number={main()}
                class={cn(
                    "hidden self-stretch @md:block",
                    props.row.dim && "opacity-60",
                )}
            />
            <Show when={open()}>
                <Enemies row={props.row} />
            </Show>
        </div>
    );
};

// The item against each enemy alone. An arrow marks one against whom it does
// clearly better or worse than in the champion's other games.
const Enemies: Component<{ row: LolmixWinItemModel }> = (props) => (
    <div class="col-span-full flex flex-wrap items-baseline gap-x-4 gap-y-0.5 pb-1 pl-10 text-[11px] text-neutral-500">
        <Index each={props.row.enemies}>
            {(entry) => (
                <span class="whitespace-nowrap" title={entry().title}>
                    <span class="text-neutral-300">vs {entry().enemy}</span>{" "}
                    <Show when={entry().diff}>
                        {(diff) => <WinDiff number={diff()} class="text-xs" />}
                    </Show>
                    <Show when={entry().moved}>
                        <span
                            class={cn(
                                "ml-0.5 text-[9px]",
                                entry().moved === "up"
                                    ? "text-winrate-good"
                                    : "text-winrate-meh",
                            )}
                            aria-hidden="true"
                        >
                            {entry().moved === "up" ? "▲" : "▼"}
                        </span>
                    </Show>{" "}
                    <span class="tabular-nums">{entry().gamesText}</span>
                </span>
            )}
        </Index>
    </div>
);

import { Component, For, Index, JSX, Show, createMemo } from "solid-js";
import type { LolmixWinDecision } from "../../api/lolmix-win-tables";
import { cn } from "../../utils/style";
import { WinGamesShare, WinRuneIcon } from "./LolmixWinParts";
import type { LolmixWinDisclosure } from "./LolmixWinTable";
import type { LolmixRowSize } from "./lolmix-layout";
import {
    lolmixWinNumberClass,
    type LolmixWinRuneOption,
    type LolmixWinRuneRow,
    type LolmixWinRunes,
} from "./lolmix-win";

// The rune page of a build, drawn like the client's rune editor (primary tree
// left, secondary tree and shards right, options in the client's order) with
// the numbers beside every option: its win-rate difference with its margin, its
// games and its share. The difference is against the keystone's games, and for
// the runes of the secondary tree against the games with that tree; each of the
// two is said where it applies.
//
// A ring marks what the build takes. "=" marks an option the page cannot tell
// from the highest one of its row. Options under the games floor are dimmed.
// The keystone row has icons only: its numbers are in the keystone table.
// Every row opens the full table of its decision (`renderTable`), which mounts
// only while open.

// Icon sizes. A cell holds the icon and "172k 88%" beside it, three to a row
// in half the page's width, so the icons stay small at every size while the
// page is narrow. From WIDE (40rem of its own width, which it has in champ
// select) every cell has room, and icons and numbers grow with it.
const WIDE = {
    keystone: "@min-[40rem]/runes:h-12 @min-[40rem]/runes:w-12",
    rune: "@min-[40rem]/runes:h-8 @min-[40rem]/runes:w-8",
    shard: "@min-[40rem]/runes:h-6 @min-[40rem]/runes:w-6",
    tree: "@min-[40rem]/runes:h-7 @min-[40rem]/runes:w-7",
};

const SIZES: Record<
    LolmixRowSize,
    { keystone: string; rune: string; shard: string; tree: string }
> = {
    compact: {
        keystone: "h-7 w-7",
        rune: "h-5 w-5",
        shard: "h-4 w-4",
        tree: "h-5 w-5",
    },
    regular: {
        keystone: "h-8 w-8",
        rune: "h-5 w-5",
        shard: "h-[18px] w-[18px]",
        tree: "h-5 w-5",
    },
    large: {
        keystone: "h-9 w-9",
        rune: "h-5 w-5",
        shard: "h-5 w-5",
        tree: "h-[22px] w-[22px]",
    },
};

export const LolmixWinRunePage: Component<{
    runes: LolmixWinRunes;
    size: LolmixRowSize;
    disclosure: LolmixWinDisclosure;
    // The full table of one decision of this page's view.
    renderTable: (viewKey: string, decision: LolmixWinDecision) => JSX.Element;
}> = (props) => {
    const sizes = () => {
        const size = SIZES[props.size];
        return {
            keystone: cn(size.keystone, WIDE.keystone),
            rune: cn(size.rune, WIDE.rune),
            shard: cn(size.shard, WIDE.shard),
            tree: cn(size.tree, WIDE.tree),
        };
    };
    // A string, so an open table is kept when a new response brings a new
    // page of the same view.
    const viewKey = createMemo(() => props.runes.viewKey);
    // The decisions whose tables are open, once each, in page order.
    const openDecisions = createMemo(() => {
        const rows = [
            ...props.runes.primary.rows,
            ...(props.runes.secondary?.trees
                ? [props.runes.secondary.trees]
                : []),
            ...(props.runes.secondary?.rows ?? []),
            ...props.runes.shards,
        ];
        const open = new Set<LolmixWinDecision>();
        for (const row of rows) {
            if (row.tableId && props.disclosure.isOpen(row.tableId)) {
                open.add(row.decision);
            }
        }
        return [...open];
    });

    return (
        <section
            class="@container/runes flex min-w-0 flex-col gap-1.5"
            aria-label="Rune page"
        >
            <div class="flex flex-wrap items-baseline gap-x-2">
                <h3 class="text-[11px] font-semibold uppercase tracking-wide text-neutral-300">
                    Runes
                </h3>
                <Show when={props.runes.baselineText}>
                    <span class="text-[11px] text-neutral-500">
                        {props.runes.baselineText}
                    </span>
                </Show>
                <span class="ml-auto text-[11px] text-neutral-500">
                    ring: in the build · =: tied · faded: low sample
                </span>
                <Show when={props.runes.thinText}>
                    <span class="w-full text-[11px] text-neutral-300">
                        {props.runes.thinText}
                    </span>
                </Show>
            </div>
            <div class="grid grid-cols-2 items-start gap-x-3 @min-[40rem]/runes:gap-x-8">
                <div class="flex min-w-0 flex-col gap-0.5 @min-[40rem]/runes:gap-1.5">
                    <TreeHeading
                        name={props.runes.primary.name}
                        icon={props.runes.primary.icon}
                        color={props.runes.primary.color}
                    />
                    <div
                        class="grid justify-items-center gap-x-1 px-1 py-1 @min-[40rem]/runes:py-2"
                        style={{
                            "grid-template-columns": `repeat(${Math.max(props.runes.primary.keystones.length, 3)}, minmax(0, 1fr))`,
                        }}
                        aria-label="Keystone"
                    >
                        <Index each={props.runes.primary.keystones}>
                            {(option) => (
                                <OptionIcon
                                    option={option()}
                                    color={props.runes.primary.color}
                                    class={sizes().keystone}
                                    quiet
                                />
                            )}
                        </Index>
                    </div>
                    <Index each={props.runes.primary.rows}>
                        {(item) => (
                            <RuneRow
                                row={item()}
                                color={props.runes.primary.color}
                                iconClass={sizes().rune}
                                disclosure={props.disclosure}
                            />
                        )}
                    </Index>
                </div>
                <div class="flex min-w-0 flex-col gap-0.5 @min-[40rem]/runes:gap-1.5">
                    <Show when={props.runes.secondary}>
                        {(secondary) => (
                            <>
                                <TreeHeading
                                    name={secondary().name}
                                    icon={secondary().icon}
                                    color={secondary().color}
                                />
                                <Show when={secondary().trees}>
                                    {(trees) => (
                                        <div class="mb-0.5 flex flex-col border-b border-neutral-800 pb-0.5">
                                            <RuneRow
                                                row={trees()}
                                                color={secondary().color}
                                                iconClass={sizes().tree}
                                                disclosure={props.disclosure}
                                                // Four trees: two rows of two.
                                                columns={2}
                                            />
                                        </div>
                                    )}
                                </Show>
                                <Show when={secondary().baselineText}>
                                    <span class="px-1 text-[11px] leading-tight text-neutral-500">
                                        {secondary().baselineText}
                                    </span>
                                </Show>
                                <Index each={secondary().rows}>
                                    {(item) => (
                                        <RuneRow
                                            row={item()}
                                            color={secondary().color}
                                            iconClass={sizes().rune}
                                            disclosure={props.disclosure}
                                        />
                                    )}
                                </Index>
                            </>
                        )}
                    </Show>
                    <div
                        class="mt-1 flex flex-col gap-0.5 border-t border-neutral-800 pt-1 @min-[40rem]/runes:gap-1.5 @min-[40rem]/runes:pt-2"
                        aria-label="Shards"
                    >
                        <Index each={props.runes.shards}>
                            {(item) => (
                                <RuneRow
                                    row={item()}
                                    color="#d4d4d4"
                                    iconClass={sizes().shard}
                                    disclosure={props.disclosure}
                                />
                            )}
                        </Index>
                    </div>
                </div>
            </div>
            <For each={openDecisions()}>
                {(decision) => (
                    <TableSlot
                        viewKey={viewKey()}
                        decision={decision}
                        render={props.renderTable}
                    />
                )}
            </For>
        </section>
    );
};

// Renders the table again only when the page changes to another view.
const TableSlot: Component<{
    viewKey: string;
    decision: LolmixWinDecision;
    render: (viewKey: string, decision: LolmixWinDecision) => JSX.Element;
}> = (props) => <>{props.render(props.viewKey, props.decision)}</>;

const TreeHeading: Component<{
    name: string;
    icon: string | undefined;
    color: string;
}> = (props) => (
    <div class="flex items-center gap-1.5 px-1">
        <WinRuneIcon
            src={props.icon}
            name={props.name}
            class="h-4 w-4 @min-[40rem]/runes:h-5 @min-[40rem]/runes:w-5"
        />
        <span
            class="truncate text-xs font-medium @min-[40rem]/runes:text-sm"
            style={{ color: props.color }}
        >
            {props.name}
        </span>
    </div>
);

// One row of options, three to a line as in the client. A rune the layout does
// not know goes to a second line. The whole row is the control that opens its
// table.
const RuneRow: Component<{
    row: LolmixWinRuneRow;
    color: string;
    iconClass: string;
    disclosure: LolmixWinDisclosure;
    columns?: number;
}> = (props) => {
    const open = () =>
        !!props.row.tableId && props.disclosure.isOpen(props.row.tableId);
    return (
        <button
            type="button"
            disabled={!props.row.tableId}
            aria-expanded={open()}
            aria-label={`${props.row.label}: open the table`}
            title={props.row.title}
            class={cn(
                "grid items-center gap-x-0.5 gap-y-1 rounded-sm px-1 py-0.5 text-left transition @min-[40rem]/runes:gap-x-2 @min-[40rem]/runes:py-1",
                props.row.tableId && "hover:bg-neutral-800/60",
                open() && "bg-neutral-800/40",
            )}
            style={{
                "grid-template-columns": `repeat(${props.columns ?? 3}, minmax(0, 1fr))`,
            }}
            onClick={() =>
                props.row.tableId &&
                props.disclosure.setOpen(props.row.tableId, !open())
            }
        >
            <Index each={props.row.options}>
                {(option) => (
                    <Option
                        option={option()}
                        color={props.color}
                        iconClass={props.iconClass}
                    />
                )}
            </Index>
        </button>
    );
};

// One option with its numbers: the icon, the difference over games and share.
// A page has some thirty of these, so it is kept to few elements.
const Option: Component<{
    option: LolmixWinRuneOption;
    color: string;
    iconClass: string;
}> = (props) => (
    <span
        class={cn(
            "relative grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-1.5 leading-none @min-[40rem]/runes:gap-x-2 @min-[40rem]/runes:gap-y-1",
            props.option.lowSample && "opacity-70",
        )}
        title={props.option.title}
    >
        <OptionIcon
            option={props.option}
            color={props.color}
            class={cn("row-span-2", props.iconClass)}
        />
        <Show
            when={props.option.diff}
            fallback={<span class="text-[10px] text-neutral-600">–</span>}
        >
            {(diff) => (
                <span
                    class={cn(
                        "whitespace-nowrap text-xs font-semibold leading-none tabular-nums @min-[40rem]/runes:text-base @min-[40rem]/runes:leading-none",
                        lolmixWinNumberClass(diff()),
                    )}
                >
                    {diff().text}
                    <span class="ml-0.5 text-[10px] font-normal text-neutral-400 @min-[40rem]/runes:ml-1 @min-[40rem]/runes:text-xs">
                        {diff().marginText}
                    </span>
                </span>
            )}
        </Show>
        <WinGamesShare
            gamesText={props.option.gamesText}
            shareText={props.option.shareText}
            class="text-[10px] leading-none @min-[40rem]/runes:text-xs @min-[40rem]/runes:leading-none"
            shareClass="ml-1"
        />
        <Show when={props.option.tied}>
            <span
                class="absolute -left-1 -top-0.5 flex h-3 w-3 items-center justify-center rounded-full border border-neutral-900 bg-neutral-300 text-[9px] font-bold leading-none text-neutral-900"
                aria-hidden="true"
            >
                =
            </span>
        </Show>
    </span>
);

// The icon alone. A ring in the tree's colour marks what the build takes.
const OptionIcon: Component<{
    option: LolmixWinRuneOption;
    color: string;
    class: string;
    // Keystone row: the options that are not taken step back.
    quiet?: boolean;
}> = (props) => (
    <WinRuneIcon
        src={props.option.icon}
        name={props.quiet ? props.option.title : props.option.name}
        class={cn(
            props.class,
            props.option.picked
                ? "ring-2 ring-offset-1 ring-offset-neutral-900"
                : props.quiet
                  ? "opacity-40 grayscale"
                  : props.option.lowSample
                    ? "opacity-50"
                    : "opacity-75",
        )}
        style={
            props.option.picked ? { "--tw-ring-color": props.color } : undefined
        }
    />
);

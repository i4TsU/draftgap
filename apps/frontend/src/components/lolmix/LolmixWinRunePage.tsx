import { Component, For, Index, JSX, Show, createMemo } from "solid-js";
import type { LolmixWinDecision } from "../../api/lolmix-win-tables";
import { cn } from "../../utils/style";
import { RuneImage } from "./LolmixRunePageBoard";
import { WinDiff, WinGamesShare } from "./LolmixWinParts";
import type { LolmixWinDisclosure } from "./LolmixWinTable";
import type { LolmixRowSize } from "./lolmix-layout";
import type {
    LolmixWinRuneOption,
    LolmixWinRuneRow,
    LolmixWinRunes,
} from "./lolmix-win";

// The rune page of a build, drawn like the client's rune editor (primary tree
// left, secondary tree and shards right, options in the client's order) with
// the numbers beside every option: its win-rate difference against the
// keystone's games, its games and its share.
//
// A ring marks what the build takes. "=" marks an option the page cannot tell
// from the highest one of its row. Options under the games floor are dimmed.
// The keystone row has icons only: its numbers are in the keystone table.
// Every row opens the full table of its decision (`renderTable`), which mounts
// only while open.

// Icon sizes. A cell holds the icon and "172k 88%" beside it, three to a row
// in half the page's width, so the icons stay small at every size.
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
        rune: "h-[22px] w-[22px]",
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
    const sizes = () => SIZES[props.size];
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
        <section class="flex min-w-0 flex-col gap-1.5" aria-label="Rune page">
            <div class="flex flex-wrap items-baseline gap-x-2">
                <h3 class="text-[11px] font-semibold uppercase tracking-wide text-neutral-300">
                    Runes
                </h3>
                <Show when={props.runes.baselineText}>
                    <span class="text-[11px] text-neutral-500">
                        each option {props.runes.baselineText}
                    </span>
                </Show>
                <span class="ml-auto text-[11px] text-neutral-600">
                    ring: in the build · =: tied · faded: low sample
                </span>
            </div>
            <div class="grid grid-cols-2 items-start gap-x-3">
                <div class="flex min-w-0 flex-col gap-0.5">
                    <TreeHeading
                        name={props.runes.primary.name}
                        icon={props.runes.primary.icon}
                        color={props.runes.primary.color}
                    />
                    <div
                        class="grid justify-items-center gap-x-1 px-1 py-1"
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
                <div class="flex min-w-0 flex-col gap-0.5">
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
                        class="mt-1 flex flex-col gap-0.5 border-t border-neutral-800 pt-1"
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
        <RuneImage src={props.icon} name={props.name} class="h-4 w-4" />
        <span
            class="truncate text-xs font-medium"
            style={{ color: props.color }}
        >
            {props.name}
        </span>
    </div>
);

// One row of options. The whole row is the control that opens its table.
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
                "grid items-center gap-x-0.5 gap-y-1 rounded-sm px-1 py-0.5 text-left transition",
                props.row.tableId && "hover:bg-neutral-800/60",
                open() && "bg-neutral-800/40",
            )}
            style={{
                "grid-template-columns": `repeat(${props.columns ?? Math.max(props.row.options.length, 3)}, minmax(0, 1fr))`,
            }}
            onClick={() =>
                props.row.tableId &&
                props.disclosure.setOpen(props.row.tableId, !open())
            }
        >
            <Index each={props.row.options}>
                {(option) => (
                    <span
                        class={cn(
                            "flex min-w-0 items-center gap-1",
                            option().lowSample && "opacity-50",
                        )}
                        title={option().title}
                    >
                        <OptionIcon
                            option={option()}
                            color={props.color}
                            class={props.iconClass}
                        />
                        <span class="flex min-w-0 flex-col gap-px leading-none">
                            <Show
                                when={option().diff}
                                fallback={
                                    <span class="text-[10px] text-neutral-600">
                                        –
                                    </span>
                                }
                            >
                                {(diff) => (
                                    <WinDiff
                                        number={{
                                            ...diff(),
                                            marginText: undefined,
                                        }}
                                        class="text-xs leading-none"
                                    />
                                )}
                            </Show>
                            <WinGamesShare
                                gamesText={option().gamesText}
                                shareText={option().shareText}
                                class="text-[10px] leading-none"
                            />
                        </span>
                    </span>
                )}
            </Index>
        </button>
    );
};

const OptionIcon: Component<{
    option: LolmixWinRuneOption;
    color: string;
    class: string;
    // Keystone row: the options that are not taken step back.
    quiet?: boolean;
}> = (props) => (
    <span
        class={cn(
            "relative inline-flex shrink-0 rounded-full",
            props.class,
            props.option.picked &&
                "ring-2 ring-offset-1 ring-offset-neutral-900",
        )}
        style={
            props.option.picked ? { "--tw-ring-color": props.color } : undefined
        }
        title={props.quiet ? props.option.title : undefined}
    >
        <RuneImage
            src={props.option.icon}
            name={props.option.name}
            class={cn(
                "h-full w-full",
                !props.option.picked &&
                    (props.quiet ? "opacity-40 grayscale" : "opacity-75"),
            )}
        />
        <Show when={props.option.tied}>
            <span
                class="absolute -left-1 -top-1 flex h-3 w-3 items-center justify-center rounded-full border border-neutral-900 bg-neutral-300 text-[9px] font-bold leading-none text-neutral-900"
                aria-hidden="true"
            >
                =
            </span>
        </Show>
    </span>
);

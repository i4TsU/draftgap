import { For, Show, createMemo, createSignal, type JSX } from "solid-js";
import { cn } from "../../utils/style";
import {
    formatLolmixCompactCount,
    formatLolmixPercent,
} from "./lolmix-display";
import type {
    LolmixRuneGrid,
    LolmixRuneOption,
    LolmixRuneRow,
    LolmixRuneTreeView,
    LolmixRuneView,
    LolmixRuneViewPage,
} from "./lolmix-rune-recs";

// Rune card: at most three distinct tabs, one keystone-level stats line, and
// the page drawn like the client's rune editor (primary tree left, secondary
// tree and shards right; every option shown, the pick in full colour) so it
// can be copied by position. Every option sits in a fixed-size cell of a real
// grid (keystone row and minor rows spread over the same width, shards in
// three columns under the secondary tree), so positions line up like the
// client's. Sizes come from CSS variables: `compact` fits roughly 340x300 px;
// otherwise the hero sizes apply once the card is at least 28rem wide.

export function LolmixRuneCard(props: {
    view: LolmixRuneView;
    selectedPageId: string | undefined; // undefined or unknown id → view.defaultPageId
    onSelectPage: (id: string) => void;
    compact?: boolean; // tighter spacing, no secondary text
    hideEnemiesLabel?: boolean; // the parent already shows the enemy count
    // Whether the shown page's variant is drawn. When the parent passes
    // onShowVariantChange it owns the choice (kept per page across refetches
    // and remounts); otherwise the card keeps it locally.
    showVariant?: boolean;
    onShowVariantChange?: (pageId: string, show: boolean) => void;
}): JSX.Element {
    const page = createMemo(
        () =>
            props.view.pages.find((p) => p.id === props.selectedPageId) ??
            props.view.pages.find((p) => p.id === props.view.defaultPageId) ??
            props.view.pages[0]!,
    );
    const [localVariant, setLocalVariant] = createSignal<string>();
    const showVariant = () =>
        props.onShowVariantChange
            ? !!props.showVariant
            : localVariant() === page().id;
    const setShowVariant = (show: boolean) => {
        if (props.onShowVariantChange) {
            props.onShowVariantChange(page().id, show);
        } else {
            setLocalVariant(show ? page().id : undefined);
        }
    };
    const grid = createMemo(() => {
        const variant = page().variant;
        return showVariant() && variant ? variant.grid : page().grid;
    });

    return (
        <div
            class={cn(
                "@container flex flex-col text-sm text-neutral-200",
                props.compact ? "gap-1.5" : "gap-2",
            )}
        >
            <Show when={props.view.pages.length > 1}>
                <div
                    role="tablist"
                    aria-label="Rune pages"
                    class="flex flex-wrap gap-1"
                >
                    <For each={props.view.pages}>
                        {(tab) => (
                            <RuneTab
                                page={tab}
                                selected={tab.id === page().id}
                                compact={props.compact}
                                // The highest-win choice is keyed by page,
                                // so another tab shows its own page and the
                                // choice is still there on the way back.
                                onSelect={() => props.onSelectPage(tab.id)}
                            />
                        )}
                    </For>
                </div>
            </Show>
            <Show when={props.view.pages.length === 1 && !props.compact}>
                <div class="flex items-center gap-2">
                    <span class="font-medium text-neutral-100">
                        {page().label}
                    </span>
                    <Show when={page().tag}>
                        <ReasonTag text={page().tag!} />
                    </Show>
                </div>
            </Show>

            <StatsLine page={page()} compact={props.compact} />

            <RuneGrid grid={grid()} compact={props.compact} />

            <Show when={page().variant}>
                {(variant) => (
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <button
                            type="button"
                            class={cn(
                                "rounded border px-1.5 py-0.5 transition-colors",
                                showVariant()
                                    ? "border-sky-400/60 bg-sky-400/15 text-sky-200"
                                    : "border-neutral-600 text-neutral-300 hover:border-neutral-400",
                            )}
                            aria-pressed={showVariant()}
                            onClick={() => setShowVariant(!showVariant())}
                        >
                            {showVariant()
                                ? "Back to this page"
                                : `Show ${variant().label}`}
                        </button>
                        <span
                            class="text-neutral-400"
                            title={`Differs in: ${variant().differsIn.join(", ")}`}
                        >
                            Differs in {variant().differsIn.join(", ")}
                        </span>
                    </div>
                )}
            </Show>
            <Show
                when={
                    page().matchesLolalyticsWin &&
                    page().reason !== "lolalytics_highest_win"
                }
            >
                <div>
                    <ReasonTag text="= Lolalytics highest win" />
                </div>
            </Show>

            <Show
                when={
                    !props.compact &&
                    (props.view.note ||
                        (props.view.enemiesLabel && !props.hideEnemiesLabel))
                }
            >
                <div class="flex flex-wrap justify-between gap-x-3 text-xs text-neutral-500">
                    <span>{props.view.note}</span>
                    <Show
                        when={
                            props.view.enemiesLabel && !props.hideEnemiesLabel
                        }
                    >
                        <span title="Matchup data is available for these enemies">
                            {props.view.enemiesLabel}
                        </span>
                    </Show>
                </div>
            </Show>
        </div>
    );
}

function RuneTab(props: {
    page: LolmixRuneViewPage;
    selected: boolean;
    compact?: boolean;
    onSelect: () => void;
}) {
    return (
        <button
            type="button"
            role="tab"
            aria-selected={props.selected}
            title={props.page.tag}
            class={cn(
                "flex min-w-0 flex-col items-start rounded border text-left transition-colors",
                props.compact ? "px-1.5 py-0.5" : "px-2 py-1",
                props.selected
                    ? "border-neutral-300 bg-neutral-700/70 text-neutral-50"
                    : "border-neutral-700 text-neutral-300 hover:border-neutral-500",
            )}
            onClick={() => props.onSelect()}
        >
            <span class="truncate text-xs font-medium @sm:text-sm">
                {props.page.label}
            </span>
            <Show when={props.page.tag && !props.compact}>
                <span
                    class={cn(
                        "text-[11px] leading-tight",
                        props.page.reason === "draft_favoured"
                            ? "text-emerald-300"
                            : "text-neutral-400",
                    )}
                >
                    {props.page.tag}
                </span>
            </Show>
        </button>
    );
}

function ReasonTag(props: { text: string }) {
    return (
        <span class="rounded bg-neutral-700/60 px-1.5 py-0.5 text-[11px] text-neutral-300">
            {props.text}
        </span>
    );
}

function StatsLine(props: { page: LolmixRuneViewPage; compact?: boolean }) {
    const keystone = () => props.page.keystone;
    const parts = () =>
        [
            keystone().winRate !== undefined
                ? `${formatLolmixPercent(keystone().winRate!)} WR`
                : undefined,
            keystone().pickRate !== undefined
                ? `${formatLolmixPercent(keystone().pickRate!)} PR`
                : undefined,
            keystone().games !== undefined
                ? `${formatLolmixCompactCount(keystone().games)} games`
                : undefined,
        ].filter((part): part is string => !!part);
    const advantage = () => props.page.advantage;
    const treeShare = () => props.page.treeShare;
    return (
        <div
            class="flex flex-wrap items-baseline gap-x-2 text-xs text-neutral-300"
            title="Lolalytics publishes these numbers per keystone, not per full page"
        >
            <span>
                <span class="text-neutral-100">{keystone().name}</span>
                <span class="text-neutral-500"> keystone</span>
                <Show when={parts().length > 0}>
                    <span>: {parts().join(" · ")}</span>
                </Show>
            </span>
            <Show when={advantage()}>
                {(adv) => (
                    <span
                        class={cn(
                            "tabular-nums",
                            !adv().significant
                                ? "text-neutral-500"
                                : adv().pp >= 0
                                  ? "text-emerald-300"
                                  : "text-rose-300",
                        )}
                        title={advantageTitle(adv())}
                    >
                        {formatPp(adv().pp)} vs {adv().versus}
                        <Show when={!adv().significant && !props.compact}>
                            {" (not significant)"}
                        </Show>
                    </span>
                )}
            </Show>
            <Show when={treeShare()}>
                {(tree) => (
                    <span
                        class="tabular-nums text-neutral-400"
                        title="Share of all games, over every keystone, that take this tree as secondary. Lolalytics has no numbers for this keystone with this tree."
                    >
                        {tree().tree} secondary in{" "}
                        {formatLolmixPercent(tree().share)} of all games
                    </span>
                )}
            </Show>
        </div>
    );
}

function advantageTitle(adv: NonNullable<LolmixRuneViewPage["advantage"]>) {
    const parts = [
        adv.levelPp !== undefined
            ? `overall keystone gap (half weight) ${formatPp(adv.levelPp)}`
            : undefined,
        adv.draftPp !== undefined
            ? `this draft ${formatPp(adv.draftPp)}`
            : undefined,
        adv.z !== undefined ? `z ${adv.z.toFixed(1)}` : undefined,
    ].filter(Boolean);
    return `Expected keystone win-rate difference: ${parts.join(", ")}`;
}

function formatPp(pp: number) {
    return `${pp >= 0 ? "+" : ""}${pp.toFixed(1)}pp`;
}

// --- grid --------------------------------------------------------------------

// Cell sizes. Compact keeps the small card (~340x300). Full size: medium in a
// narrow column, hero (keystone 54, minor 40, shard 26 px) from 28rem up.
const GRID_SIZE_VARS = {
    compact:
        "[--rune-ks:28px] [--rune-minor:24px] [--rune-shard:16px] [--rune-gap:4px] [--rune-tree:16px]",
    full: "[--rune-ks:44px] [--rune-minor:34px] [--rune-shard:24px] [--rune-gap:8px] [--rune-tree:18px] @md:[--rune-ks:54px] @md:[--rune-minor:40px] @md:[--rune-shard:26px] @md:[--rune-gap:10px] @md:[--rune-tree:20px]",
} as const;

type CellSize = "ks" | "minor" | "shard";

const CELL_SIZE: Record<CellSize, string> = {
    ks: "var(--rune-ks)",
    minor: "var(--rune-minor)",
    shard: "var(--rune-shard)",
};

// Primary column: four keystones wide. Secondary column: three minor runes
// with wider gaps; the shards share its three columns.
const PRIMARY_WIDTH = "calc(4 * var(--rune-ks) + 3 * var(--rune-gap))";
const SECONDARY_WIDTH = "calc(3 * var(--rune-minor) + 4 * var(--rune-gap))";

function RuneGrid(props: { grid: LolmixRuneGrid; compact?: boolean }) {
    return (
        <div
            class={cn(
                "flex items-start",
                props.compact ? "gap-x-4" : "gap-x-6 @md:gap-x-8",
                props.compact ? GRID_SIZE_VARS.compact : GRID_SIZE_VARS.full,
            )}
        >
            <TreeColumn
                tree={props.grid.primary}
                compact={props.compact}
                width={PRIMARY_WIDTH}
                primary
            />
            <div
                class={cn("flex flex-col", props.compact ? "gap-2" : "gap-3")}
                style={{ width: SECONDARY_WIDTH }}
            >
                <TreeColumn
                    tree={props.grid.secondary}
                    compact={props.compact}
                    width={SECONDARY_WIDTH}
                />
                <div
                    class={cn(
                        "flex flex-col",
                        props.compact ? "gap-1" : "gap-1.5",
                    )}
                    aria-label="Shards"
                >
                    <For each={props.grid.shards}>
                        {(row) => (
                            <OptionRow row={row} color="#d4d4d4" size="shard" />
                        )}
                    </For>
                </div>
            </div>
        </div>
    );
}

function TreeColumn(props: {
    tree: LolmixRuneTreeView;
    compact?: boolean;
    primary?: boolean;
    width: string;
}) {
    return (
        <div
            class={cn("flex flex-col", props.compact ? "gap-1.5" : "gap-2.5")}
            style={{ width: props.width }}
        >
            <div class="flex items-center gap-1.5">
                <RuneIcon
                    src={props.tree.icon}
                    name={props.tree.name}
                    class="shrink-0"
                    style={{
                        width: "var(--rune-tree)",
                        height: "var(--rune-tree)",
                    }}
                />
                <span
                    class={cn(
                        "truncate font-medium",
                        props.compact ? "text-xs" : "text-sm",
                    )}
                    style={{ color: props.tree.color }}
                >
                    {props.tree.name}
                </span>
            </div>
            <For each={props.tree.rows}>
                {(row, index) => (
                    <OptionRow
                        row={row}
                        color={props.tree.color}
                        size={props.primary && index() === 0 ? "ks" : "minor"}
                    />
                )}
            </For>
        </div>
    );
}

// One row: equal-width columns spread over the column width, one fixed-size
// cell per option, so the same position means the same column in every row.
function OptionRow(props: {
    row: LolmixRuneRow;
    color: string;
    size: CellSize;
}) {
    return (
        <div
            class="grid items-center justify-items-center"
            style={{
                "grid-template-columns": `repeat(${Math.max(
                    props.row.options.length,
                    3,
                )}, minmax(0, 1fr))`,
                "column-gap": "var(--rune-gap)",
            }}
            aria-label={props.row.label}
        >
            <For each={props.row.options}>
                {(option) => (
                    <OptionIcon
                        option={option}
                        color={props.color}
                        size={props.size}
                    />
                )}
            </For>
        </div>
    );
}

const MARKER_GLYPH: Record<string, string> = {
    suggestion: "!",
    swapped: "⇄",
    alternate: "+",
};

function OptionIcon(props: {
    option: LolmixRuneOption;
    color: string;
    size: CellSize;
}) {
    const title = () =>
        [
            props.option.name,
            props.option.picked ? "(selected)" : undefined,
            props.option.changed ? "differs from the page" : undefined,
            props.option.marker?.title,
        ]
            .filter(Boolean)
            .join(" · ");
    return (
        <span
            class={cn(
                "relative inline-flex shrink-0 items-center justify-center rounded-full",
                // The ring sits above neighbouring cells.
                props.option.picked &&
                    "z-10 ring-2 ring-offset-1 ring-offset-neutral-900",
                props.option.changed &&
                    "z-10 outline outline-2 outline-offset-2 outline-sky-400",
            )}
            style={{
                width: CELL_SIZE[props.size],
                height: CELL_SIZE[props.size],
                ...(props.option.picked
                    ? { "--tw-ring-color": props.color }
                    : {}),
            }}
            title={title()}
            aria-label={title()}
        >
            <RuneIcon
                src={props.option.icon}
                name={props.option.name}
                class={cn(
                    "h-full w-full",
                    !props.option.picked && "opacity-50 grayscale",
                )}
            />
            <Show when={props.option.marker}>
                {(marker) => (
                    <span
                        class={cn(
                            "absolute -right-1 -top-1 z-20 flex h-3.5 min-w-3.5 items-center justify-center rounded-full border border-neutral-900 px-0.5 text-[9px] font-bold leading-none text-neutral-900",
                            marker().kind === "alternate"
                                ? "bg-neutral-200"
                                : "bg-amber-400",
                        )}
                        title={marker().title}
                        aria-hidden="true"
                    >
                        {MARKER_GLYPH[marker().kind] ?? "•"}
                    </span>
                )}
            </Show>
        </span>
    );
}

function RuneIcon(props: {
    src: string | undefined;
    name: string;
    class?: string;
    style?: JSX.CSSProperties;
}) {
    const [failed, setFailed] = createSignal<string>();
    return (
        <span
            class={cn(
                "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full",
                props.class,
            )}
            style={props.style}
        >
            <Show
                when={props.src && failed() !== props.src}
                fallback={
                    <span class="text-[10px] text-neutral-500">
                        {props.name.slice(0, 2)}
                    </span>
                }
            >
                <img
                    src={props.src}
                    alt=""
                    class="h-full w-full object-contain"
                    loading="lazy"
                    onError={() => setFailed(props.src)}
                />
            </Show>
        </span>
    );
}

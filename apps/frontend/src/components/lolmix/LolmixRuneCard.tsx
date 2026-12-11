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
// can be copied by position. Lays out inside a container; `compact` fits the
// grid in roughly 340x300 px.

export function LolmixRuneCard(props: {
    view: LolmixRuneView;
    selectedPageId: string | undefined; // undefined or unknown id → view.defaultPageId
    onSelectPage: (id: string) => void;
    compact?: boolean; // tighter spacing, no secondary text
}): JSX.Element {
    const page = createMemo(
        () =>
            props.view.pages.find((p) => p.id === props.selectedPageId) ??
            props.view.pages.find((p) => p.id === props.view.defaultPageId) ??
            props.view.pages[0]!,
    );
    const [showVariant, setShowVariant] = createSignal(false);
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
                                onSelect={() => {
                                    setShowVariant(false);
                                    props.onSelectPage(tab.id);
                                }}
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
                            onClick={() => setShowVariant((value) => !value)}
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
                    (props.view.note || props.view.enemiesLabel)
                }
            >
                <div class="flex flex-wrap justify-between gap-x-3 text-xs text-neutral-500">
                    <span>{props.view.note}</span>
                    <Show when={props.view.enemiesLabel}>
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

function RuneGrid(props: { grid: LolmixRuneGrid; compact?: boolean }) {
    return (
        <div
            class={cn(
                "grid grid-cols-[auto_auto] justify-start",
                props.compact ? "gap-x-4" : "gap-x-6 @md:gap-x-8",
            )}
        >
            <TreeColumn
                tree={props.grid.primary}
                compact={props.compact}
                primary
            />
            <div
                class={cn("flex flex-col", props.compact ? "gap-1.5" : "gap-2")}
            >
                <TreeColumn
                    tree={props.grid.secondary}
                    compact={props.compact}
                />
                <div
                    class={cn(
                        "flex flex-col",
                        props.compact ? "gap-0.5" : "gap-1",
                    )}
                >
                    <For each={props.grid.shards}>
                        {(row) => (
                            <OptionRow
                                row={row}
                                color="#a3a3a3"
                                size={props.compact ? "xs" : "sm"}
                            />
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
}) {
    return (
        <div class={cn("flex flex-col", props.compact ? "gap-1" : "gap-1.5")}>
            <div class="flex items-center gap-1.5">
                <RuneIcon
                    src={props.tree.icon}
                    name={props.tree.name}
                    class="h-4 w-4"
                />
                <span
                    class="text-xs font-medium"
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
                        size={
                            props.primary && index() === 0
                                ? props.compact
                                    ? "lg-compact"
                                    : "lg"
                                : props.compact
                                  ? "md-compact"
                                  : "md"
                        }
                    />
                )}
            </For>
        </div>
    );
}

const SIZE_CLASSES = {
    lg: "h-9 w-9",
    "lg-compact": "h-7 w-7",
    md: "h-7 w-7",
    "md-compact": "h-6 w-6",
    sm: "h-5 w-5",
    xs: "h-4 w-4",
} as const;

function OptionRow(props: {
    row: LolmixRuneRow;
    color: string;
    size: keyof typeof SIZE_CLASSES;
}) {
    return (
        <div class="flex items-center gap-1" aria-label={props.row.label}>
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

function OptionIcon(props: {
    option: LolmixRuneOption;
    color: string;
    size: keyof typeof SIZE_CLASSES;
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
                "relative inline-flex items-center justify-center rounded-full",
                SIZE_CLASSES[props.size],
                props.option.picked && "ring-2",
                props.option.changed &&
                    "outline outline-2 outline-offset-1 outline-sky-400",
            )}
            style={
                props.option.picked
                    ? { "--tw-ring-color": props.color }
                    : undefined
            }
            title={title()}
            aria-label={title()}
        >
            <RuneIcon
                src={props.option.icon}
                name={props.option.name}
                class={cn(
                    "h-full w-full",
                    !props.option.picked && "opacity-35 grayscale",
                )}
            />
            <Show when={props.option.marker}>
                {(marker) => (
                    <span
                        class={cn(
                            "absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-neutral-900",
                            marker().kind === "alternate"
                                ? "bg-neutral-300"
                                : "bg-amber-400",
                        )}
                    />
                )}
            </Show>
        </span>
    );
}

function RuneIcon(props: {
    src: string | undefined;
    name: string;
    class?: string;
}) {
    const [failed, setFailed] = createSignal<string>();
    return (
        <span
            class={cn(
                "inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full",
                props.class,
            )}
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

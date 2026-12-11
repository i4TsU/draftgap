import { Component, For, JSX, Show } from "solid-js";
import { cn } from "../../utils/style";
import { ChampionIcon } from "../icons/ChampionIcon";
import type {
    LolmixBuildAdaptation,
    LolmixBuildCore,
    LolmixBuildItem,
    LolmixBuildItemOption,
    LolmixBuildSkillSlot,
    LolmixBuildSpellOption,
    LolmixBuildStats,
    LolmixBuildView,
} from "./lolmix-build";
import { ItemIcon, SkillBadge, SummonerSpellIcon } from "./LolmixIcons";

// Build card rows. Popularity picks the build: icons come first, pick shares
// and minutes are small text, win rate only shows as an up/down marker when
// the gap is real, and sample sizes live in tooltips. Lay out inside a
// container (480-1000 px wide); rows switch on container width, not viewport.

type RowProps = { view: LolmixBuildView; compact?: boolean };

export const LolmixBuildCard: Component<RowProps> = (props) => (
    <div class="@container flex flex-col gap-2 text-sm text-neutral-200">
        <div class="flex flex-wrap items-baseline justify-between gap-x-3 text-[11px] text-neutral-500">
            <span>
                {props.view.source === "plan"
                    ? "Most common build"
                    : "Most common build (from section lists)"}
            </span>
            <span title="Matchup data is available for these enemies">
                {props.view.enemiesLabel}
            </span>
        </div>
        <BuildSummonersRow view={props.view} compact={props.compact} />
        <BuildSkillsRow view={props.view} compact={props.compact} />
        <BuildStarterRow view={props.view} compact={props.compact} />
        <BuildCoreRow view={props.view} compact={props.compact} />
        <BuildAlternativesRow view={props.view} compact={props.compact} />
        <BuildLaterRow view={props.view} compact={props.compact} />
        <BuildAdaptationsRow view={props.view} compact={props.compact} />
    </div>
);

export const BuildSummonersRow: Component<RowProps> = (props) => (
    <Show when={props.view.summoners}>
        {(summoners) => (
            <BuildRow label="Summoners" compact={props.compact}>
                <SpellOption
                    option={summoners().pick}
                    view={props.view}
                    compact={props.compact}
                    primary
                />
                <Alternatives>
                    <For each={summoners().alternatives}>
                        {(option) => (
                            <SpellOption
                                option={option}
                                view={props.view}
                                compact
                            />
                        )}
                    </For>
                </Alternatives>
            </BuildRow>
        )}
    </Show>
);

export const BuildSkillsRow: Component<RowProps> = (props) => {
    const skills = () => props.view.skills;
    return (
        <Show when={skills().sequence || skills().maxOrderSequence}>
            <BuildRow label="Skills" compact={props.compact}>
                <Show when={skills().sequence}>
                    {(sequence) => (
                        <div
                            class="flex items-center gap-1"
                            title={statsTitle(
                                props.view,
                                skills().start?.pick,
                                "Levels 1-6",
                            )}
                        >
                            <For each={sequence()}>
                                {(slot, index) => (
                                    <SkillBadge
                                        slot={slot}
                                        level={index() + 1}
                                        size={props.compact ? "sm" : "md"}
                                    />
                                )}
                            </For>
                            <Share stats={skills().start?.pick} />
                        </div>
                    )}
                </Show>
                <Show when={skills().maxOrderSequence}>
                    {(order) => (
                        <div
                            class="flex items-center gap-1"
                            title={statsTitle(
                                props.view,
                                skills().maxOrder?.pick,
                                "Max order",
                            )}
                        >
                            <span class="text-[11px] text-neutral-500">
                                Max
                            </span>
                            <MaxOrder order={order()} />
                            <Share stats={skills().maxOrder?.pick} />
                        </div>
                    )}
                </Show>
            </BuildRow>
        </Show>
    );
};

export const BuildStarterRow: Component<RowProps> = (props) => (
    <Show when={props.view.starter}>
        {(starter) => (
            <BuildRow label="Starter" compact={props.compact}>
                <ItemOption
                    option={starter().pick}
                    view={props.view}
                    compact={props.compact}
                    primary
                />
                <Alternatives>
                    <For each={starter().alternatives}>
                        {(option) => (
                            <ItemOption
                                option={option}
                                view={props.view}
                                compact
                            />
                        )}
                    </For>
                </Alternatives>
            </BuildRow>
        )}
    </Show>
);

// Boots plus the core path (first three completed items in buy order).
export const BuildCoreRow: Component<RowProps> = (props) => {
    const core = () => props.view.core;
    const boots = () => props.view.boots;
    const bootsInPath = () =>
        core()?.path.some((item) => item.isBoots) ?? false;

    return (
        <Show when={core() || boots()}>
            <BuildRow label="Core" compact={props.compact}>
                <Show when={core()}>
                    {(current) => (
                        <CorePath
                            core={current()}
                            view={props.view}
                            compact={props.compact}
                        />
                    )}
                </Show>
                <Show
                    when={
                        boots() &&
                        (!bootsInPath() || boots()!.alternatives.length)
                    }
                >
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span class="text-[11px] text-neutral-500">Boots</span>
                        <Show when={!bootsInPath()}>
                            <ItemOption
                                option={boots()!.pick}
                                view={props.view}
                                compact={props.compact}
                            />
                        </Show>
                        <Show when={bootsInPath()}>
                            <Share stats={boots()!.pick} />
                        </Show>
                        <Alternatives>
                            <For each={boots()!.alternatives}>
                                {(option) => (
                                    <ItemOption
                                        option={option}
                                        view={props.view}
                                        compact
                                    />
                                )}
                            </For>
                        </Alternatives>
                    </div>
                </Show>
            </BuildRow>
        </Show>
    );
};

export const BuildAlternativesRow: Component<RowProps> = (props) => (
    <Show when={props.view.coreAlternatives.length > 0}>
        <BuildRow label="Other cores" compact={props.compact}>
            <For each={props.view.coreAlternatives}>
                {(core) => (
                    <div
                        class="flex items-center gap-1"
                        title={statsTitle(props.view, core, coreLabel(core))}
                    >
                        <For each={core.items}>
                            {(item) => <BuildItemIcon item={item} size="sm" />}
                        </For>
                        <Share stats={core} />
                        <WrFlag stats={core} />
                    </div>
                )}
            </For>
        </BuildRow>
    </Show>
);

export const BuildLaterRow: Component<RowProps> = (props) => (
    <Show when={props.view.later.length > 0}>
        <BuildRow label="Later" compact={props.compact}>
            <div class="grid w-full grid-cols-1 gap-1 @lg:grid-cols-3">
                <For each={props.view.later}>
                    {(slot) => (
                        <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span class="w-9 shrink-0 text-[11px] text-neutral-500">
                                {ordinal(slot.slot)}
                                <Show when={slot.minute}>
                                    <span class="block text-[10px] text-neutral-600">
                                        ~{Math.round(slot.minute!)}m
                                    </span>
                                </Show>
                            </span>
                            <For each={slot.options}>
                                {(option, index) => (
                                    <ItemOption
                                        option={option}
                                        view={props.view}
                                        compact={props.compact || index() > 0}
                                        hideMinute
                                    />
                                )}
                            </For>
                        </div>
                    )}
                </For>
            </div>
        </BuildRow>
    </Show>
);

export const BuildAdaptationsRow: Component<RowProps> = (props) => (
    <Show when={props.view.adaptations.length > 0}>
        <BuildRow label="Vs this draft" compact={props.compact}>
            <ul class="flex w-full flex-col gap-1">
                <For each={props.view.adaptations}>
                    {(adaptation) => (
                        <AdaptationNote
                            adaptation={adaptation}
                            compact={props.compact}
                        />
                    )}
                </For>
            </ul>
        </BuildRow>
    </Show>
);

// --- pieces ----------------------------------------------------------------

const BuildRow: Component<{
    label: string;
    compact?: boolean;
    children: JSX.Element;
}> = (props) => (
    <section class="grid grid-cols-1 gap-1 border-t border-neutral-800 pt-2 @md:grid-cols-[6rem_minmax(0,1fr)] @md:gap-3">
        <h4 class="text-[11px] font-semibold uppercase tracking-wide text-neutral-500 @md:pt-1">
            {props.label}
        </h4>
        <div
            class={cn(
                "flex min-w-0 flex-wrap items-center",
                props.compact ? "gap-x-2 gap-y-1" : "gap-x-3 gap-y-1.5",
            )}
        >
            {props.children}
        </div>
    </section>
);

const Alternatives: Component<{ children: JSX.Element }> = (props) => (
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-neutral-400 empty:hidden">
        {props.children}
    </div>
);

const SpellOption: Component<{
    option: LolmixBuildSpellOption;
    view: LolmixBuildView;
    compact?: boolean;
    primary?: boolean;
}> = (props) => (
    <div
        class="flex items-center gap-1"
        title={statsTitle(
            props.view,
            props.option,
            props.option.spells.map((spell) => spell.name).join(" + "),
        )}
    >
        <Show when={!props.primary}>
            <span class="text-[11px] text-neutral-600">or</span>
        </Show>
        <For each={props.option.spells}>
            {(spell) => (
                <SummonerSpellIcon
                    spellId={spell.id}
                    name={spell.name}
                    src={spell.iconUrl}
                    size={props.compact ? "sm" : "md"}
                    title={spell.name}
                />
            )}
        </For>
        <Share stats={props.option} />
        <WrFlag stats={props.option} />
    </div>
);

const ItemOption: Component<{
    option: LolmixBuildItemOption;
    view: LolmixBuildView;
    compact?: boolean;
    primary?: boolean;
    hideMinute?: boolean;
}> = (props) => (
    <div
        class="flex items-center gap-1"
        title={statsTitle(
            props.view,
            props.option,
            props.option.items.map((item) => item.name).join(" + "),
        )}
    >
        <For each={compactItems(props.option.items)}>
            {(group) => (
                <span class="relative">
                    <BuildItemIcon
                        item={group.item}
                        size={props.compact ? "sm" : "md"}
                    />
                    <Show when={group.count > 1}>
                        <span class="absolute -bottom-1 -right-1 rounded-sm bg-neutral-900 px-0.5 text-[9px] leading-none text-neutral-300">
                            x{group.count}
                        </span>
                    </Show>
                </span>
            )}
        </For>
        <Share stats={props.option} />
        <Show when={!props.hideMinute && props.option.minute}>
            <span class="text-[10px] text-neutral-600">
                ~{Math.round(props.option.minute!)}m
            </span>
        </Show>
        <WrFlag stats={props.option} />
    </div>
);

const CorePath: Component<{
    core: LolmixBuildCore;
    view: LolmixBuildView;
    compact?: boolean;
}> = (props) => {
    const path = () =>
        props.core.path.length > 0
            ? props.core.path
            : props.core.items.map((item, index) => ({
                  ...item,
                  minute: props.core.minutes[index],
                  isBoots: false,
              }));

    return (
        <div
            class="flex flex-wrap items-center gap-x-1.5 gap-y-1"
            title={statsTitle(props.view, props.core, coreLabel(props.core))}
        >
            <For each={path()}>
                {(item, index) => (
                    <>
                        <Show when={index() > 0}>
                            <span class="text-neutral-600">›</span>
                        </Show>
                        <span class="flex flex-col items-center">
                            <BuildItemIcon
                                item={item}
                                size={props.compact ? "sm" : "md"}
                            />
                            <span class="h-3 text-[10px] leading-3 text-neutral-500">
                                {item.minute
                                    ? `${Math.round(item.minute)}m`
                                    : ""}
                            </span>
                        </span>
                    </>
                )}
            </For>
            <span class="flex flex-col pl-1 leading-tight">
                <Share stats={props.core} />
                <span class="text-[10px] text-neutral-600">
                    {props.view.shareBasis === "slot"
                        ? "of 3-item games"
                        : "of games"}
                </span>
            </span>
            <WrFlag stats={props.core} />
        </div>
    );
};

const AdaptationNote: Component<{
    adaptation: LolmixBuildAdaptation;
    compact?: boolean;
}> = (props) => {
    const adaptation = () => props.adaptation;
    return (
        <li
            class="flex flex-wrap items-center gap-x-2 gap-y-1"
            title={adaptationTitle(adaptation())}
        >
            <Show
                when={adaptation().enemy.championKey}
                fallback={
                    <span class="w-6 shrink-0 text-[10px] text-neutral-500">
                        {adaptation().enemy.slotLabel}
                    </span>
                }
            >
                {(key) => <ChampionIcon championKey={key()} size={20} />}
            </Show>
            <span class="flex items-center gap-1">
                <For each={adaptation().items}>
                    {(item) => <BuildItemIcon item={item} size="sm" />}
                </For>
                <For each={adaptation().spells}>
                    {(spell) => (
                        <SummonerSpellIcon
                            spellId={spell.id}
                            name={spell.name}
                            src={spell.iconUrl}
                            size="sm"
                        />
                    )}
                </For>
                <For each={adaptation().sequence}>
                    {(slot) => <SkillBadge slot={slot} size="xs" />}
                </For>
            </span>
            <span class="text-xs text-neutral-300">
                <Show when={!props.compact}>
                    <span class="text-neutral-400">{adaptation().label} </span>
                </Show>
                {adaptation().text}{" "}
                <span class="text-neutral-500">
                    {shortPercent(adaptation().shareFrom)}→
                    {shortPercent(adaptation().shareTo)}
                </span>
            </span>
            <Show when={adaptation().wrSignal}>
                {(signal) => (
                    <span
                        class={cn(
                            "text-[11px]",
                            signal() === "better"
                                ? "text-winrate-good"
                                : "text-winrate-meh",
                        )}
                    >
                        {signal() === "better" ? "wins more" : "wins less"}
                    </span>
                )}
            </Show>
            <Show when={adaptation().applied}>
                <span class="text-[10px] uppercase text-neutral-500">
                    applied
                </span>
            </Show>
        </li>
    );
};

const BuildItemIcon: Component<{
    item: LolmixBuildItem;
    size: "xs" | "sm" | "md";
}> = (props) => (
    <ItemIcon
        itemId={props.item.id}
        name={props.item.name}
        src={props.item.iconUrl}
        size={props.size}
    />
);

const MaxOrder: Component<{ order: LolmixBuildSkillSlot[] }> = (props) => (
    <span class="flex items-center gap-0.5">
        <For each={props.order}>
            {(slot, index) => (
                <>
                    <Show when={index() > 0}>
                        <span class="text-[10px] text-neutral-600">›</span>
                    </Show>
                    <SkillBadge slot={slot} size="sm" />
                </>
            )}
        </For>
    </span>
);

const Share: Component<{ stats: LolmixBuildStats | undefined }> = (props) => (
    <Show when={props.stats?.share !== undefined}>
        <span class="text-[11px] tabular-nums text-neutral-400">
            {shortPercent(props.stats!.share!)}
        </span>
    </Show>
);

const WrFlag: Component<{ stats: LolmixBuildStats | undefined }> = (props) => (
    <Show when={props.stats?.wrFlag}>
        {(flag) => (
            <span
                class={cn(
                    "text-[10px]",
                    flag() === "higher"
                        ? "text-winrate-good"
                        : "text-winrate-meh",
                )}
                title={wrFlagTitle(props.stats!)}
            >
                {flag() === "higher" ? "▲" : "▼"}
            </span>
        )}
    </Show>
);

// --- formatting ------------------------------------------------------------

function shortPercent(value: number) {
    if (value > 0 && value < 0.01) return "<1%";
    return `${Math.round(value * 100)}%`;
}

function ordinal(slot: number) {
    if (slot === 1) return "1st";
    if (slot === 2) return "2nd";
    if (slot === 3) return "3rd";
    return `${slot}th`;
}

function coreLabel(core: LolmixBuildCore) {
    return core.items.map((item) => item.name).join(" + ");
}

function statsTitle(
    view: LolmixBuildView,
    stats: LolmixBuildStats | undefined,
    label: string,
) {
    const parts = [label];
    if (stats?.share !== undefined) {
        parts.push(
            `${(stats.share * 100).toFixed(1)}% ${
                view.shareBasis === "slot" ? "pick share" : "of games"
            }`,
        );
    }
    if (stats?.n !== undefined) {
        parts.push(`${Math.round(stats.n).toLocaleString()} games`);
    }
    if (stats?.wr !== undefined) {
        parts.push(`WR ${(stats.wr * 100).toFixed(1)}%`);
    }
    return parts.join(" · ");
}

function wrFlagTitle(stats: LolmixBuildStats) {
    const delta =
        stats.wrDelta !== undefined
            ? ` (${stats.wrDelta > 0 ? "+" : ""}${(stats.wrDelta * 100).toFixed(1)} pts)`
            : "";
    return stats.wrFlag === "higher"
        ? `Wins more than the other options${delta}`
        : `Wins less than the other options${delta}`;
}

function adaptationTitle(adaptation: LolmixBuildAdaptation) {
    const parts = [
        `${adaptation.sectionLabel}: ${adaptation.label}`,
        `${(adaptation.shareFrom * 100).toFixed(1)}% overall → ${(
            adaptation.shareTo * 100
        ).toFixed(1)}% vs ${adaptation.enemy.name}`,
    ];
    if (adaptation.slotGames !== undefined) {
        parts.push(
            `${Math.round(adaptation.slotGames).toLocaleString()} games vs ${adaptation.enemy.name}`,
        );
    }
    return parts.join(" · ");
}

function compactItems(items: LolmixBuildItem[]) {
    const groups: { item: LolmixBuildItem; count: number }[] = [];
    for (const item of items) {
        const last = groups[groups.length - 1];
        if (last && last.item.id === item.id) last.count += 1;
        else groups.push({ item, count: 1 });
    }
    return groups;
}

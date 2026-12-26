import { Component, For, JSX, Show } from "solid-js";
import { cn } from "../../utils/style";
import { ChampionIcon } from "../icons/ChampionIcon";
import type {
    LolmixBuildAdaptation,
    LolmixBuildBoots,
    LolmixBuildCore,
    LolmixBuildEnemy,
    LolmixBuildItem,
    LolmixBuildItemOption,
    LolmixBuildSecondItem,
    LolmixBuildSkillChoice,
    LolmixBuildSkillSlot,
    LolmixBuildSpellOption,
    LolmixBuildSpread,
    LolmixBuildStats,
    LolmixBuildView,
} from "./lolmix-build";
import {
    lolmixAdaptationTitle,
    lolmixJoinNames,
    lolmixShareShift,
    lolmixShortPercent,
    type LolmixBuildLobbyChange,
    type LolmixBuildLobbyItem,
    type LolmixBuildOptionVisual,
} from "./lolmix-build-lobby";
import { LOLMIX_CONTRAST_TEXT, lolmixShapeTag } from "./lolmix-evidence";
import {
    IconSize,
    ItemIcon,
    SkillBadge,
    SummonerSpellIcon,
} from "./LolmixIcons";
import { LolmixShapeTag } from "./LolmixShapeTag";

// Build card rows. Popularity picks the build: icons come first, pick shares
// and minutes are small text, win rate only shows as an up/down marker when
// the gap is real, and sample sizes live in tooltips. Lay out inside a
// container (480-1000 px wide); rows switch on container width, not viewport.
//
// What the plan adds to its picks stays quieter than the picks and renders
// nothing when there is nothing to say: a "split"/"open" tag beside the name
// of the decision, the words of a mark on the rare option worth a second look,
// and muted lines under the row they belong to. The view model decides what is
// worth saying and says each thing once; the in-game layout gets a shortened
// view (lolmixInGameBuildView).

// "large" is for the in-game layout, read at a glance from a second monitor.
export type LolmixBuildSize = "compact" | "regular" | "large";

type RowProps = {
    view: LolmixBuildView;
    size?: LolmixBuildSize;
    // Alias for size="compact", kept for existing callers.
    compact?: boolean;
};

function rowSize(
    size: LolmixBuildSize | undefined,
    compact: boolean | undefined,
): LolmixBuildSize {
    return size ?? (compact ? "compact" : "regular");
}

// Icon sizes per build size: primary picks, then alternatives and secondary
// details (max order, other cores, adaptation icons).
const PRIMARY_ICON: Record<LolmixBuildSize, IconSize> = {
    compact: "sm",
    regular: "md",
    large: "lg",
};
const SECONDARY_ICON: Record<LolmixBuildSize, IconSize> = {
    compact: "sm",
    regular: "sm",
    large: "md",
};
const SECONDARY_SKILL_ICON: Record<LolmixBuildSize, IconSize> = {
    compact: "xs",
    regular: "xs",
    large: "sm",
};
// Tailwind needs whole class names, so the text scale is spelled out.
const SHARE_TEXT: Record<LolmixBuildSize, string> = {
    compact: "text-[11px]",
    regular: "text-[11px]",
    large: "text-sm",
};
const MINUTE_TEXT: Record<LolmixBuildSize, string> = {
    compact: "text-[10px]",
    regular: "text-[10px]",
    large: "text-xs",
};
const LABEL_TEXT: Record<LolmixBuildSize, string> = {
    compact: "text-[11px]",
    regular: "text-[11px]",
    large: "text-xs",
};
const NOTE_TEXT: Record<LolmixBuildSize, string> = {
    compact: "text-xs",
    regular: "text-xs",
    large: "text-sm",
};
const CHAMPION_ICON_PX: Record<LolmixBuildSize, number> = {
    compact: 20,
    regular: 20,
    large: 28,
};

export const LolmixBuildCard: Component<RowProps> = (props) => {
    const size = () => rowSize(props.size, props.compact);
    return (
        <div class="@container flex flex-col gap-2 text-sm text-neutral-200">
            <div
                class={cn(
                    "flex flex-wrap items-baseline justify-between gap-x-3 text-neutral-500",
                    LABEL_TEXT[size()],
                )}
            >
                <span>
                    {props.view.source === "plan"
                        ? "Most common build"
                        : "Most common build (from section lists)"}
                </span>
                <span title="Matchup data is available for these enemies">
                    {props.view.enemiesLabel}
                </span>
            </div>
            <BuildSummonersRow view={props.view} size={size()} />
            <BuildSkillsRow view={props.view} size={size()} />
            <BuildStarterRow view={props.view} size={size()} />
            <BuildCoreRow view={props.view} size={size()} />
            <BuildAlternativesRow view={props.view} size={size()} />
            <BuildLaterRow view={props.view} size={size()} />
            <BuildAdaptationsRow view={props.view} size={size()} />
        </div>
    );
};

export const BuildSummonersRow: Component<RowProps> = (props) => {
    const size = () => rowSize(props.size, props.compact);
    return (
        <Show when={props.view.summoners}>
            {(summoners) => (
                <BuildRow label="Summoners" size={size()} spread={summoners()}>
                    <SpellOption
                        option={summoners().pick}
                        view={props.view}
                        icon={PRIMARY_ICON[size()]}
                        size={size()}
                        primary
                    />
                    <Alternatives>
                        <For each={summoners().alternatives}>
                            {(option) => (
                                <SpellOption
                                    option={option}
                                    view={props.view}
                                    icon={SECONDARY_ICON[size()]}
                                    size={size()}
                                />
                            )}
                        </For>
                        <Show when={summoners().rare}>
                            {(option) => (
                                <SpellOption
                                    option={option()}
                                    view={props.view}
                                    icon={SECONDARY_ICON[size()]}
                                    size={size()}
                                />
                            )}
                        </Show>
                    </Alternatives>
                    <LobbyChange change={summoners().lobby} size={size()} />
                </BuildRow>
            )}
        </Show>
    );
};

export const BuildSkillsRow: Component<RowProps> = (props) => {
    const size = () => rowSize(props.size, props.compact);
    const skills = () => props.view.skills;
    return (
        <Show when={skills().sequence || skills().maxOrderSequence}>
            <BuildRow label="Skills" size={size()}>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 empty:hidden">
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
                                            size={PRIMARY_ICON[size()]}
                                        />
                                    )}
                                </For>
                                <Share
                                    stats={skills().start?.pick}
                                    size={size()}
                                />
                                <WrFlag
                                    stats={skills().start?.pick}
                                    size={size()}
                                />
                                <ShapeTag spread={skills().start} />
                            </div>
                        )}
                    </Show>
                    <OtherSkillOrder
                        choice={skills().start}
                        view={props.view}
                        size={size()}
                    />
                </div>
                <div class="flex flex-wrap items-center gap-x-2 gap-y-1 empty:hidden">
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
                                <span
                                    class={cn(
                                        "text-neutral-500",
                                        LABEL_TEXT[size()],
                                    )}
                                >
                                    Max
                                </span>
                                <MaxOrder order={order()} size={size()} />
                                <Share
                                    stats={skills().maxOrder?.pick}
                                    size={size()}
                                />
                                <WrFlag
                                    stats={skills().maxOrder?.pick}
                                    size={size()}
                                />
                                <ShapeTag spread={skills().maxOrder} />
                            </div>
                        )}
                    </Show>
                    <OtherSkillOrder
                        choice={skills().maxOrder}
                        view={props.view}
                        size={size()}
                        separator="›"
                    />
                </div>
                <LobbyChange change={skills().start?.lobby} size={size()} />
            </BuildRow>
        </Show>
    );
};

export const BuildStarterRow: Component<RowProps> = (props) => {
    const size = () => rowSize(props.size, props.compact);
    return (
        <Show when={props.view.starter}>
            {(starter) => (
                <BuildRow label="Starter" size={size()} spread={starter()}>
                    <ItemOption
                        option={starter().pick}
                        view={props.view}
                        icon={PRIMARY_ICON[size()]}
                        size={size()}
                    />
                    <Alternatives>
                        <For each={starter().alternatives}>
                            {(option) => (
                                <ItemOption
                                    option={option}
                                    view={props.view}
                                    icon={SECONDARY_ICON[size()]}
                                    size={size()}
                                />
                            )}
                        </For>
                        <Show when={starter().rare}>
                            {(option) => (
                                <ItemOption
                                    option={option()}
                                    view={props.view}
                                    icon={SECONDARY_ICON[size()]}
                                    size={size()}
                                />
                            )}
                        </Show>
                    </Alternatives>
                    <LobbyChange change={starter().lobby} size={size()} />
                </BuildRow>
            )}
        </Show>
    );
};

// Boots plus the core path (first three completed items in buy order).
export const BuildCoreRow: Component<RowProps> = (props) => {
    const size = () => rowSize(props.size, props.compact);
    const core = () => props.view.core;
    const boots = () => props.view.boots;
    // The path already shows the boots pick only when it holds that same boot;
    // an older server's exact path may hold a different one.
    const bootsInPath = () => {
        const pickIds = boots()?.pick.items.map((item) => item.id) ?? [];
        return (
            core()?.path.some(
                (item) => item.isBoots && pickIds.includes(item.id),
            ) ?? false
        );
    };

    return (
        <Show when={core() || boots() || props.view.coreNote}>
            <BuildRow label="Core" size={size()} spread={core()}>
                <Show
                    when={core()}
                    fallback={
                        <Show when={props.view.coreNote === "boots_unknown"}>
                            <span
                                class={cn(
                                    "text-neutral-500",
                                    NOTE_TEXT[size()],
                                )}
                                title="Lolalytics sent no boots table, so boots could not be told apart from core items"
                            >
                                Core path unavailable: no boots data
                            </span>
                        </Show>
                    }
                >
                    {(current) => (
                        <CorePath
                            core={current()}
                            view={props.view}
                            size={size()}
                            bootsMisfit={boots()?.note?.kind === "rare"}
                        />
                    )}
                </Show>
                <Show when={props.view.secondItem}>
                    {(second) => (
                        <SecondItem
                            second={second()}
                            view={props.view}
                            size={size()}
                        />
                    )}
                </Show>
                <Show when={props.view.firstItem}>
                    {(option) => (
                        <Line size={size()}>
                            <span class="text-neutral-500">
                                {option().label}
                            </span>
                            <ItemOption
                                option={option()}
                                view={props.view}
                                icon={SECONDARY_ICON[size()]}
                                size={size()}
                                hideMinute
                            />
                        </Line>
                    )}
                </Show>
                <Show
                    when={
                        boots() && (!bootsInPath() || hasBootsRemark(boots()!))
                    }
                >
                    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span
                            class={cn("text-neutral-500", LABEL_TEXT[size()])}
                        >
                            Boots
                            <Show when={boots()!.note?.kind === "follows"}>
                                <span title={boots()!.note!.title}>
                                    {" "}
                                    {boots()!.note!.text}
                                </span>
                            </Show>
                        </span>
                        <ShapeTag spread={boots()} />
                        <Show when={!bootsInPath()}>
                            <ItemOption
                                option={boots()!.pick}
                                view={props.view}
                                icon={PRIMARY_ICON[size()]}
                                size={size()}
                            />
                        </Show>
                        <Show when={bootsInPath()}>
                            <span class="flex items-center gap-1">
                                <Share stats={boots()!.pick} size={size()} />
                                {/* Older servers flag nearly every boot. */}
                                <Show when={boots()!.shape}>
                                    <WrFlag
                                        stats={boots()!.pick}
                                        size={size()}
                                    />
                                </Show>
                            </span>
                        </Show>
                        <Alternatives>
                            <For each={boots()!.alternatives}>
                                {(option) => (
                                    <ItemOption
                                        option={option}
                                        view={props.view}
                                        icon={SECONDARY_ICON[size()]}
                                        size={size()}
                                    />
                                )}
                            </For>
                            <Show when={boots()!.rare}>
                                {(option) => (
                                    <ItemOption
                                        option={option()}
                                        view={props.view}
                                        icon={SECONDARY_ICON[size()]}
                                        size={size()}
                                    />
                                )}
                            </Show>
                        </Alternatives>
                    </div>
                    <BootsMisfit
                        boots={boots()!}
                        view={props.view}
                        size={size()}
                    />
                    <LobbyChange change={boots()!.lobby} size={size()} />
                </Show>
            </BuildRow>
        </Show>
    );
};

export const BuildAlternativesRow: Component<RowProps> = (props) => {
    const size = () => rowSize(props.size, props.compact);
    return (
        <Show when={props.view.coreAlternatives.length > 0}>
            <BuildRow label="Other cores" size={size()}>
                <For each={props.view.coreAlternatives}>
                    {(core) => (
                        <div
                            class="flex items-center gap-1"
                            title={statsTitle(
                                props.view,
                                core,
                                coreLabel(core),
                            )}
                        >
                            <For each={core.items}>
                                {(item) => (
                                    <BuildItemIcon
                                        item={item}
                                        size={SECONDARY_ICON[size()]}
                                    />
                                )}
                            </For>
                            <Share stats={core} size={size()} />
                            <WrFlag stats={core} size={size()} />
                        </div>
                    )}
                </For>
            </BuildRow>
        </Show>
    );
};

// Nearly every later slot is open, so a tag there would say nothing. Its
// options are drawn at one size instead: common choices, not a ranking.
export const BuildLaterRow: Component<RowProps> = (props) => {
    const size = () => rowSize(props.size, props.compact);
    return (
        <Show when={props.view.later.length > 0}>
            <BuildRow label="Later" size={size()}>
                <div class="grid w-full grid-cols-1 gap-1 @lg:grid-cols-3">
                    <For each={props.view.later}>
                        {(slot) => (
                            <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
                                <span
                                    class={cn(
                                        "shrink-0 text-neutral-500",
                                        size() === "large" ? "w-11" : "w-9",
                                        LABEL_TEXT[size()],
                                    )}
                                    title={lolmixShapeTag(slot.shape)?.title}
                                >
                                    {ordinal(slot.slot)}
                                    <Show when={slot.minute}>
                                        <span
                                            class={cn(
                                                "block text-neutral-600",
                                                MINUTE_TEXT[size()],
                                            )}
                                        >
                                            ~{Math.round(slot.minute!)}m
                                        </span>
                                    </Show>
                                </span>
                                <For each={slot.options}>
                                    {(option, index) => (
                                        <ItemOption
                                            option={option}
                                            view={props.view}
                                            icon={
                                                index() === 0 &&
                                                slot.shape !== "open"
                                                    ? PRIMARY_ICON[size()]
                                                    : SECONDARY_ICON[size()]
                                            }
                                            size={size()}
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
};

export const BuildAdaptationsRow: Component<RowProps> = (props) => {
    const size = () => rowSize(props.size, props.compact);
    return (
        <Show when={props.view.adaptations.length > 0 || props.view.lobby}>
            <BuildRow label="Vs this draft" size={size()}>
                <ul class="flex w-full flex-col gap-1">
                    <LobbyItems
                        label="More often here"
                        items={props.view.lobby?.more}
                        size={size()}
                    />
                    <For each={props.view.adaptations}>
                        {(adaptation) => (
                            <AdaptationNote
                                adaptation={adaptation}
                                size={size()}
                            />
                        )}
                    </For>
                    <LobbyItems
                        label="Less often here"
                        items={props.view.lobby?.less}
                        size={size()}
                        muted
                    />
                    <LobbyItems
                        label="More often, in another build"
                        items={props.view.lobby?.otherBuild}
                        size={size()}
                        muted
                    />
                    <For each={props.view.lobby?.undone}>
                        {(note) => (
                            <li>
                                <Line size={size()} title={note.title} muted>
                                    <For each={note.options}>
                                        {(option) => (
                                            <OptionIcons
                                                option={option}
                                                size={size()}
                                                title={note.title}
                                            />
                                        )}
                                    </For>
                                    <span class="text-neutral-500">
                                        {note.text}
                                    </span>
                                </Line>
                            </li>
                        )}
                    </For>
                </ul>
            </BuildRow>
        </Show>
    );
};

// --- pieces ----------------------------------------------------------------

const BuildRow: Component<{
    label: string;
    size: LolmixBuildSize;
    spread?: LolmixBuildSpread;
    children: JSX.Element;
}> = (props) => (
    <section
        class={cn(
            "grid grid-cols-1 gap-1 border-t border-neutral-800 pt-2 @md:gap-3",
            props.size === "large"
                ? "@md:grid-cols-[7rem_minmax(0,1fr)]"
                : "@md:grid-cols-[6rem_minmax(0,1fr)]",
        )}
    >
        <h4
            class={cn(
                "flex flex-wrap content-start items-center gap-x-1.5 gap-y-0.5 font-semibold uppercase tracking-wide text-neutral-500 @md:pt-1",
                props.size === "large" ? "text-xs" : "text-[11px]",
            )}
        >
            {props.label}
            <ShapeTag spread={props.spread} />
        </h4>
        <div
            class={cn(
                "flex min-w-0 flex-wrap items-center",
                props.size === "compact"
                    ? "gap-x-2 gap-y-1"
                    : "gap-x-3 gap-y-1.5",
            )}
        >
            {props.children}
        </div>
    </section>
);

const ShapeTag: Component<{ spread: LolmixBuildSpread | undefined }> = (
    props,
) => <LolmixShapeTag shape={props.spread?.shape} />;

// A quiet line of its own under the content of a row.
const Line: Component<{
    size: LolmixBuildSize;
    title?: string;
    muted?: boolean;
    children: JSX.Element;
}> = (props) => (
    <div
        class={cn(
            "flex w-full flex-wrap items-center gap-x-2 gap-y-1",
            LABEL_TEXT[props.size],
        )}
        classList={{ "[&_img]:opacity-60": props.muted }}
        title={props.title}
    >
        {props.children}
    </div>
);

const OptionIcons: Component<{
    option: LolmixBuildOptionVisual;
    size: LolmixBuildSize;
    // The remark's own tooltip: an icon would otherwise hide it behind its name.
    title?: string;
}> = (props) => (
    <span class="flex items-center gap-1">
        <For each={props.option.items}>
            {(item) => (
                <BuildItemIcon
                    item={item}
                    size={SECONDARY_ICON[props.size]}
                    title={props.title}
                />
            )}
        </For>
        <For each={props.option.spells}>
            {(spell) => (
                <SummonerSpellIcon
                    spellId={spell.id}
                    name={spell.name}
                    src={spell.iconUrl}
                    size={SECONDARY_ICON[props.size]}
                    title={props.title}
                />
            )}
        </For>
        <For each={props.option.sequence}>
            {(slot) => (
                <SkillBadge
                    slot={slot}
                    size={SECONDARY_SKILL_ICON[props.size]}
                    title={props.title}
                />
            )}
        </For>
    </span>
);

const EnemyMark: Component<{
    enemy: LolmixBuildEnemy;
    size: LolmixBuildSize;
}> = (props) => (
    <Show
        when={props.enemy.championKey}
        fallback={
            <span
                class={cn(
                    "shrink-0 text-neutral-500",
                    props.size === "large" ? "w-7 text-xs" : "w-6 text-[10px]",
                )}
            >
                {props.enemy.slotLabel}
            </span>
        }
    >
        {(key) => (
            <ChampionIcon
                championKey={key()}
                size={CHAMPION_ICON_PX[props.size]}
            />
        )}
    </Show>
);

// Another option leads once all known enemies are counted.
const LobbyChange: Component<{
    change: LolmixBuildLobbyChange | undefined;
    size: LolmixBuildSize;
}> = (props) => (
    <Show when={props.change}>
        {(change) => (
            <Line size={props.size} title={change().title}>
                <span class="text-neutral-500">This lobby</span>
                <OptionIcons
                    option={change()}
                    size={props.size}
                    title={change().title}
                />
                <span class="text-neutral-300">
                    {change().text}{" "}
                    <span class="tabular-nums text-neutral-500">
                        {change().shares}
                    </span>
                </span>
                <Show when={change().restsOn.length > 0}>
                    <span class="flex items-center gap-1 text-neutral-500">
                        vs
                        <For each={change().restsOn}>
                            {(enemy) => (
                                <EnemyMark enemy={enemy} size={props.size} />
                            )}
                        </For>
                    </span>
                </Show>
                <WrSignal
                    signal={change().wrSignal}
                    enemies={change().signalEnemies}
                    size={props.size}
                />
            </Line>
        )}
    </Show>
);

const LobbyItems: Component<{
    label: string;
    items: LolmixBuildLobbyItem[] | undefined;
    size: LolmixBuildSize;
    muted?: boolean;
}> = (props) => (
    <Show when={props.items?.length}>
        <li>
            <Line size={props.size} muted={props.muted}>
                <span class="text-neutral-500">{props.label}</span>
                <For each={props.items}>
                    {(entry) => (
                        <span
                            class="flex items-center gap-1"
                            title={entry.title}
                        >
                            <BuildItemIcon
                                item={entry.item}
                                size={SECONDARY_ICON[props.size]}
                                title={entry.title}
                            />
                            <Show when={entry.shares}>
                                <span
                                    class={cn(
                                        "tabular-nums",
                                        props.muted
                                            ? "text-neutral-500"
                                            : "text-neutral-300",
                                    )}
                                >
                                    {entry.shares}
                                </span>
                            </Show>
                            <Show when={!props.muted && entry.mainEnemy}>
                                {(enemy) => (
                                    <span class="flex items-center gap-1 text-neutral-500">
                                        mostly vs
                                        <EnemyMark
                                            enemy={enemy()}
                                            size={props.size}
                                        />
                                    </span>
                                )}
                            </Show>
                        </span>
                    )}
                </For>
            </Line>
        </li>
    </Show>
);

const SecondItem: Component<{
    second: LolmixBuildSecondItem;
    view: LolmixBuildView;
    size: LolmixBuildSize;
}> = (props) => (
    <Line size={props.size}>
        <span
            class="flex items-center gap-1 text-neutral-500"
            title={props.second.title}
        >
            2nd after
            <For each={props.second.first}>
                {(item) => (
                    <BuildItemIcon
                        item={item}
                        size={SECONDARY_ICON[props.size]}
                    />
                )}
            </For>
            <span class="text-neutral-600">›</span>
        </span>
        <For
            each={[
                props.second.pick,
                ...props.second.alternatives,
                ...(props.second.rare ? [props.second.rare] : []),
            ]}
        >
            {(option) => (
                <ItemOption
                    option={option}
                    view={props.view}
                    icon={SECONDARY_ICON[props.size]}
                    size={props.size}
                />
            )}
        </For>
        <ShapeTag spread={props.second} />
    </Line>
);

const BootsMisfit: Component<{
    boots: LolmixBuildBoots;
    view: LolmixBuildView;
    size: LolmixBuildSize;
}> = (props) => (
    <Show when={props.boots.note?.kind === "rare" && props.boots.note}>
        {(note) => (
            <Line size={props.size}>
                <span class="text-amber-200/70" title={note().title}>
                    {note().text}
                </span>
                <For each={note().options}>
                    {(option) => (
                        <ItemOption
                            option={option}
                            view={props.view}
                            icon={SECONDARY_ICON[props.size]}
                            size={props.size}
                            hideMinute
                        />
                    )}
                </For>
            </Line>
        )}
    </Show>
);

// The one other skill order worth its space, as plain letters: a second row of
// badges would compete with the pick.
const OtherSkillOrder: Component<{
    choice: LolmixBuildSkillChoice | undefined;
    view: LolmixBuildView;
    size: LolmixBuildSize;
    separator?: string;
}> = (props) => (
    <Show when={props.choice?.shown}>
        {(option) => (
            <span
                class={cn(
                    "flex items-center gap-1 text-neutral-400",
                    LABEL_TEXT[props.size],
                )}
                title={statsTitle(
                    props.view,
                    option(),
                    option().sequence.join(props.separator ?? ""),
                )}
            >
                <span class="text-neutral-600">or</span>
                <span class="font-semibold tracking-wider">
                    {option().sequence.join(props.separator ?? "")}
                </span>
                <Share stats={option()} size={props.size} />
                <WrFlag stats={option()} size={props.size} />
            </span>
        )}
    </Show>
);

const Alternatives: Component<{ children: JSX.Element }> = (props) => (
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-neutral-400 empty:hidden">
        {props.children}
    </div>
);

const SpellOption: Component<{
    option: LolmixBuildSpellOption;
    view: LolmixBuildView;
    icon: IconSize;
    size: LolmixBuildSize;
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
            <span class={cn("text-neutral-600", LABEL_TEXT[props.size])}>
                or
            </span>
        </Show>
        <For each={props.option.spells}>
            {(spell) => (
                <SummonerSpellIcon
                    spellId={spell.id}
                    name={spell.name}
                    src={spell.iconUrl}
                    size={props.icon}
                    title={spell.name}
                />
            )}
        </For>
        <Share stats={props.option} size={props.size} />
        <WrFlag stats={props.option} size={props.size} />
    </div>
);

const ItemOption: Component<{
    option: LolmixBuildItemOption;
    view: LolmixBuildView;
    icon: IconSize;
    size: LolmixBuildSize;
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
                    <BuildItemIcon item={group.item} size={props.icon} />
                    <Show when={group.count > 1}>
                        <span
                            class={cn(
                                "absolute -bottom-1 -right-1 rounded-sm bg-neutral-900 px-0.5 leading-none text-neutral-300",
                                props.icon === "lg"
                                    ? "text-[11px]"
                                    : "text-[9px]",
                            )}
                        >
                            x{group.count}
                        </span>
                    </Show>
                </span>
            )}
        </For>
        <Share stats={props.option} size={props.size} />
        <Show when={!props.hideMinute && props.option.minute}>
            <span class={cn("text-neutral-600", MINUTE_TEXT[props.size])}>
                ~{Math.round(props.option.minute!)}m
            </span>
        </Show>
        <WrFlag stats={props.option} size={props.size} />
    </div>
);

const CorePath: Component<{
    core: LolmixBuildCore;
    view: LolmixBuildView;
    size: LolmixBuildSize;
    // The boots shown in the path are hardly ever bought with this core.
    bootsMisfit?: boolean;
}> = (props) => {
    const path = () =>
        props.core.path.length > 0
            ? props.core.path
            : props.core.items.map((item, index) => ({
                  ...item,
                  minute: props.core.minutes[index],
                  isBoots: false,
              }));
    const orderText = () =>
        coreOrderText(props.core, props.view.source === "plan");

    return (
        <div
            class="flex flex-wrap items-center gap-x-1.5 gap-y-1"
            title={[
                statsTitle(props.view, props.core, coreLabel(props.core)),
                orderText()?.long,
            ]
                .filter(Boolean)
                .join(" · ")}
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
                                size={PRIMARY_ICON[props.size]}
                                class={
                                    props.bootsMisfit && item.isBoots
                                        ? "opacity-60 outline-1 outline-dashed outline-offset-2 outline-amber-300/70"
                                        : undefined
                                }
                            />
                            <span
                                class={cn(
                                    "text-neutral-500",
                                    props.size === "large"
                                        ? "h-4 text-xs leading-4"
                                        : "h-3 text-[10px] leading-3",
                                )}
                            >
                                {item.minute
                                    ? `${Math.round(item.minute)}m`
                                    : ""}
                            </span>
                        </span>
                    </>
                )}
            </For>
            <span class="flex flex-col pl-1 leading-tight">
                <Share stats={props.core} size={props.size} />
                <span class={cn("text-neutral-600", MINUTE_TEXT[props.size])}>
                    {props.view.shareBasis === "slot"
                        ? "of 3-item games"
                        : "of games"}
                </span>
                <Show when={orderText()}>
                    {(text) => (
                        <span
                            class={cn(
                                "text-neutral-600",
                                MINUTE_TEXT[props.size],
                            )}
                        >
                            {text().short}
                        </span>
                    )}
                </Show>
            </span>
            <WrFlag stats={props.core} size={props.size} />
        </div>
    );
};

const AdaptationNote: Component<{
    adaptation: LolmixBuildAdaptation;
    size: LolmixBuildSize;
}> = (props) => {
    const adaptation = () => props.adaptation;
    return (
        <li
            class="flex flex-wrap items-center gap-x-2 gap-y-1"
            title={lolmixAdaptationTitle(adaptation())}
        >
            <EnemyMark enemy={adaptation().enemy} size={props.size} />
            <OptionIcons
                option={adaptation()}
                size={props.size}
                title={lolmixAdaptationTitle(adaptation())}
            />
            <span class={cn("text-neutral-300", NOTE_TEXT[props.size])}>
                <Show when={props.size !== "compact"}>
                    <span class="text-neutral-400">{adaptation().label} </span>
                </Show>
                {adaptation().text}{" "}
                <Show when={!adaptation().otherPopulation}>
                    <span class="text-neutral-500">
                        {lolmixShareShift(
                            adaptation().shareFrom,
                            adaptation().shareTo,
                        )}
                    </span>
                </Show>
            </span>
            <WrSignal
                signal={adaptation().wrSignal}
                did={adaptation().wrDid}
                size={props.size}
            />
            <Show when={adaptation().applied}>
                <span
                    class={cn(
                        "uppercase text-neutral-500",
                        MINUTE_TEXT[props.size],
                    )}
                >
                    applied
                </span>
            </Show>
        </li>
    );
};

const WrSignal: Component<{
    signal: "better" | "worse" | undefined;
    did?: number;
    // Named where the line is about the whole lobby: the signal comes from the
    // games against these enemies only.
    enemies?: LolmixBuildEnemy[];
    size: LolmixBuildSize;
}> = (props) => (
    <Show when={props.signal}>
        {(signal) => (
            <span
                class={cn(
                    LABEL_TEXT[props.size],
                    signal() === "better"
                        ? "text-winrate-good"
                        : "text-winrate-meh",
                )}
                title={wrSignalTitle(signal(), props.did, props.enemies)}
            >
                {signal() === "better" ? "wins more" : "wins less"}{" "}
                {props.enemies?.length
                    ? `vs ${lolmixJoinNames(props.enemies)}`
                    : "here"}
            </span>
        )}
    </Show>
);

const BuildItemIcon: Component<{
    item: LolmixBuildItem;
    size: IconSize;
    title?: string;
    class?: string;
}> = (props) => (
    <ItemIcon
        itemId={props.item.id}
        name={props.item.name}
        src={props.item.iconUrl}
        size={props.size}
        title={props.title}
        class={props.class}
    />
);

const MaxOrder: Component<{
    order: LolmixBuildSkillSlot[];
    size: LolmixBuildSize;
}> = (props) => (
    <span class="flex items-center gap-0.5">
        <For each={props.order}>
            {(slot, index) => (
                <>
                    <Show when={index() > 0}>
                        <span
                            class={cn(
                                "text-neutral-600",
                                MINUTE_TEXT[props.size],
                            )}
                        >
                            ›
                        </span>
                    </Show>
                    <SkillBadge
                        slot={slot}
                        size={props.size === "large" ? "md" : "sm"}
                    />
                </>
            )}
        </For>
    </span>
);

const Share: Component<{
    stats: LolmixBuildStats | undefined;
    size: LolmixBuildSize;
}> = (props) => (
    <Show when={props.stats?.share !== undefined}>
        <span
            class={cn("tabular-nums text-neutral-400", SHARE_TEXT[props.size])}
        >
            {lolmixShortPercent(props.stats!.share!)}
        </span>
    </Show>
);

// The mark stands alone, except on the one or two options of a plan whose
// popularity and results disagree: there it is spelled out.
const WrFlag: Component<{
    stats: LolmixBuildStats | undefined;
    size: LolmixBuildSize;
}> = (props) => (
    <Show when={props.stats?.wrFlag}>
        {(flag) => (
            <span
                class={cn(
                    "flex items-center gap-1",
                    props.size === "large" ? "text-xs" : "text-[10px]",
                    flag() === "higher"
                        ? "text-winrate-good"
                        : "text-winrate-meh",
                )}
                title={wrFlagTitle(props.stats!)}
            >
                {flag() === "higher" ? "▲" : "▼"}
                <Show when={props.stats!.contrast}>
                    {(contrast) => (
                        <span>{LOLMIX_CONTRAST_TEXT[contrast()].label}</span>
                    )}
                </Show>
            </span>
        )}
    </Show>
);

// --- formatting ------------------------------------------------------------

function ordinal(slot: number) {
    if (slot === 1) return "1st";
    if (slot === 2) return "2nd";
    if (slot === 3) return "3rd";
    return `${slot}th`;
}

function coreLabel(core: LolmixBuildCore) {
    return core.items.map((item) => item.name).join(" + ");
}

// What the path share means: the share of these games bought in this order.
// Plan paths count any boot as the boots step, so the shown boot is only the
// boots pick; older servers' fallback paths are exact.
function coreOrderText(core: LolmixBuildCore, anyBoot: boolean) {
    if (core.pathShare === undefined || core.path.length === 0) {
        return undefined;
    }
    const percent = lolmixShortPercent(core.pathShare);
    const bootsStep = core.path.findIndex((item) => item.isBoots);
    const short = `this order ${percent}`;
    if (bootsStep < 0) {
        return { short, long: `This buy order in ${percent} of these games` };
    }
    return {
        short,
        long: anyBoot
            ? `This buy order, with any boots as the ${ordinal(bootsStep + 1)} purchase, in ${percent} of these games`
            : `This exact buy order in ${percent} of these games`,
    };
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

// The gap is between the players of the options, not an effect of the option.
function wrFlagTitle(stats: LolmixBuildStats) {
    const delta =
        stats.wrDelta !== undefined
            ? ` (${stats.wrDelta > 0 ? "+" : ""}${(stats.wrDelta * 100).toFixed(1)} points)`
            : "";
    if (stats.contrast) {
        return `${LOLMIX_CONTRAST_TEXT[stats.contrast].title}${delta}`;
    }
    return stats.wrFlag === "higher"
        ? `Its players win more than those of the other choices${delta}`
        : `Its players win less than those of the other choices${delta}`;
}

// The signal is a change in the option's gap to the other choices, not a
// claim that it has the higher win rate.
function wrSignalTitle(
    signal: "better" | "worse",
    did: number | undefined,
    enemies: LolmixBuildEnemy[] = [],
) {
    const where =
        enemies.length > 0
            ? `in games vs ${lolmixJoinNames(enemies)}`
            : "in this matchup";
    const direction = signal === "better" ? "higher" : "lower";
    const amount =
        did !== undefined
            ? `${Math.abs(did * 100).toFixed(1)} points ${direction}`
            : direction;
    return `Relative to the other choices, the win rate of its players is ${amount} ${where} than overall`;
}

// The path already shows the boots pick; the line below it is for the rest.
function hasBootsRemark(boots: LolmixBuildBoots) {
    return Boolean(
        boots.alternatives.length ||
        boots.rare ||
        boots.lobby ||
        boots.note ||
        (boots.shape && boots.pick.wrFlag) ||
        lolmixShapeTag(boots.shape),
    );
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

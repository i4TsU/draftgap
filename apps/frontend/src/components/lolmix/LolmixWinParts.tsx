import { Component, For, Match, Show, Switch } from "solid-js";
import { cn } from "../../utils/style";
import { ItemIcon, SkillBadge, SummonerSpellIcon } from "./LolmixIcons";
import type { IconSize } from "./LolmixIcons";
import { RuneImage } from "./LolmixRunePageBoard";
import {
    lolmixWinNumberClass,
    type LolmixWinAxis,
    type LolmixWinAxisMark,
    type LolmixWinIcon,
    type LolmixWinLobby,
    type LolmixWinNumber,
    type LolmixWinTag,
} from "./lolmix-win";

// The pieces every table of the win-rate panel is drawn from. They take view
// models from lolmix-win.ts and decide nothing themselves.
//
//  - WinDiff: the difference in points with its sign, and its margin. The
//    colour follows lolmixWinNumberClass (the app's win-rate scale, only when
//    the number is outside its margin); the sign is always in the text.
//  - WinAxisMark / WinAxisScale: a dot with a whisker for the margin on the
//    table's common axis, with the zero line.
//  - WinTags: "wins most", "tied", "most picked", "low sample" and the marks.
//    The tag of the row a build takes is filled, the others are outlined.
//  - WinGamesShare: games and share, which go with every difference.
//  - WinIcons: runes, trees, shards, items, spells and skill letters.
//  - WinLobbyMark: how this lobby moves a row, in a few characters.

export const WinDiff: Component<{
    number: LolmixWinNumber;
    // The margin on its own line under the number (cells of the rune page).
    stacked?: boolean;
    class?: string;
    marginClass?: string;
}> = (props) => (
    <span
        class={cn(
            "whitespace-nowrap tabular-nums",
            props.stacked && "inline-flex flex-col items-end leading-none",
            props.class,
        )}
    >
        <span class={cn("font-semibold", lolmixWinNumberClass(props.number))}>
            {props.number.text}
        </span>
        <Show when={props.number.marginText}>
            <span
                class={cn(
                    "text-[0.8em] font-normal text-neutral-500",
                    !props.stacked && "ml-1",
                    props.marginClass,
                )}
            >
                {props.number.marginText}
            </span>
        </Show>
    </span>
);

// One row's mark. The parent gives it a width; rows stacked without a gap join
// their zero lines into one.
export const WinAxisMark: Component<{
    axis: LolmixWinAxis;
    mark: LolmixWinAxisMark;
    number: LolmixWinNumber;
    class?: string;
}> = (props) => (
    <span
        class={cn("relative block h-full min-h-4", props.class)}
        aria-hidden="true"
    >
        <span
            class="absolute inset-y-0 w-px bg-neutral-700"
            style={{ left: `${props.axis.zero * 100}%` }}
        />
        <Show
            when={!props.mark.beyond}
            fallback={
                // The difference lies outside the axis: an arrow at that end.
                <span
                    class={cn(
                        "absolute top-1/2 -translate-y-1/2 text-[9px] leading-none",
                        props.mark.beyond === "low" ? "left-0" : "right-0",
                        lolmixWinNumberClass(props.number),
                    )}
                >
                    {props.mark.beyond === "low" ? "◀" : "▶"}
                </span>
            }
        >
            <span
                class="absolute top-1/2 h-px -translate-y-1/2 bg-neutral-400"
                style={{
                    left: `${props.mark.from * 100}%`,
                    width: `${(props.mark.to - props.mark.from) * 100}%`,
                }}
            />
            <span
                class={cn(
                    "absolute top-1/2 h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-current",
                    lolmixWinNumberClass(props.number),
                )}
                style={{ left: `${props.mark.at * 100}%` }}
            />
        </Show>
    </span>
);

// The ends of the axis and its zero, for a table's header row.
export const WinAxisScale: Component<{
    axis: LolmixWinAxis;
    class?: string;
}> = (props) => (
    <span
        class={cn(
            "relative block h-3 text-[9px] leading-3 tabular-nums text-neutral-600",
            props.class,
        )}
        title={`Win-rate difference in points, from ${props.axis.minText} to ${props.axis.maxText}. The dot is the difference, the line its 95% margin.`}
    >
        <span class="absolute left-0">{props.axis.minText}</span>
        <span
            class="absolute -translate-x-1/2 text-neutral-500"
            style={{ left: `${props.axis.zero * 100}%` }}
        >
            0
        </span>
        <span class="absolute right-0">{props.axis.maxText}</span>
    </span>
);

const TAG_CLASS: Record<LolmixWinTag["kind"], string> = {
    pick: "border-neutral-200 bg-neutral-200 font-semibold text-neutral-900",
    tied: "border-neutral-500 text-neutral-200",
    "most-picked": "border-neutral-700 text-neutral-400",
    "low-sample": "border-dashed border-neutral-600 text-neutral-400",
    mark: "border-amber-400/40 text-amber-200/90",
};

export const WinTag: Component<{ tag: LolmixWinTag; class?: string }> = (
    props,
) => (
    <span
        class={cn(
            "whitespace-nowrap rounded-sm border px-1 text-[10px] uppercase leading-[14px] tracking-wide",
            TAG_CLASS[props.tag.kind],
            props.class,
        )}
        title={props.tag.title}
    >
        {props.tag.label}
    </span>
);

export const WinTags: Component<{ tags: LolmixWinTag[] }> = (props) => (
    <For each={props.tags}>{(tag) => <WinTag tag={tag} />}</For>
);

export const WinGamesShare: Component<{
    gamesText: string | undefined;
    shareText: string | undefined;
    class?: string;
}> = (props) => (
    <span class={cn("whitespace-nowrap tabular-nums", props.class)}>
        <span class="text-neutral-300">{props.gamesText}</span>
        <Show when={props.shareText}>
            <span class="ml-1.5 text-neutral-500">{props.shareText}</span>
        </Show>
    </span>
);

const RUNE_SIZE: Record<IconSize, string> = {
    xs: "h-4 w-4",
    sm: "h-5 w-5",
    md: "h-7 w-7",
    lg: "h-10 w-10",
};

export const WinIcon: Component<{
    icon: LolmixWinIcon;
    size?: IconSize;
    class?: string;
}> = (props) => {
    const size = () => props.size ?? "sm";
    const item = () => {
        const icon = props.icon;
        return icon.kind === "item" ? icon : undefined;
    };
    const spell = () => {
        const icon = props.icon;
        return icon.kind === "spell" ? icon : undefined;
    };
    const skill = () => {
        const icon = props.icon;
        return icon.kind === "skill" ? icon : undefined;
    };
    const rune = () => {
        const icon = props.icon;
        return icon.kind === "rune" ||
            icon.kind === "tree" ||
            icon.kind === "shard"
            ? icon
            : undefined;
    };
    return (
        <Switch>
            <Match when={item()}>
                {(icon) => (
                    <span class="relative inline-flex shrink-0">
                        <ItemIcon
                            itemId={icon().id}
                            name={icon().name}
                            src={icon().src}
                            size={size()}
                            class={props.class}
                        />
                        <Show when={icon().count > 1}>
                            <span class="absolute -bottom-1 -right-1 rounded-sm bg-neutral-900 px-0.5 text-[9px] leading-none text-neutral-300">
                                ×{icon().count}
                            </span>
                        </Show>
                    </span>
                )}
            </Match>
            <Match when={spell()}>
                {(icon) => (
                    <SummonerSpellIcon
                        spellId={icon().id}
                        name={icon().name}
                        src={icon().src}
                        size={size()}
                        class={props.class}
                    />
                )}
            </Match>
            <Match when={skill()}>
                {(icon) => (
                    <SkillBadge
                        slot={icon().slot}
                        size={size()}
                        title={icon().name}
                        class={props.class}
                    />
                )}
            </Match>
            <Match when={rune()}>
                {(icon) => (
                    <RuneImage
                        src={icon().src}
                        name={icon().name}
                        class={cn(RUNE_SIZE[size()], props.class)}
                    />
                )}
            </Match>
        </Switch>
    );
};

export const WinIcons: Component<{
    icons: LolmixWinIcon[];
    size?: IconSize;
}> = (props) => (
    <span class="inline-flex shrink-0 items-center gap-0.5">
        <For each={props.icons}>
            {(icon) => <WinIcon icon={icon} size={props.size} />}
        </For>
    </span>
);

// "▲ +0.7 lobby": the direction is in the marker and in the sign.
export const WinLobbyMark: Component<{
    mark: NonNullable<LolmixWinLobby["mark"]>;
    title?: string;
    class?: string;
}> = (props) => (
    <span
        class={cn(
            "inline-flex items-baseline gap-1 whitespace-nowrap text-[11px] tabular-nums",
            props.class,
        )}
        title={props.title}
    >
        <span
            class={cn(
                "text-[9px]",
                props.mark.direction === "up"
                    ? "text-winrate-good"
                    : "text-winrate-meh",
            )}
            aria-hidden="true"
        >
            {props.mark.direction === "up" ? "▲" : "▼"}
        </span>
        <span class="text-neutral-200">{props.mark.text}</span>
        <span class="text-neutral-500">
            {props.mark.label}
            <Show when={props.mark.more > 0}> +{props.mark.more} more</Show>
        </span>
    </span>
);

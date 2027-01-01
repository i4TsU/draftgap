import {
    Component,
    Index,
    JSX,
    Match,
    Show,
    Switch,
    createSignal,
} from "solid-js";
import { cn } from "../../utils/style";
import {
    ItemIcon,
    SkillBadge,
    SummonerSpellIcon,
    initials,
} from "./LolmixIcons";
import type { IconSize } from "./LolmixIcons";
import {
    lolmixWinNumberClass,
    lolmixWinStripBackground,
    type LolmixWinAxis,
    type LolmixWinAxisMark,
    type LolmixWinIcon,
    type LolmixWinLobby,
    type LolmixWinNumber,
    type LolmixWinStrip,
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
//  - WinStrip: every option of a table as ticks on one line, one element.
//  - WinTags: "wins most", "tied", "most picked", the floor a row is under
//    and the marks.
//    The tag of the row a build takes is filled, the others are outlined.
//  - WinGamesShare: games and share, which go with every difference.
//  - WinIcons / WinRuneIcon: runes, trees, shards, items, spells and skill
//    letters.
//  - WinLobbyMark: how this lobby moves a row, in a few characters.

export const WinDiff: Component<{
    number: LolmixWinNumber;
    class?: string;
    marginClass?: string;
}> = (props) => (
    <span
        class={cn(
            "whitespace-nowrap font-semibold tabular-nums",
            lolmixWinNumberClass(props.number),
            props.class,
        )}
    >
        {props.number.text}
        <Show when={props.number.marginText}>
            <span
                class={cn(
                    "ml-1 text-[0.8em] font-normal text-neutral-400",
                    props.marginClass,
                )}
            >
                {props.number.marginText}
            </span>
        </Show>
    </span>
);

// One row's mark. The parent gives it a width; rows stacked without a gap join
// their zero lines into one. The zero line is a background, not an element:
// a table has one of these per row.
export const WinAxisMark: Component<{
    axis: LolmixWinAxis;
    // Both undefined for a row without numbers: the zero line alone.
    mark: LolmixWinAxisMark | undefined;
    number: LolmixWinNumber | undefined;
    class?: string;
}> = (props) => (
    <span
        class={cn("relative block h-full min-h-4", props.class)}
        style={{
            background: `linear-gradient(#404040, #404040) ${props.axis.zero * 100}% 0 / 1px 100% no-repeat`,
        }}
        aria-hidden="true"
    >
        <Show when={props.mark}>
            {(mark) => {
                const color = () =>
                    props.number && lolmixWinNumberClass(props.number);
                return (
                    <Show
                        when={!mark().beyond}
                        fallback={
                            // The difference lies outside the axis: an arrow at
                            // that end.
                            <span
                                class={cn(
                                    "absolute top-1/2 -translate-y-1/2 text-[9px] leading-none",
                                    mark().beyond === "low"
                                        ? "left-0"
                                        : "right-0",
                                    color(),
                                )}
                            >
                                {mark().beyond === "low" ? "◀" : "▶"}
                            </span>
                        }
                    >
                        <span
                            class="absolute top-1/2 h-px -translate-y-1/2 bg-neutral-400"
                            style={{
                                left: `${mark().from * 100}%`,
                                width: `${(mark().to - mark().from) * 100}%`,
                            }}
                        />
                        <span
                            class={cn(
                                "absolute top-1/2 h-[7px] w-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-current",
                                color(),
                            )}
                            style={{ left: `${mark().at * 100}%` }}
                        />
                    </Show>
                );
            }}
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
            "relative block h-3 text-[9px] leading-3 tabular-nums text-neutral-500",
            props.class,
        )}
        title="Win-rate difference in points. The dot is the difference, the line its 95% margin."
    >
        <span class="absolute left-0">{props.axis.minText}</span>
        <span
            class="absolute -translate-x-1/2 text-neutral-400"
            style={{ left: `${props.axis.zero * 100}%` }}
        >
            0
        </span>
        <span class="absolute right-0">{props.axis.maxText}</span>
    </span>
);

// A whole table as one line of ticks (lolmixWinStrip). It sits beside the
// numbers of the table's pick, which the text states.
export const WinStrip: Component<{
    strip: LolmixWinStrip;
    number: LolmixWinNumber;
    class?: string;
}> = (props) => (
    <span
        class={cn("block", lolmixWinNumberClass(props.number), props.class)}
        style={{ background: lolmixWinStripBackground(props.strip) }}
        title="The options of this step by win-rate difference, one tick each, taller with more games; those under the cutoff only when there are no others. The thick tick is the pick, the line at its foot its margin; the thin full-height line is zero."
        aria-hidden="true"
    />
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
            "max-w-full truncate rounded-sm border px-1 text-[10px] uppercase leading-[14px] tracking-wide",
            TAG_CLASS[props.tag.kind],
            props.class,
        )}
        title={props.tag.title}
    >
        {props.tag.label}
    </span>
);

export const WinTags: Component<{ tags: LolmixWinTag[] }> = (props) => (
    <Index each={props.tags}>{(tag) => <WinTag tag={tag()} />}</Index>
);

export const WinGamesShare: Component<{
    gamesText: string | undefined;
    shareText: string | undefined;
    class?: string;
    shareClass?: string;
}> = (props) => (
    <span
        class={cn(
            "whitespace-nowrap tabular-nums text-neutral-300",
            props.class,
        )}
    >
        {props.gamesText}
        <Show when={props.shareText}>
            <span class={cn("ml-1.5 text-neutral-400", props.shareClass)}>
                {props.shareText}
            </span>
        </Show>
    </span>
);

// A rune, tree or shard as one element. The panel draws some sixty of them.
// One without a known icon, or whose image does not load, is a lettered tile,
// like an unknown item; the tile keeps the ring of a rune the build takes. A new
// response can put another rune in the same place, whose image is tried again.
export const WinRuneIcon: Component<{
    src: string | undefined;
    name: string;
    class?: string;
    style?: JSX.CSSProperties;
}> = (props) => {
    const [failedSrc, setFailedSrc] = createSignal<string>();
    return (
        <Show
            when={props.src !== failedSrc() && props.src}
            fallback={
                <span
                    class={cn(
                        "inline-grid shrink-0 place-items-center rounded-full bg-neutral-800 text-[9px] font-bold uppercase leading-none text-neutral-300",
                        props.class,
                    )}
                    style={props.style}
                    title={props.name}
                >
                    {initials(props.name)}
                </span>
            }
        >
            <img
                src={props.src}
                alt={props.name}
                loading="lazy"
                class={cn("shrink-0 rounded-full object-contain", props.class)}
                style={props.style}
                onError={() => setFailedSrc(props.src)}
            />
        </Show>
    );
};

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
                    <WinRuneIcon
                        src={icon().src}
                        name={icon().name}
                        class={cn(RUNE_SIZE[size()], props.class)}
                    />
                )}
            </Match>
        </Switch>
    );
};

// The icons of a row, as siblings: the parent spaces them.
export const WinIcons: Component<{
    icons: LolmixWinIcon[];
    size?: IconSize;
    class?: string;
}> = (props) => (
    <Index each={props.icons}>
        {(icon) => (
            <WinIcon icon={icon()} size={props.size} class={props.class} />
        )}
    </Index>
);

// "▲ +0.7 lobby": the direction is in the marker and in the sign.
export const WinLobbyMark: Component<{
    mark: NonNullable<LolmixWinLobby["mark"]>;
}> = (props) => (
    <>
        <span
            class={cn(
                "mr-1 text-[9px]",
                props.mark.direction === "up"
                    ? "text-winrate-good"
                    : "text-winrate-meh",
            )}
            aria-hidden="true"
        >
            {props.mark.direction === "up" ? "▲" : "▼"}
        </span>
        {props.mark.text}
        <span class="ml-1 text-neutral-500">
            {props.mark.label}
            <Show when={props.mark.more > 0}> +{props.mark.more} more</Show>
        </span>
    </>
);

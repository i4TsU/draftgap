import { Component, Show } from "solid-js";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import { cn } from "../../utils/style";

const DDRAGON_CDN = "https://ddragon.leagueoflegends.com/cdn";

export type IconSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLASS: Record<IconSize, string> = {
    xs: "h-4 w-4 text-[8px]",
    sm: "h-5 w-5 text-[9px]",
    md: "h-7 w-7 text-[10px]",
    lg: "h-10 w-10 text-xs",
};

// Skill badges are letters, not art: one step smaller than item icons at lg.
const SKILL_SIZE_CLASS: Record<IconSize, string> = {
    xs: SIZE_CLASS.xs,
    sm: SIZE_CLASS.sm,
    md: "h-7 w-7 text-xs",
    lg: "h-8 w-8 text-sm",
};

const TILE_CLASS =
    "grid shrink-0 place-items-center rounded-sm bg-neutral-800 font-bold uppercase text-neutral-300 ring-1 ring-neutral-700";

// Item icon. Pass `src`/`name` from the build view model, or a dataset to
// resolve them (same Data Dragon URL as the recommendations panel). Unknown
// items fall back to a lettered tile instead of disappearing.
export const ItemIcon: Component<{
    itemId: number;
    dataset?: Dataset;
    name?: string;
    src?: string;
    size?: IconSize;
    title?: string;
    class?: string;
}> = (props) => {
    const item = () => props.dataset?.itemData[props.itemId];
    const name = () => props.name ?? item()?.name ?? `Item ${props.itemId}`;
    const src = () =>
        props.src ??
        (item() && props.dataset
            ? `${DDRAGON_CDN}/${props.dataset.version}/img/item/${props.itemId}.png`
            : undefined);

    return (
        <Show
            when={src()}
            fallback={
                <span
                    class={cn(
                        TILE_CLASS,
                        SIZE_CLASS[props.size ?? "md"],
                        props.class,
                    )}
                    title={props.title ?? name()}
                >
                    {initials(name())}
                </span>
            }
        >
            {(url) => (
                <img
                    src={url()}
                    alt={name()}
                    title={props.title ?? name()}
                    loading="lazy"
                    class={cn(
                        "shrink-0 rounded-sm ring-1 ring-neutral-700",
                        SIZE_CLASS[props.size ?? "md"],
                        props.class,
                    )}
                />
            )}
        </Show>
    );
};

// Summoner spell icon by spell key (4 = Flash), resolved like the panel's
// summoner glyphs.
export const SummonerSpellIcon: Component<{
    spellId: number;
    dataset?: Dataset;
    name?: string;
    src?: string;
    size?: IconSize;
    title?: string;
    class?: string;
}> = (props) => {
    const spell = () => props.dataset?.summonerSpellData[props.spellId];
    const name = () => props.name ?? spell()?.name ?? `Spell ${props.spellId}`;
    const src = () => {
        if (props.src) return props.src;
        const current = spell();
        return current && props.dataset
            ? `${DDRAGON_CDN}/${props.dataset.version}/img/spell/${current.id}.png`
            : undefined;
    };

    return (
        <Show
            when={src()}
            fallback={
                <span
                    class={cn(
                        TILE_CLASS,
                        SIZE_CLASS[props.size ?? "md"],
                        props.class,
                    )}
                    title={props.title ?? name()}
                >
                    {initials(name())}
                </span>
            }
        >
            {(url) => (
                <img
                    src={url()}
                    alt={name()}
                    title={props.title ?? name()}
                    loading="lazy"
                    class={cn(
                        "shrink-0 rounded-sm ring-1 ring-neutral-700",
                        SIZE_CLASS[props.size ?? "md"],
                        props.class,
                    )}
                />
            )}
        </Show>
    );
};

const SKILL_CLASS: Record<string, string> = {
    Q: "bg-sky-500/15 text-sky-300 ring-sky-500/40",
    W: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40",
    E: "bg-amber-500/15 text-amber-300 ring-amber-500/40",
    R: "bg-rose-500/20 text-rose-300 ring-rose-500/50",
};

// A skill letter badge, optionally with the level it is taken at.
export const SkillBadge: Component<{
    slot: "Q" | "W" | "E" | "R";
    level?: number;
    size?: IconSize;
    title?: string;
    class?: string;
}> = (props) => (
    <span
        class={cn(
            "relative grid shrink-0 place-items-center rounded-sm font-bold ring-1",
            SKILL_CLASS[props.slot],
            SKILL_SIZE_CLASS[props.size ?? "md"],
            props.class,
        )}
        title={
            props.title ??
            (props.level ? `Level ${props.level}: ${props.slot}` : props.slot)
        }
    >
        {props.slot}
        <Show when={props.level}>
            <span
                class={cn(
                    "absolute -bottom-1 -right-1 rounded-sm bg-neutral-900 px-0.5 leading-none text-neutral-400",
                    props.size === "lg" ? "text-[10px]" : "text-[8px]",
                )}
            >
                {props.level}
            </span>
        </Show>
    </span>
);

// The letters of a tile that stands in for a missing icon.
export function initials(name: string) {
    const words = name
        .replace(/[^A-Za-z0-9 ]/g, "")
        .split(" ")
        .filter(Boolean);
    if (words.length >= 2) return `${words[0][0]}${words[1][0]}`;
    return (words[0] ?? "?").slice(0, 2);
}

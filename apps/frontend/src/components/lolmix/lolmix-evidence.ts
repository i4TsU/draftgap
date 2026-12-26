// Words LoLMix uses for the same thing on the rune card and on the build card.
// The server defines both vocabularies (lolmix core/evidence.py and the
// highlight and keystone tags); this is the one place they turn into text, so
// that a "split" boots choice and a "split" rune row read the same.
//
// Everything here describes what players pick and how their games went. None
// of it says that an option is the reason for a result.

/** How the picks of one decision are spread. */
export type LolmixShape = "settled" | "lean" | "split" | "open";

const SHAPES: readonly LolmixShape[] = ["settled", "lean", "split", "open"];

export function parseLolmixShape(value: unknown) {
    return SHAPES.find((shape) => shape === value) ?? null;
}

// `split` looks at the two largest shares only, so a third option can be as
// common, and an `open` leader can be far ahead of the rest without a majority.
export const LOLMIX_SHAPE_TEXT: Record<
    LolmixShape,
    { label: string; title: string }
> = {
    settled: {
        label: "settled",
        title: "Nearly everyone takes the same option.",
    },
    lean: {
        label: "lean",
        title: "Most players take one option and no other comes close.",
    },
    split: {
        label: "split",
        title: "Players are mainly divided between the most common options.",
    },
    open: {
        label: "open",
        title: "No option is taken by most players. These are common choices, not a ranking.",
    },
};

/**
 * The remark to show beside a decision, or null. A settled or lean decision
 * has an obvious pick and gets no tag: a tag on every row would say nothing.
 */
export function lolmixShapeTag(shape: LolmixShape | null | undefined) {
    if (shape !== "split" && shape !== "open") return null;
    return LOLMIX_SHAPE_TEXT[shape];
}

/** An option whose results and popularity point in different directions. */
export type LolmixContrast = "less_played_stronger" | "popular_weaker";

const CONTRASTS: readonly LolmixContrast[] = [
    "less_played_stronger",
    "popular_weaker",
];

export function parseLolmixContrast(value: unknown) {
    return CONTRASTS.find((contrast) => contrast === value) ?? null;
}

export const LOLMIX_CONTRAST_TEXT: Record<
    LolmixContrast,
    { label: string; title: string }
> = {
    less_played_stronger: {
        label: "less played, wins more",
        title: "It is not the most played option, and those who take it win clearly more often than those who take the other choices.",
    },
    popular_weaker: {
        label: "popular, wins less",
        title: "Many players take it, and they win clearly less often than those who take the other choices.",
    },
};

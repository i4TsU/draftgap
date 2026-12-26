import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type { LolmixResponseEnemy } from "../../api/lolmix-api";
import type {
    LolmixRuneKeystoneOption,
    LolmixRunePage,
    LolmixRunePageBasis,
    LolmixRunePickShift,
    LolmixRuneRecommendation,
    LolmixRuneSlot,
    LolmixRuneStanding,
    LolmixRuneVerdict,
} from "../../api/lolmix-rune-recommendation";
import { formatLolmixPercent } from "./lolmix-display";
import type { LolmixShape } from "./lolmix-evidence";
import {
    lolmixRuneIcon,
    lolmixRuneName,
    lolmixRuneTreeName,
    lolmixShardIcon,
    lolmixShardName,
} from "./lolmix-runes";

// The words the rune card puts around a page: how open the keystone choice is,
// how another keystone's results compare, what kind of page is drawn, and what
// players change against these enemies. Everything here describes what players
// take and how their games went, never that a rune causes a result. Each
// function returns undefined when the server sent nothing (older servers) or
// there is nothing worth a line, and the card then draws nothing.

// A line under the keystone numbers. The tone picks the app's up and down
// win-rate markers; the text says the same in words.
export type LolmixRuneConclusion = {
    tone: "up" | "down" | "none";
    shape?: LolmixShape;
    text: string;
    title: string;
};

// The numbers a comparison rests on, from a page or from the keystone list.
type LolmixRuneGap = { level?: number; draft?: number; total?: number };

export type LolmixRuneKeystoneRow = {
    id: number;
    name: string;
    icon: string | undefined;
    share: number;
    winRate: number | undefined;
    games: number | undefined;
    isDefault: boolean;
    // Set when one of the shown pages uses this keystone.
    pageId: string | undefined;
    tone: LolmixRuneConclusion["tone"];
    // "wins more", "no clear difference", ...; undefined for the default.
    result: string | undefined;
    title: string;
};

// The whole keystone choice, keystones without a page included.
export type LolmixRuneKeystoneField = {
    // Beside the button that opens the list: "no clear difference". Undefined
    // when the choice is clear, when nearly everyone takes one keystone, and
    // when there is a headline.
    verdictLabel: string | undefined;
    verdictText: string | undefined;
    // For the recommended page only; other pages compare themselves with it.
    headline: LolmixRuneConclusion | undefined;
    rows: LolmixRuneKeystoneRow[];
    // Common keystones no tab shows.
    withoutPage: LolmixRuneKeystoneRow[];
};

export type LolmixRunePickShiftView = {
    enemy: string;
    name: string;
    icon: string | undefined;
    // "primary", "secondary", "offense shard"; undefined for keystones. The
    // shares count only the players who take the rune there.
    place: string | undefined;
    from: string;
    to: string;
    title: string;
};

// A keystone without a page is drawn beside the tabs from this share on. Rarer
// ones stay in the list.
export const LOLMIX_KEYSTONE_CHIP_MIN_SHARE = 0.05;
// Options this close to the most-picked one (as a fraction of its share) are
// the real choice in a split or open decision; the server's shape uses the same
// ratio to tell a rival from an also-ran.
export const LOLMIX_RIVAL_RATIO = 0.5;

const VERDICTS: Record<LolmixRuneVerdict, string> = {
    clear: "Every other keystone is either uncommon, or its players win less.",
    // "At least one": another common keystone can still be one whose players
    // win less, and the list says so in its row.
    close: "Results do not separate the most-played keystone from at least one other common one. That is not the same as equal: the gaps are too small, or the games too few, to tell.",
    contested:
        "Players of a less common keystone win clearly more often. Part of that can be who plays it.",
};

const RESULT_TEXT: Record<LolmixRuneStanding, string> = {
    stronger: "wins more",
    weaker: "wins less",
    even: "no clear difference",
    too_few_games: "too few games to tell",
};

export function lolmixStandingTone(
    standing: LolmixRuneStanding | "default" | undefined,
): LolmixRuneConclusion["tone"] {
    if (standing === "stronger") return "up";
    if (standing === "weaker") return "down";
    return "none";
}

export function lolmixKeystoneField(
    recommendation: LolmixRuneRecommendation,
    shownPages: LolmixRunePage[],
    dataset: Dataset | undefined,
): LolmixRuneKeystoneField | undefined {
    const decision = recommendation.keystone_decision;
    // One keystone is no choice.
    if (!decision || decision.options.length < 2) return;
    const nameOf = (option: LolmixRuneKeystoneOption) =>
        lolmixRuneName(option.id, dataset, option.name);
    const isDefault = (option: LolmixRuneKeystoneOption) =>
        option.standing === "default" || option.id === decision.default_id;
    const standard = decision.options.find(isDefault) ?? decision.options[0]!;
    const shownIds = new Set(shownPages.map((page) => page.id));

    const rows = [...decision.options]
        .sort((a, b) => b.share - a.share)
        .map((option): LolmixRuneKeystoneRow => {
            const mine = isDefault(option);
            const standing =
                option.standing === "default" ? undefined : option.standing;
            const result =
                mine || !standing ? undefined : RESULT_TEXT[standing];
            const pageId =
                option.page_id && shownIds.has(option.page_id)
                    ? option.page_id
                    : undefined;
            return {
                id: option.id,
                name: nameOf(option),
                icon: lolmixRuneIcon(option.id, dataset),
                share: option.share,
                winRate: option.wr,
                games: option.n,
                isDefault: mine,
                pageId,
                tone: mine ? "none" : lolmixStandingTone(standing),
                result,
                title: [
                    `${nameOf(option)}: ${shortPercent(option.share)} of players`,
                    result
                        ? `${result} compared with ${nameOf(standard)}`
                        : undefined,
                    pageId ? undefined : "no page of its own",
                ]
                    .filter(Boolean)
                    .join(" · "),
            };
        });
    const drawn = new Set(
        shownPages.map(
            (page) =>
                page.keystone?.id ??
                page.slots.find((slot) => slot.slot === "keystone")?.rune_id,
        ),
    );
    const verdict = decision.verdict && VERDICTS[decision.verdict];
    const headline = keystoneHeadline(
        decision.options,
        standard,
        decision.verdict,
        decision.shape,
        nameOf,
    );
    return {
        verdictLabel:
            decision.verdict === "close" &&
            decision.shape !== "settled" &&
            !headline
                ? RESULT_TEXT.even
                : undefined,
        verdictText: verdict,
        headline,
        rows,
        withoutPage: rows.filter(
            (row) =>
                !drawn.has(row.id) &&
                row.share >= LOLMIX_KEYSTONE_CHIP_MIN_SHARE,
        ),
    };
}

// At most one sentence: a keystone whose players win more, else a choice the
// players are divided on, else a common keystone whose players win less.
function keystoneHeadline(
    options: LolmixRuneKeystoneOption[],
    standard: LolmixRuneKeystoneOption,
    verdict: LolmixRuneVerdict | undefined,
    shape: LolmixShape | undefined,
    nameOf: (option: LolmixRuneKeystoneOption) => string,
): LolmixRuneConclusion | undefined {
    const others = options.filter((option) => option !== standard);
    const divided = shape === "split" || shape === "open" ? shape : undefined;

    // The server does not let a keystone almost nobody takes contest the
    // choice; the list and its tab still say that its players win more.
    const stronger =
        verdict === "clear" || verdict === "close"
            ? []
            : others.filter((option) => option.standing === "stronger");
    if (stronger.length > 0) {
        const lead = [...stronger].sort(
            (a, b) => (b.total ?? 0) - (a.total ?? 0),
        );
        const several = lead.length > 1;
        const mine = lead[0]!.wr;
        const usual = standard.wr;
        // The tab already says who; the line adds by how much. The standing
        // also weighs the shift against these enemies, so the plain win rates
        // are left out in the rare case that they point the other way.
        const numbers =
            !several &&
            mine !== undefined &&
            usual !== undefined &&
            mine > usual
                ? `: ${formatLolmixPercent(mine)} against ${formatLolmixPercent(usual)}`
                : "";
        return {
            tone: "up",
            shape: divided,
            text: `${joinNames(lead.map(nameOf))} ${several ? "are" : "is"} less common, but ${several ? "their" : "its"} players win more${numbers}`,
            title: [
                ...lead.map((option) =>
                    standardComparison(
                        option,
                        nameOf(standard),
                        several ? nameOf(option) : undefined,
                    ),
                ),
                VERDICTS.contested,
            ].join(" "),
        };
    }

    const weakCommon = others.filter(
        (option) => option.tag === "popular_weaker",
    );
    if (divided) {
        const top = Math.max(...options.map((option) => option.share));
        const rivals = others.filter(
            (option) =>
                option.share >= LOLMIX_RIVAL_RATIO * top &&
                (option.standing === "even" ||
                    option.standing === "too_few_games"),
        );
        if (rivals.length > 0) {
            const tooFew = rivals.every(
                (option) => option.standing === "too_few_games",
            );
            const names = joinNames([standard, ...rivals].map(nameOf));
            return {
                tone: "none",
                shape: divided,
                text: tooFew
                    ? `Too few games to compare ${names}`
                    : `Results do not separate ${names}`,
                title: VERDICTS.close,
            };
        }
    }
    const weak = weakCommon[0];
    if (weak) {
        return {
            tone: "down",
            shape: divided,
            text: `${shortPercent(weak.share)} of players take ${nameOf(weak)}, and they win less`,
            title: standardComparison(weak, nameOf(standard)),
        };
    }
    return;
}

/** How this page's keystone compares with the recommended page's. */
export function lolmixStandingConclusion(
    standing: LolmixRuneStanding | undefined,
    advantage: LolmixRuneGap | undefined,
    versus: string,
): LolmixRuneConclusion | undefined {
    if (!standing) return;
    const text: Record<LolmixRuneStanding, string> = {
        stronger: `Its players win more than ${versus} players`,
        weaker: `Its players win less than ${versus} players`,
        even: `Results do not separate it from ${versus}`,
        too_few_games: `Too few games to compare it with ${versus}`,
    };
    return {
        tone: lolmixStandingTone(standing),
        text: text[standing],
        title: lolmixAdvantageTitle(advantage, versus),
    };
}

// The numbers behind a comparison. `level` is the full gap; the server counts
// half of it, and adds how the gap moves against these enemies. `subject` is
// whose gap it is, for a sentence about more than one keystone.
export function lolmixAdvantageTitle(
    advantage: LolmixRuneGap | undefined,
    versus: string,
    subject?: string,
) {
    const start = subject
        ? `${subject} compared with ${versus}`
        : `Compared with ${versus}`;
    if (advantage?.level === undefined && advantage?.total === undefined)
        return start;
    const parts = [
        advantage.level === undefined
            ? undefined
            : `win-rate gap over all games ${points(advantage.level)}, of which half counts because part of it is who plays it`,
        // Exactly zero while no enemy is known, and often too small to print.
        advantage.draft === undefined || points(advantage.draft) === NO_POINTS
            ? undefined
            : `shift against these enemies ${points(advantage.draft)}`,
        advantage.total === undefined
            ? undefined
            : `together ${points(advantage.total)}`,
    ].filter(Boolean);
    return `${start}: ${parts.join("; ")}.`;
}

function standardComparison(
    option: LolmixRuneKeystoneOption,
    versus: string,
    subject?: string,
) {
    return lolmixAdvantageTitle(
        { level: option.level, draft: option.draft, total: option.total },
        versus,
        subject,
    );
}

/** What the drawn page is, in one sentence. */
export function lolmixPageBasisText(
    basis: LolmixRunePageBasis | undefined,
    page: {
        keystone: string;
        secondaryTree: string;
        treeAlternative: boolean;
        slots: LolmixRuneSlot[];
    },
) {
    switch (basis) {
        case "most_picked_per_slot":
            return "The most-picked rune of each row. Lolalytics does not count whole pages";
        case "derived":
            return page.treeAlternative
                ? `The same keystone with ${page.secondaryTree} second, filled with that tree's popular runes`
                : `Put together for ${page.keystone} from each row's popular runes, counted over all keystones`;
        case "lolalytics_highest_win": {
            const rare = page.slots.filter(
                (slot) => slot.slot !== "keystone" && slot.top_option === false,
            ).length;
            const start = "Lolalytics' highest-win page";
            if (rare === 0) return start;
            return `${start}: ${rare} of its ${page.slots.length - 1} smaller runes ${rare === 1 ? "is" : "are"} not the usual pick of the row`;
        }
        default:
            return undefined;
    }
}

/** Share of the keystone's players on the page's secondary tree. */
export function lolmixSecondaryShare(
    page: LolmixRunePage,
    keystone: string,
    dataset: Dataset | undefined,
) {
    const coverage = page.coverage;
    const share = coverage?.secondary_tree_share_est;
    if (!coverage || coverage.wide || share === undefined) return;
    const range =
        shortPercent(coverage.low) === shortPercent(coverage.high)
            ? ""
            : ` (between ${shortPercent(coverage.low)} and ${shortPercent(coverage.high)})`;
    return {
        text: shortPercent(share),
        title: `About ${shortPercent(share)} of ${keystone} players take ${lolmixRuneTreeName(page.secondary_tree_id, dataset)} as their second tree${range}`,
    };
}

export function lolmixPickShiftViews(
    shifts: LolmixRunePickShift[] | undefined,
    enemies: LolmixResponseEnemy[],
    dataset: Dataset | undefined,
): LolmixRunePickShiftView[] {
    return (shifts ?? []).flatMap((shift) => {
        const enemy = enemies.find(
            (candidate) => candidate.slot === shift.enemy_slot,
        )?.champion_name;
        // Without the enemy the line would not say what it is about.
        if (!enemy) return [];
        const shard = /^shard_(\w+)$/.exec(shift.section)?.[1];
        const name = shard
            ? lolmixShardName(shift.rune_id)
            : lolmixRuneName(shift.rune_id, dataset, shift.name);
        const [place, taken] = shiftPlace(shift.section, shard);
        const from = shortPercent(shift.share);
        const to = shortPercent(shift.matchup_share);
        return [
            {
                enemy,
                name,
                icon: shard
                    ? lolmixShardIcon(shift.rune_id)
                    : lolmixRuneIcon(shift.rune_id, dataset),
                place,
                from,
                to,
                title: `Against ${enemy}, ${to} of players take ${name}${taken}; in the champion's other games ${from} do. This is what players do, not a sign that it wins more.`,
            },
        ];
    });
}

// Where a shifted rune is taken: beside its name, and within a sentence.
function shiftPlace(
    section: string,
    shard: string | undefined,
): [string | undefined, string] {
    if (shard) return [`${shard} shard`, ` as their ${shard} shard`];
    if (section === "primary" || section === "secondary")
        return [section, ` in their ${section} tree`];
    return [undefined, ""];
}

export function shortPercent(value: number) {
    if (value > 0 && value < 0.01) return "<1%";
    return `${Math.round(value * 100)}%`;
}

const NO_POINTS = "0.0 points";

// A value that rounds to nothing has no sign.
function points(value: number) {
    const text = `${Math.abs(value * 100).toFixed(1)} points`;
    if (text === NO_POINTS) return text;
    return `${value > 0 ? "+" : "-"}${text}`;
}

function joinNames(names: string[]) {
    if (names.length < 2) return names[0] ?? "";
    return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

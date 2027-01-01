import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type {
    LolmixAnalyzeResponse,
    LolmixResponseEnemy,
} from "../../api/lolmix-api";
import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinMatchup,
    LolmixWinPickReason,
    LolmixWinRow,
    LolmixWinTable,
    LolmixWinTableRow,
    LolmixWinTables,
    LolmixWinView,
} from "../../api/lolmix-win-tables";
import {
    formatLolmixCompactCount,
    formatLolmixCount,
    formatLolmixMinPickRate,
    lolmixLaneLabel,
    lolmixScoreClass,
} from "./lolmix-display";
import {
    LOLMIX_SHARD_ROWS,
    lolmixRuneIcon,
    lolmixRuneName,
    lolmixRuneTreeColor,
    lolmixRuneTreeIcon,
    lolmixRuneTreeName,
    lolmixRuneTreeRows,
    lolmixShardIcon,
    lolmixShardName,
} from "./lolmix-runes";

// Everything the win-rate panel draws, derived from the `win_tables` block and
// the dataset. The components only draw what these functions return.
//
// The rules, in one place:
//  - A difference is shown in win-rate points with its sign ("+4.1", "−0.5")
//    and its 95% margin ("±0.2"). It gets the app's up or down colour only
//    when it is outside its margin; inside, it stays neutral.
//  - Games and share go with every difference, at every size.
//  - Rows keep the server's order (highest difference first). Rows under the
//    cutoff, which is a number of games and a pick rate, are marked
//    `underCutoff`; three or more of them fold behind one control (`tail`).
//  - The words are fixed: "wins most", "tied", "most picked", "low sample",
//    "under 1%", "bought when ahead". They say what the pages show, never that
//    an option is why games were won.

// --- numbers -----------------------------------------------------------------

const MINUS = "−";

export type LolmixWinDirection = "up" | "down" | "flat";

// A win-rate difference or shift, ready to draw.
export type LolmixWinNumber = {
    // The fraction as sent (0.0413).
    value: number;
    // "+4.1", "−0.5"; "0.0" when it rounds to nothing.
    text: string;
    direction: LolmixWinDirection;
    // "±0.2", "±<0.1"; undefined when the server sent no margin.
    marginText: string | undefined;
    margin: number | undefined;
    // Outside its margin. False without a margin.
    clear: boolean;
};

/** Win-rate points with a sign: 0.0413 is "+4.1". */
export function formatLolmixWinPoints(fraction: number) {
    const points = Math.abs(fraction * 100).toFixed(1);
    if (points === "0.0") return points;
    return `${fraction > 0 ? "+" : MINUS}${points}`;
}

/** Two decimals, for titles: "+4.13". */
export function formatLolmixWinPointsExact(fraction: number) {
    const points = Math.abs(fraction * 100).toFixed(2);
    if (points === "0.00") return points;
    return `${fraction > 0 ? "+" : MINUS}${points}`;
}

/** The 95% margin of a difference: "±0.2". */
export function formatLolmixWinMargin(fraction: number | undefined) {
    if (fraction === undefined) return;
    const points = Math.abs(fraction * 100);
    return points < 0.05 ? "±<0.1" : `±${points.toFixed(1)}`;
}

/** A win rate: "53.4%". */
export function formatLolmixWinRate(fraction: number) {
    return `${(fraction * 100).toFixed(1)}%`;
}

/** Games, short: "198k", "1.1m", "308". */
export function formatLolmixWinGames(games: number) {
    return formatLolmixCompactCount(games);
}

/** A share of the table's games: "88%", "9.4%", "<0.1%". */
export function formatLolmixWinShare(fraction: number | undefined) {
    if (fraction === undefined) return;
    const percent = fraction * 100;
    if (percent >= 9.95) return `${Math.round(percent)}%`;
    if (percent < 0.05) return "<0.1%";
    return `${percent.toFixed(1)}%`;
}

export function lolmixWinNumber(
    value: number,
    margin: number | undefined,
): LolmixWinNumber {
    const text = formatLolmixWinPoints(value);
    return {
        value,
        text,
        direction: text === "0.0" ? "flat" : value > 0 ? "up" : "down",
        marginText: formatLolmixWinMargin(margin),
        margin,
        clear: margin !== undefined && Math.abs(value) > margin,
    };
}

/**
 * The text colour of a difference: the app's win-rate scale when the number is
 * outside its margin, neutral otherwise. The sign is always in the text.
 */
export function lolmixWinNumberClass(number: LolmixWinNumber) {
    if (!number.clear || number.direction === "flat") return "text-neutral-300";
    return lolmixScoreClass(number.value);
}

// --- words -------------------------------------------------------------------

export const LOLMIX_WIN_DEFAULT_FLOOR = 2000;

export const LOLMIX_WIN_DECISION_LABEL: Record<LolmixWinDecision, string> = {
    keystone: "Keystone",
    primary_1: "Primary row 1",
    primary_2: "Primary row 2",
    primary_3: "Primary row 3",
    secondary_tree: "Secondary tree",
    secondary: "Secondary runes",
    shard_1: "Offense shard",
    shard_2: "Flex shard",
    shard_3: "Defense shard",
    summoners: "Summoners",
    starter: "Starter",
    support_item: "Support item",
    boots: "Boots",
    item_1: "First item",
    item_2: "Second item",
    item_3: "Third item",
    item_4: "Fourth item",
    skill_order: "Skill order",
    skill_start: "First levels",
};

// Where a pick stands among the rows it was chosen from.
export type LolmixWinPickPlace = {
    // No row it is tied with has a higher difference.
    highest: boolean;
    // No row of the table has more games.
    mostPicked: boolean;
};

// The two floors of a table. A row under either one is under the cutoff: it is
// never top or tied, and the pick only when no option is above both.
export type LolmixWinFloors = {
    // Rows with fewer games are low sample.
    floor: number;
    // Rows with a smaller share of the table's games are rarely picked; 0 is off.
    minShare: number;
};

/** "2,000 games and a 1% pick rate": what a row needs to be compared. */
export function lolmixWinCutoffText(
    { floor, minShare }: LolmixWinFloors,
    word: "and" | "or",
) {
    const games = `${formatLolmixCount(floor)} games`;
    return minShare > 0
        ? `${games} ${word} a ${formatLolmixMinPickRate(minShare)} pick rate`
        : games;
}

export function isLolmixWinUnderCutoff(
    row: Pick<LolmixWinRow, "low_sample" | "low_share">,
) {
    return row.low_sample || row.low_share;
}

/** The share of a row, never at or above the pick rate it is under. */
export function lolmixWinRowShare(
    row: Pick<LolmixWinRow, "share" | "low_share">,
    { minShare }: LolmixWinFloors,
) {
    const text = formatLolmixWinShare(row.share);
    // 4.996% would read "5.0%" beside "under 5%".
    return row.low_share && text === formatLolmixWinShare(minShare)
        ? `<${formatLolmixMinPickRate(minShare)}`
        : text;
}

/** Which floor a row is under, in a word or two. Few games matter more. */
export function lolmixWinCutoffLabel(
    row: Pick<LolmixWinRow, "low_sample" | "low_share">,
    { minShare }: LolmixWinFloors,
) {
    if (row.low_sample) return "low sample";
    return row.low_share
        ? `under ${formatLolmixMinPickRate(minShare)}`
        : undefined;
}

/**
 * Why a build takes its pick, as a tag and as a sentence. A tied pick says
 * whether it also has the highest difference: "wins most · tied" is another
 * finding than a row taken over a higher one for its games.
 */
export function lolmixWinPickReason(
    reason: LolmixWinPickReason | undefined,
    floors: LolmixWinFloors,
    place: LolmixWinPickPlace,
) {
    const enough = lolmixWinCutoffText(floors, "and");
    switch (reason) {
        case "wins_most":
            return {
                label: "wins most",
                text: `A clear gap: the highest difference among the options with at least ${enough}, and its gap to every other one is outside the margin of that gap.`,
            };
        case "wins_most_tied":
            return {
                label: "wins most · tied",
                text: `The highest difference among the options with at least ${enough}, but others are tied with it: the page cannot tell them apart.`,
            };
        case "tied_most_games":
            return place.highest
                ? {
                      label: "wins most · tied",
                      text: `The highest difference among the options with at least ${enough}, but others are tied with it: the page cannot tell them apart. Of the tied rows that no other clearly beats, it has the most games.`,
                  }
                : {
                      label: place.mostPicked
                          ? "tied · most picked"
                          : "tied · more games",
                      text: "Tied: the page cannot tell it from the option above the cutoff with the highest difference. Of the tied rows that no other clearly beats, it has the most games.",
                  };
        case "only_option":
            return {
                label: "only option above the cutoff",
                text: `The only option with at least ${enough}.`,
            };
        case "no_row_above_floor":
            return {
                label: "under the cutoff · most picked",
                text: `No option has at least ${enough}, so none is compared. This is the most picked one.`,
            };
        case "chosen":
            return {
                label: "your pick",
                text: "You chose this item, and the build follows it.",
            };
        default:
            return { label: "in the build", text: "The build takes this row." };
    }
}

/**
 * The tag of a table's own pick. It does not say that a build takes the row: a
 * table is also opened to compare with, or without any build. The table behind
 * a step adds that (lolmixWinTableOfStep). The most picked row of a table
 * without one row above the cutoff is no finding, so it gets the low-sample tag.
 */
function pickTag(
    reason: LolmixWinPickReason | undefined,
    floors: LolmixWinFloors,
    place: LolmixWinPickPlace,
): LolmixWinTag {
    const words = lolmixWinPickReason(reason, floors, place);
    return {
        kind: reason === "no_row_above_floor" ? "low-sample" : "pick",
        label: words.label,
        title: words.text,
    };
}

const MOST_PICKED_TAG: LolmixWinTag = {
    kind: "most-picked",
    label: "most picked",
    title: "The option of this table with the most games.",
};

const MARK_TEXT: Record<string, { label: string; title: string }> = {
    snowball: {
        label: "bought when ahead",
        title: "An item mostly bought in games that are already being won, so its win rate says little about the item.",
    },
    support_quest: {
        label: "quest item",
        title: "A support quest item, not an item of this slot.",
    },
    boots: { label: "boots", title: "Boots, not an item of this slot." },
    unplayed: { label: "not played", title: "Nobody took this option." },
};

export type LolmixWinTagKind =
    | "pick"
    | "tied"
    | "most-picked"
    | "low-sample"
    | "mark";

export type LolmixWinTag = {
    kind: LolmixWinTagKind;
    label: string;
    title: string;
};

export function lolmixWinMarkTag(
    mark: string,
    decision: LolmixWinDecision,
): LolmixWinTag {
    if (mark === "pseudo") {
        return decision === "support_item"
            ? {
                  kind: "mark",
                  label: "no quest item",
                  title: "Games without a quest item, shown for comparison.",
              }
            : {
                  kind: "mark",
                  label: "no finished boots",
                  title: "Games without finished boots, shown for comparison.",
              };
    }
    const known = MARK_TEXT[mark];
    return {
        kind: "mark",
        label: known?.label ?? mark.replace(/_/g, " "),
        title: known?.title ?? "Shown for comparison; not an option here.",
    };
}

function isUnplayed(row: Pick<LolmixWinRow, "marks">) {
    return row.marks.includes("unplayed");
}

function isTied(table: LolmixWinTable, key: string) {
    if (table.close.length === 0) return false;
    return table.close.includes(key) || table.top === key;
}

function pickPlace(table: LolmixWinTable): LolmixWinPickPlace {
    return {
        highest: table.pick !== undefined && table.pick === table.top,
        mostPicked:
            table.pick !== undefined && table.pick === table.most_picked,
    };
}

function rowTags(
    table: LolmixWinTable,
    row: LolmixWinRow,
    floors: LolmixWinFloors,
): LolmixWinTag[] {
    const tags: LolmixWinTag[] = [];
    const picked = table.pick === row.key;
    if (picked) {
        const tag = pickTag(table.pick_reason, floors, pickPlace(table));
        tags.push(tag);
        // Its tag says all there is: under the cutoff, and the most picked.
        if (table.pick_reason === "no_row_above_floor") return tags;
    }
    // The pick's own tag already says "tied".
    if (
        isTied(table, row.key) &&
        !(
            picked &&
            (table.pick_reason === "wins_most_tied" ||
                table.pick_reason === "tied_most_games")
        )
    ) {
        tags.push({
            kind: "tied",
            label: "tied",
            title:
                table.top === row.key
                    ? "The highest difference among the options above the cutoff, but the page cannot tell it from the other tied rows."
                    : "The page cannot tell this row from the option above the cutoff with the highest difference: the gap between them is inside its margin.",
        });
    }
    if (
        table.most_picked === row.key &&
        !tags.some((tag) => tag.label.includes("most picked"))
    ) {
        tags.push(MOST_PICKED_TAG);
    }
    const cutoffLabel = lolmixWinCutoffLabel(row, floors);
    if (cutoffLabel) {
        tags.push({
            kind: "low-sample",
            label: cutoffLabel,
            title: row.low_sample
                ? `Under ${formatLolmixCount(floors.floor)} games: the margin is wide.`
                : `Picked in ${cutoffLabel} of these games, the minimum pick rate these tables were made with.`,
        });
    }
    for (const mark of row.marks)
        tags.push(lolmixWinMarkTag(mark, table.decision));
    return tags;
}

// --- names and icons ---------------------------------------------------------

const DDRAGON_CDN = "https://ddragon.leagueoflegends.com/cdn";
const NO_BOOTS_ITEM_ID = 9999;

type SkillSlot = "Q" | "W" | "E" | "R";

export type LolmixWinIcon =
    | {
          kind: "rune" | "tree" | "shard" | "spell";
          id: number;
          name: string;
          src: string | undefined;
      }
    | {
          kind: "item";
          id: number;
          name: string;
          src: string | undefined;
          // 2 for two Health Potions in a starter.
          count: number;
      }
    | { kind: "skill"; slot: SkillSlot; name: string; level?: number };

// What every model here needs besides the block.
export type LolmixWinContext = LolmixWinFloors & {
    dataset: Dataset | undefined;
    enemies: readonly LolmixResponseEnemy[];
    championName: string;
};

export function lolmixWinContext(
    data: Pick<
        LolmixAnalyzeResponse,
        "enemies" | "champion_name" | "win_tables"
    >,
    dataset: Dataset | undefined,
): LolmixWinContext {
    return {
        dataset,
        enemies: data.enemies,
        championName: data.champion_name,
        floor: data.win_tables?.low_sample_games ?? LOLMIX_WIN_DEFAULT_FLOOR,
        minShare: data.win_tables?.min_share ?? 0,
    };
}

type IconKind = "rune" | "tree" | "shard" | "item" | "spell" | "skill";

function iconKind(decision: LolmixWinDecision): IconKind {
    switch (decision) {
        case "keystone":
        case "primary_1":
        case "primary_2":
        case "primary_3":
        case "secondary":
            return "rune";
        case "secondary_tree":
            return "tree";
        case "shard_1":
        case "shard_2":
        case "shard_3":
            return "shard";
        case "summoners":
            return "spell";
        case "skill_order":
        case "skill_start":
            return "skill";
        default:
            return "item";
    }
}

function itemName(id: number, ctx: LolmixWinContext) {
    const known = ctx.dataset?.itemData[id]?.name;
    if (known) return known;
    if (id === NO_BOOTS_ITEM_ID) return "No boots";
    if (id === 0) return "No quest item";
    return `Item ${id}`;
}

function itemIcon(id: number, ctx: LolmixWinContext) {
    const dataset = ctx.dataset;
    return dataset?.itemData[id]
        ? `${DDRAGON_CDN}/${dataset.version}/img/item/${id}.png`
        : undefined;
}

/** One rune, tree, shard, item or spell by id. */
export function lolmixWinIcon(
    kind: Exclude<IconKind, "skill">,
    id: number,
    ctx: LolmixWinContext,
): LolmixWinIcon {
    const dataset = ctx.dataset;
    switch (kind) {
        case "rune":
            return {
                kind,
                id,
                name: lolmixRuneName(id, dataset),
                src: lolmixRuneIcon(id, dataset),
            };
        case "tree":
            return {
                kind,
                id,
                name: lolmixRuneTreeName(id, dataset),
                src: lolmixRuneTreeIcon(id, dataset),
            };
        case "shard":
            return {
                kind,
                id,
                name: lolmixShardName(id),
                src: lolmixShardIcon(id),
            };
        case "spell": {
            const spell = dataset?.summonerSpellData[id];
            return {
                kind,
                id,
                name: spell?.name ?? `Spell ${id}`,
                src:
                    spell && dataset
                        ? `${DDRAGON_CDN}/${dataset.version}/img/spell/${spell.id}.png`
                        : undefined,
            };
        }
        case "item":
            return {
                kind,
                id,
                name: itemName(id, ctx),
                src: itemIcon(id, ctx),
                count: 1,
            };
    }
}

function skillSlots(key: string) {
    return [...key].filter(
        (letter): letter is SkillSlot =>
            letter === "Q" ||
            letter === "W" ||
            letter === "E" ||
            letter === "R",
    );
}

/** Name and icons of a row: several for starters, spell pairs and skills. */
export function lolmixWinRowIdentity(
    decision: LolmixWinDecision,
    row: Pick<LolmixWinRow, "key" | "ids">,
    ctx: LolmixWinContext,
): { name: string; icons: LolmixWinIcon[] } {
    const kind = iconKind(decision);
    if (kind === "skill") {
        const slots = skillSlots(row.key);
        const ordered = decision === "skill_order";
        return {
            name: slots.join(ordered ? " › " : " "),
            icons: slots.map((slot, index) => ({
                kind: "skill",
                slot,
                name: ordered ? slot : `Level ${index + 1}: ${slot}`,
                level: ordered ? undefined : index + 1,
            })),
        };
    }
    if (kind === "item") {
        const counts = new Map<number, number>();
        for (const id of row.ids) counts.set(id, (counts.get(id) ?? 0) + 1);
        const icons = [...counts].map(([id, count]) => ({
            ...lolmixWinIcon("item", id, ctx),
            count,
        }));
        return {
            name: icons
                .map((icon) =>
                    "count" in icon && icon.count > 1
                        ? `${icon.name} ×${icon.count}`
                        : icon.name,
                )
                .join(" + "),
            icons,
        };
    }
    const icons = row.ids.map((id) => lolmixWinIcon(kind, id, ctx));
    return { name: icons.map((icon) => icon.name).join(" + "), icons };
}

// --- views -------------------------------------------------------------------

export function lolmixWinView(block: LolmixWinTables, key: string) {
    return block.views.find((view) => view.key === key);
}

export function lolmixWinViewTable(
    view: LolmixWinView | undefined,
    decision: LolmixWinDecision,
) {
    return view?.tables.find((table) => table.decision === decision);
}

/**
 * The games a view's numbers are from: "all Shaco games", "Arcane Comet
 * games", "after Blackfire Torch, all keystones".
 */
export function lolmixWinViewLabel(view: LolmixWinView, ctx: LolmixWinContext) {
    if (view.kind === "keystone") {
        return `${lolmixRuneName(view.keystone_id, ctx.dataset)} games`;
    }
    if (view.kind === "first_item") {
        return `after ${itemName(view.item_id, ctx)}, all keystones`;
    }
    return `all ${ctx.championName} games`;
}

/** What a table's differences are measured against. */
export function lolmixWinBaselineText(
    table: Pick<LolmixWinTable, "baseline" | "baseline_wr"> &
        Partial<Pick<LolmixWinTable, "decision" | "tree_id">>,
    view: LolmixWinView,
    ctx: LolmixWinContext,
) {
    const rate =
        table.baseline_wr === undefined
            ? ""
            : ` (${formatLolmixWinRate(table.baseline_wr)})`;
    if (table.baseline === "slot") {
        if (table.decision === "secondary" && table.tree_id !== undefined) {
            return `against games with ${lolmixRuneTreeName(table.tree_id, ctx.dataset)} secondary${rate}`;
        }
        return `against the games in this table${rate}`;
    }
    if (view.kind === "keystone") {
        return `against ${lolmixRuneName(view.keystone_id, ctx.dataset)} games${rate}`;
    }
    if (view.kind === "first_item") {
        return `against games with ${itemName(view.item_id, ctx)} first${rate}`;
    }
    return `against all ${ctx.championName} games${rate}`;
}

// --- axis --------------------------------------------------------------------

// The common axis of one table, in fractions of its width.
export type LolmixWinAxis = {
    // The domain, as win-rate fractions.
    min: number;
    max: number;
    // Where zero sits, 0 to 1.
    zero: number;
    // The labels of the two ends. An end that zero sits close to has none:
    // on a short axis its label would run into the "0".
    minText: string | undefined;
    maxText: string | undefined;
};

export type LolmixWinAxisMark = {
    // The dot, 0 to 1, clamped to the axis.
    at: number;
    // The whisker (difference ± margin), clamped.
    from: number;
    to: number;
    // The difference itself lies beyond that end of the axis.
    beyond: "low" | "high" | undefined;
};

// The axis never shrinks below half a point either side of zero, so a table
// of near-equal rows does not look like a spread.
export const LOLMIX_WIN_AXIS_MIN_REACH = 0.005;
const AXIS_PADDING = 0.06;
const AXIS_LABEL_CLEARANCE = 0.34;

/**
 * The domain every row of a table is drawn on: the rows that count
 * (`scale: true`) with their margins, and zero. Rows that do not count (low
 * sample, marked) are clamped to it, so a row of 80 games cannot squeeze the
 * rest into a few pixels.
 */
export function lolmixWinAxis(
    rows: readonly { diff: number; margin?: number; scale: boolean }[],
): LolmixWinAxis {
    const counted = rows.some((row) => row.scale)
        ? rows.filter((row) => row.scale)
        : rows;
    let min = -LOLMIX_WIN_AXIS_MIN_REACH;
    let max = LOLMIX_WIN_AXIS_MIN_REACH;
    for (const row of counted) {
        min = Math.min(min, row.diff - (row.margin ?? 0));
        max = Math.max(max, row.diff + (row.margin ?? 0));
    }
    const pad = (max - min) * AXIS_PADDING;
    min -= pad;
    max += pad;
    const zero = (0 - min) / (max - min);
    return {
        min,
        max,
        zero,
        minText:
            zero < AXIS_LABEL_CLEARANCE
                ? undefined
                : formatLolmixWinPoints(min),
        maxText:
            zero > 1 - AXIS_LABEL_CLEARANCE
                ? undefined
                : formatLolmixWinPoints(max),
    };
}

export function lolmixWinAxisMark(
    axis: LolmixWinAxis,
    diff: number,
    margin: number | undefined,
): LolmixWinAxisMark {
    const place = (value: number) =>
        Math.min(1, Math.max(0, (value - axis.min) / (axis.max - axis.min)));
    return {
        at: place(diff),
        from: place(diff - (margin ?? 0)),
        to: place(diff + (margin ?? 0)),
        beyond: diff < axis.min ? "low" : diff > axis.max ? "high" : undefined,
    };
}

// --- strip -------------------------------------------------------------------

// A whole table in one small line, for a place that shows only its pick: a
// tick per option on the table's axis, taller with more games. It answers
// "how do the options of this decision lie" without opening the table; the
// numbers are in the table.
export type LolmixWinStrip = {
    // Where zero sits, 0 to 1.
    zero: number;
    ticks: { key: string; at: number; height: number; picked: boolean }[];
    // The pick's margin.
    from: number;
    to: number;
};

const STRIP_MIN_HEIGHT = 0.3;

/**
 * The strip of a table: the options above the cutoff (all options when none
 * is), and the pick. Undefined when there is nothing to compare it with.
 */
export function lolmixWinStrip(
    table: LolmixWinTable,
    pickKey: string,
    // Rows that are no option here: items the build already has.
    without: ReadonlySet<string> = new Set(),
): LolmixWinStrip | undefined {
    const options = table.rows.filter(
        (row) => row.marks.length === 0 && !without.has(row.key),
    );
    const enough = options.some((row) => !isLolmixWinUnderCutoff(row));
    const rows = options.filter(
        (row) => !enough || !isLolmixWinUnderCutoff(row) || row.key === pickKey,
    );
    const pick = rows.find((row) => row.key === pickKey);
    if (!pick || rows.length < 2) return;
    const axis = lolmixWinAxis(
        rows.map((row) => ({
            diff: row.diff,
            margin: row.key === pickKey ? row.margin : undefined,
            scale: true,
        })),
    );
    const most = Math.max(...rows.map((row) => row.n));
    const { from, to } = lolmixWinAxisMark(axis, pick.diff, pick.margin);
    return {
        zero: axis.zero,
        ticks: rows.map((row) => ({
            key: row.key,
            at: lolmixWinAxisMark(axis, row.diff, undefined).at,
            // The square root keeps an option of 2% visible beside one of 80%.
            height: Math.max(
                STRIP_MIN_HEIGHT,
                most > 0 ? Math.sqrt(row.n / most) : 0,
            ),
            picked: row.key === pickKey,
        })),
        from,
        to,
    };
}

/**
 * The strip as one CSS background, so it costs one element. The pick and its
 * margin are in the element's text colour.
 */
export function lolmixWinStripBackground(strip: LolmixWinStrip) {
    const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
    const layer = (color: string, at: number, width: string, height: string) =>
        `linear-gradient(${color}, ${color}) ${percent(at)} 100% / ${width} ${height} no-repeat`;
    const span = strip.to - strip.from;
    const ticks = (picked: boolean) =>
        strip.ticks
            .filter((tick) => tick.picked === picked)
            .map((tick) =>
                layer(
                    picked ? "currentColor" : "#8a8a8a",
                    tick.at,
                    picked ? "3px" : "2px",
                    percent(tick.height),
                ),
            );
    return [
        ...ticks(true),
        // A background's position is relative to the room it leaves free.
        layer(
            "currentColor",
            span >= 1 ? 0 : strip.from / (1 - span),
            percent(span),
            "1px",
        ),
        ...ticks(false),
        layer("#525252", strip.zero, "1px", "100%"),
        layer("#404040", 0, "100%", "1px"),
    ].join(", ");
}

// --- against this lobby ------------------------------------------------------

// How a row's difference moves against one enemy, compared with the
// champion's other games.
export type LolmixWinShift = {
    slot: string;
    enemy: string;
    shift: LolmixWinNumber;
    games: number | undefined;
    gamesText: string | undefined;
    lowSample: boolean;
    notable: boolean;
    title: string;
};

export type LolmixWinLobby = {
    // One entry per enemy with enough games of the row, in the response's
    // enemy order.
    enemies: LolmixWinShift[];
    // The plain average of the shifts.
    average:
        | (LolmixWinNumber & { enemies: number | undefined; notable: boolean })
        | undefined;
    // The few characters a row shows; undefined when nothing is notable.
    mark:
        | {
              direction: "up" | "down";
              // "+0.7"
              text: string;
              // "lobby", "vs Darius"
              label: string;
              // Further notable enemies the mark does not name.
              more: number;
          }
        | undefined;
    // Every number, one line each.
    title: string;
};

export function lolmixWinEnemyName(
    entry: Pick<LolmixWinMatchup, "slot" | "champion_id">,
    ctx: LolmixWinContext,
) {
    const responseEnemy =
        ctx.enemies.find(
            (enemy) =>
                entry.champion_id !== undefined &&
                enemy.champion_id === entry.champion_id,
        ) ?? ctx.enemies.find((enemy) => enemy.slot === entry.slot);
    const id = entry.champion_id ?? responseEnemy?.champion_id;
    return (
        responseEnemy?.champion_name ??
        (id !== undefined
            ? ctx.dataset?.championData[String(id)]?.name
            : undefined) ??
        lolmixLaneLabel(entry.slot)
    );
}

export function lolmixWinExact(value: number, margin: number | undefined) {
    const points = formatLolmixWinPointsExact(value);
    return margin === undefined
        ? points
        : `${points} ±${(margin * 100).toFixed(2)}`;
}

export function lolmixWinLobby(
    row: Pick<LolmixWinTableRow, "vs" | "lobby">,
    ctx: LolmixWinContext,
): LolmixWinLobby | undefined {
    if (row.vs.length === 0 && !row.lobby) return;
    const order = new Map(
        ctx.enemies.map((enemy, index) => [enemy.slot, index] as const),
    );
    const enemies = row.vs
        .map((entry): LolmixWinShift => {
            const enemy = lolmixWinEnemyName(entry, ctx);
            return {
                slot: entry.slot,
                enemy,
                shift: lolmixWinNumber(entry.shift, entry.margin),
                games: entry.n,
                gamesText:
                    entry.n === undefined
                        ? undefined
                        : formatLolmixWinGames(entry.n),
                lowSample: entry.low_sample,
                notable: entry.notable,
                title: [
                    `vs ${enemy}: ${lolmixWinExact(entry.shift, entry.margin)} points compared with the other games`,
                    entry.n === undefined
                        ? undefined
                        : `${formatLolmixCount(entry.n)} games`,
                    entry.low_sample ? "low sample" : undefined,
                    entry.notable ? "outside its margin" : undefined,
                ]
                    .filter(Boolean)
                    .join(" · "),
            };
        })
        .sort(
            (left, right) =>
                (order.get(left.slot) ?? 99) - (order.get(right.slot) ?? 99),
        );
    const average = row.lobby
        ? {
              ...lolmixWinNumber(row.lobby.shift, row.lobby.margin),
              enemies: row.lobby.enemies,
              notable: row.lobby.notable,
          }
        : undefined;

    const notable = enemies
        .filter(
            (entry): entry is LolmixWinShift & { shift: { value: number } } =>
                entry.notable && entry.shift.direction !== "flat",
        )
        .sort(
            (left, right) =>
                Math.abs(right.shift.value) - Math.abs(left.shift.value),
        );
    let mark: LolmixWinLobby["mark"];
    if (average?.notable && average.direction !== "flat") {
        mark = {
            direction: average.direction,
            text: average.text,
            label: "lobby",
            more: 0,
        };
    } else if (notable[0] && notable[0].shift.direction !== "flat") {
        mark = {
            direction: notable[0].shift.direction,
            text: notable[0].shift.text,
            label: `vs ${notable[0].enemy}`,
            more: notable.length - 1,
        };
    }

    const lines = [
        `Against this lobby, compared with ${ctx.championName}'s other games:`,
        ...enemies.map((entry) => entry.title),
    ];
    if (row.lobby) {
        lines.push(
            `Average over ${row.lobby.enemies ?? enemies.length} enemies: ${lolmixWinExact(row.lobby.shift, row.lobby.margin)}${row.lobby.notable ? " · outside its margin" : ""}`,
        );
    }
    return { enemies, average, mark, title: lines.join("\n") };
}

// --- one table ---------------------------------------------------------------

export type LolmixWinRowModel = {
    key: string;
    ids: number[];
    name: string;
    icons: LolmixWinIcon[];
    // This, the win rate, the share and the mark are undefined for a rune
    // nobody took: the server sends zeros for its numbers.
    diff: LolmixWinNumber | undefined;
    // "53.4%"
    wrText: string | undefined;
    // "198k"
    gamesText: string;
    // "17.6%"; undefined when the server sent no share.
    shareText: string | undefined;
    // Too few games, or picked too rarely.
    underCutoff: boolean;
    // No option of this decision ("no boots", "bought when ahead").
    marked: boolean;
    marks: string[];
    picked: boolean;
    tags: LolmixWinTag[];
    axis: LolmixWinAxisMark | undefined;
    // Part of the long tail that folds behind one control.
    tail: boolean;
    // Only rows of the "all" view.
    lobby: LolmixWinLobby | undefined;
    // Set by a table that is a chooser: whether the row can be taken, and what
    // a click does. Keystones (lolmixWinKeystoneTable) select a build, items
    // (lolmixWinChooserTable, lolmix-win-path.ts) go into the build.
    select: { available: boolean; title: string } | undefined;
    // Every number in full.
    title: string;
};

export type LolmixWinTableModel = {
    // `${view key}/${decision}`: stable for remembered open states.
    id: string;
    decision: LolmixWinDecision;
    viewKey: string;
    // "Keystone", "First item"
    label: string;
    // "all Shaco games"
    viewLabel: string;
    // "against all Shaco games (49.3%)"
    baselineText: string;
    // The baseline with the games it is from: a table measured against its
    // own rows does not name them otherwise ("after Blackfire Torch, all
    // keystones, against the games in this table (55.0%)").
    headText: string;
    // Why the build this table was opened from takes another row than the
    // table's own pick. Set by lolmixWinTableOfStep (lolmix-win-steps.ts).
    note: string | undefined;
    rows: LolmixWinRowModel[];
    axis: LolmixWinAxis;
    tailCount: number;
    // "7 more with under 2,000 games"
    tailLabel: string | undefined;
    // "93 rarely played rows are not listed"
    cutText: string | undefined;
};

// A row folds into the tail when it is under the cutoff, has no tag of its own
// (pick, tied, most picked) and selects no build, and only when at least
// LOLMIX_WIN_TAIL_MIN_ROWS rows would fold. A keystone table has seventeen rows and often ten of them
// are under the cutoff; with one or two such rows they stay in view, dimmed.
export const LOLMIX_WIN_TAIL_MIN_ROWS = 3;

export function lolmixWinTableId(viewKey: string, decision: string) {
    return `${viewKey}/${decision}`;
}

export function lolmixWinRowTitle(
    name: string,
    row: LolmixWinRow,
    baselineText: string,
    minute: number | undefined,
    floors: LolmixWinFloors,
) {
    if (isUnplayed(row)) return `${name}: not played in these games`;
    const share = lolmixWinRowShare(row, floors);
    return [
        `${name}: ${(row.wr * 100).toFixed(2)}% win rate in ${formatLolmixCount(row.n)} games${share ? ` (${share} of the table)` : ""}`,
        `${lolmixWinExact(row.diff, row.margin)} points ${baselineText}`,
        minute === undefined
            ? undefined
            : `finished at minute ${Math.round(minute)} on average`,
    ]
        .filter(Boolean)
        .join(" · ");
}

/** Any decision's table in any view, ready to draw. */
export function lolmixWinTableModel(
    table: LolmixWinTable,
    view: LolmixWinView,
    ctx: LolmixWinContext,
    // Rows that stay in view however few games they have.
    keep: ReadonlySet<string> = new Set(),
): LolmixWinTableModel {
    const baselineText = lolmixWinBaselineText(table, view, ctx);
    const axis = lolmixWinAxis(
        table.rows.map((row) => ({
            diff: row.diff,
            margin: row.margin,
            scale: !isLolmixWinUnderCutoff(row) && row.marks.length === 0,
        })),
    );
    const inView = new Set(
        [
            table.top,
            table.pick,
            table.most_picked,
            ...table.close,
            ...keep,
        ].filter((key): key is string => key !== undefined),
    );
    const inTail = (row: LolmixWinRow) =>
        isLolmixWinUnderCutoff(row) && !inView.has(row.key);
    const tailCount = table.rows.filter(inTail).length;
    const folds = tailCount >= LOLMIX_WIN_TAIL_MIN_ROWS;

    const rows = table.rows.map((row): LolmixWinRowModel => {
        const identity = lolmixWinRowIdentity(table.decision, row, ctx);
        const unplayed = isUnplayed(row);
        return {
            key: row.key,
            ids: row.ids,
            name: identity.name,
            icons: identity.icons,
            diff: unplayed ? undefined : lolmixWinNumber(row.diff, row.margin),
            wrText: unplayed ? undefined : formatLolmixWinRate(row.wr),
            gamesText: formatLolmixWinGames(row.n),
            shareText: unplayed ? undefined : lolmixWinRowShare(row, ctx),
            underCutoff: isLolmixWinUnderCutoff(row),
            marked: row.marks.length > 0,
            marks: row.marks,
            picked: table.pick === row.key,
            tags: rowTags(table, row, ctx),
            axis: unplayed
                ? undefined
                : lolmixWinAxisMark(axis, row.diff, row.margin),
            tail: folds && inTail(row),
            lobby: lolmixWinLobby(row, ctx),
            select: undefined,
            title: lolmixWinRowTitle(
                identity.name,
                row,
                baselineText,
                row.minute,
                ctx,
            ),
        };
    });

    const viewLabel = lolmixWinViewLabel(view, ctx);
    return {
        id: lolmixWinTableId(view.key, table.decision),
        decision: table.decision,
        viewKey: view.key,
        label: LOLMIX_WIN_DECISION_LABEL[table.decision],
        viewLabel,
        baselineText,
        headText:
            table.baseline === "slot"
                ? `${viewLabel}, ${baselineText}`
                : baselineText,
        note: undefined,
        rows,
        axis,
        tailCount: folds ? tailCount : 0,
        tailLabel: folds
            ? `${tailCount} more with under ${lolmixWinCutoffText(ctx, "or")}`
            : undefined,
        cutText:
            table.rows_cut > 0
                ? `${table.rows_cut} rarely played ${table.rows_cut === 1 ? "row is" : "rows are"} not listed`
                : undefined,
    };
}

/** The table of one decision in one view, when the block has it. */
export function lolmixWinTableFor(
    block: LolmixWinTables,
    viewKey: string,
    decision: LolmixWinDecision,
    ctx: LolmixWinContext,
) {
    const view = lolmixWinView(block, viewKey);
    const table = lolmixWinViewTable(view, decision);
    return view && table ? lolmixWinTableModel(table, view, ctx) : undefined;
}

// --- keystones and builds ----------------------------------------------------

/**
 * The build the panel shows: the player's keystone if its page is loaded,
 * otherwise the one the server opens on, otherwise the first.
 */
export function lolmixWinShownBuild(
    block: LolmixWinTables,
    selectedKeystoneId: number | undefined,
): LolmixWinBuild | undefined {
    const byKeystone = (id: number | undefined) =>
        id === undefined
            ? undefined
            : block.builds.find((build) => build.keystone_id === id);
    return (
        byKeystone(selectedKeystoneId) ??
        byKeystone(block.start_keystone_id) ??
        block.builds[0]
    );
}

function keystoneSelect(
    block: LolmixWinTables,
    keystoneId: number | undefined,
    name: string,
): LolmixWinRowModel["select"] {
    if (keystoneId === undefined) return;
    if (block.builds.some((build) => build.keystone_id === keystoneId)) {
        return { available: true, title: `Show the ${name} build` };
    }
    const failed =
        block.pages.failed.some(
            (page) => page.kind === "keystone" && page.id === keystoneId,
        ) || block.pages.keystones_wanted.includes(keystoneId);
    return {
        available: false,
        title: failed
            ? `No build: the page of ${name} games did not load`
            : `No build: LoLMix loads the pages of up to three keystones, and ${name} is not one of them`,
    };
}

/**
 * The keystone table over all games. Rows whose keystone page is loaded
 * select that build, so they never fold into the tail.
 */
export function lolmixWinKeystoneTable(
    block: LolmixWinTables,
    ctx: LolmixWinContext,
): LolmixWinTableModel | undefined {
    const view = lolmixWinView(block, "all");
    const table = lolmixWinViewTable(view, "keystone");
    if (!view || !table) return;
    const built = new Set(block.builds.map((build) => build.keystone_id));
    const keep = table.rows.filter((row) => built.has(row.ids[0] ?? 0));
    const model = lolmixWinTableModel(
        table,
        view,
        ctx,
        new Set(keep.map((row) => row.key)),
    );
    return {
        ...model,
        rows: model.rows.map((row) => ({
            ...row,
            select: keystoneSelect(block, row.ids[0], row.name),
        })),
    };
}

// The heading of the shown build: its keystone's row over all games.
export type LolmixWinBuildHeading = {
    name: string;
    icon: string | undefined;
    diff: LolmixWinNumber | undefined;
    wrText: string | undefined;
    gamesText: string | undefined;
    shareText: string | undefined;
    // The tags of its row in the keystone table.
    tags: LolmixWinTag[];
    // "Sorcery · Precision"; undefined without a rune page.
    treesText: string | undefined;
    title: string | undefined;
};

export function lolmixWinBuildHeading(
    block: LolmixWinTables,
    build: LolmixWinBuild,
    ctx: LolmixWinContext,
    keystones: LolmixWinTableModel | undefined = lolmixWinKeystoneTable(
        block,
        ctx,
    ),
): LolmixWinBuildHeading {
    const row = keystones?.rows.find((r) => r.ids[0] === build.keystone_id);
    const runes = build.runes;
    return {
        name: lolmixRuneName(build.keystone_id, ctx.dataset),
        icon: lolmixRuneIcon(build.keystone_id, ctx.dataset),
        diff:
            build.diff === undefined
                ? row?.diff
                : lolmixWinNumber(build.diff, build.margin),
        wrText:
            build.wr === undefined
                ? row?.wrText
                : formatLolmixWinRate(build.wr),
        gamesText:
            build.games === undefined
                ? row?.gamesText
                : formatLolmixWinGames(build.games),
        shareText: row?.shareText,
        tags: row?.tags ?? [],
        treesText: runes
            ? `${lolmixRuneTreeName(runes.primary_tree_id, ctx.dataset)} · ${lolmixRuneTreeName(runes.secondary_tree_id, ctx.dataset)}`
            : undefined,
        title: row?.title,
    };
}

// --- the rune side -----------------------------------------------------------

export type LolmixWinRuneOption = {
    id: number;
    name: string;
    icon: string | undefined;
    // In the build's rune page.
    picked: boolean;
    // The page cannot tell it from the highest row (and it is not the pick).
    tied: boolean;
    underCutoff: boolean;
    // Undefined when the table has no row for it.
    diff: LolmixWinNumber | undefined;
    gamesText: string | undefined;
    shareText: string | undefined;
    title: string;
};

export type LolmixWinRuneRow = {
    // "primary_1", "secondary_2": unique within the page.
    key: string;
    decision: LolmixWinDecision;
    // "Row 1", "Offense", "Tree"
    label: string;
    // Id of the full table of this decision; undefined when the view lacks it.
    tableId: string | undefined;
    options: LolmixWinRuneOption[];
    // One sentence: why the build takes its pick in this row's table.
    title: string | undefined;
    // No option of its table is above the cutoff.
    thin: boolean;
};

export type LolmixWinRuneTree = {
    id: number;
    name: string;
    icon: string | undefined;
    color: string;
};

export type LolmixWinRunes = {
    viewKey: string;
    // "each option against Arcane Comet games (53.4%), the secondary runes
    // apart": they have a baseline of their own, in `secondary`.
    baselineText: string | undefined;
    // "under the cutoff: every option here has ...": said once for a page that
    // is faded from top to bottom.
    thinText: string | undefined;
    primary: LolmixWinRuneTree & {
        // Icons only: the keystone table has their numbers.
        keystones: LolmixWinRuneOption[];
        rows: LolmixWinRuneRow[];
    };
    secondary:
        | (LolmixWinRuneTree & {
              // The other trees, with their numbers.
              trees: LolmixWinRuneRow | undefined;
              // The tree's three rows; one table ("secondary") behind them.
              rows: LolmixWinRuneRow[];
              // "these runes against games with Precision secondary (53.4%)"
              baselineText: string | undefined;
          })
        | undefined;
    shards: LolmixWinRuneRow[];
};

const TREE_ORDER = [8000, 8100, 8200, 8400, 8300];

function treeOf(id: number, ctx: LolmixWinContext): LolmixWinRuneTree {
    return {
        id,
        name: lolmixRuneTreeName(id, ctx.dataset),
        icon: lolmixRuneTreeIcon(id, ctx.dataset),
        color: lolmixRuneTreeColor(id),
    };
}

function runeOption(
    kind: "rune" | "tree" | "shard",
    id: number,
    ctx: LolmixWinContext,
    table: LolmixWinTable | undefined,
    picked: boolean,
    baselineText: string | undefined,
): LolmixWinRuneOption {
    const icon = lolmixWinIcon(kind, id, ctx);
    const row = table?.rows.find((candidate) => candidate.ids[0] === id);
    const tied = !!table && !!row && !picked && isTied(table, row.key);
    const unplayed = !!row && isUnplayed(row);
    const notes = [
        picked ? "in this build" : undefined,
        tied ? "tied" : undefined,
        row && table?.most_picked === row.key ? "most picked" : undefined,
        row && !unplayed ? lolmixWinCutoffLabel(row, ctx) : undefined,
    ].filter(Boolean);
    return {
        id,
        name: icon.name,
        icon: "src" in icon ? icon.src : undefined,
        picked,
        tied,
        underCutoff: !!row && isLolmixWinUnderCutoff(row),
        diff:
            row && !unplayed
                ? lolmixWinNumber(row.diff, row.margin)
                : undefined,
        gamesText: row ? formatLolmixWinGames(row.n) : undefined,
        shareText: row && !unplayed ? lolmixWinRowShare(row, ctx) : undefined,
        title: [
            row
                ? lolmixWinRowTitle(
                      icon.name,
                      row,
                      baselineText ?? "",
                      undefined,
                      ctx,
                  )
                : icon.name,
            ...notes,
        ].join(" · "),
    };
}

function runeRow(input: {
    key: string;
    label: string;
    kind: "rune" | "tree" | "shard";
    // The options in the order the client draws them.
    ids: readonly number[];
    table: LolmixWinTable | undefined;
    view: LolmixWinView;
    picked: (id: number) => boolean;
    ctx: LolmixWinContext;
    decision: LolmixWinDecision;
}): LolmixWinRuneRow {
    const { table, view, ctx } = input;
    const baselineText = table
        ? lolmixWinBaselineText(table, view, ctx)
        : undefined;
    return {
        key: input.key,
        decision: input.decision,
        label: input.label,
        tableId: table ? lolmixWinTableId(view.key, table.decision) : undefined,
        options: input.ids.map((id) =>
            runeOption(
                input.kind,
                id,
                ctx,
                table,
                input.picked(id),
                baselineText,
            ),
        ),
        title: table
            ? `${LOLMIX_WIN_DECISION_LABEL[table.decision]}, ${baselineText}. ${lolmixWinPickReason(table.pick_reason, ctx, pickPlace(table)).text}`
            : undefined,
        thin: table?.pick_reason === "no_row_above_floor",
    };
}

/**
 * The rune page of a build with the numbers of every option: three primary
 * rows, the secondary tree and its runes, three shard rows. Options are in
 * the client's order, so a page can be copied by position.
 */
export function lolmixWinRunes(
    block: LolmixWinTables,
    build: LolmixWinBuild,
    ctx: LolmixWinContext,
): LolmixWinRunes | undefined {
    const view = lolmixWinView(block, build.view);
    if (!view) return;
    const tableOf = (decision: LolmixWinDecision) =>
        lolmixWinViewTable(view, decision);
    const page = build.runes;
    const keystone = ctx.dataset?.runeData[build.keystone_id];
    const primaryTreeId =
        page?.primary_tree_id ??
        tableOf("primary_1")?.tree_id ??
        keystone?.pathId ??
        TREE_ORDER.find((tree) =>
            lolmixRuneTreeRows(tree, undefined)[0]?.includes(build.keystone_id),
        );
    if (primaryTreeId === undefined) return;
    const pickOf = (decision: LolmixWinDecision) => {
        const table = tableOf(decision);
        return table?.rows.find((row) => row.key === table.pick)?.ids[0];
    };

    const primaryLayout = lolmixRuneTreeRows(primaryTreeId, ctx.dataset);
    const primaryRows = ([1, 2, 3] as const).map((index) => {
        const decision = `primary_${index}` as const;
        const picked = page?.primary[index] ?? pickOf(decision);
        return runeRow({
            key: decision,
            label: `Row ${index}`,
            kind: "rune",
            ids: withTableIds(primaryLayout[index] ?? [], tableOf(decision)),
            table: tableOf(decision),
            view,
            picked: (id) => id === picked,
            ctx,
            decision,
        });
    });

    const secondaryTable = tableOf("secondary");
    const treeTable = tableOf("secondary_tree");
    const secondaryTreeId =
        page?.secondary_tree_id ??
        secondaryTable?.tree_id ??
        pickOf("secondary_tree");
    const pair = new Set(
        page?.secondary ??
            (secondaryTable?.pair ?? []).map(
                (key) =>
                    secondaryTable?.rows.find((row) => row.key === key)?.ids[0],
            ),
    );
    // The table lists the runes of one tree only.
    const secondaryRunes =
        secondaryTable?.tree_id === undefined ||
        secondaryTable.tree_id === secondaryTreeId
            ? secondaryTable
            : undefined;
    const secondaryLayout =
        secondaryTreeId === undefined
            ? []
            : lolmixRuneTreeRows(secondaryTreeId, ctx.dataset).slice(1);
    const placed = new Set(secondaryLayout.flat());
    const unplaced = (secondaryRunes?.rows ?? [])
        .map((row) => row.ids[0])
        .filter((id): id is number => id !== undefined && !placed.has(id));
    const secondary =
        secondaryTreeId === undefined
            ? undefined
            : {
                  ...treeOf(secondaryTreeId, ctx),
                  trees: treeTable
                      ? runeRow({
                            key: "secondary_tree",
                            label: "Tree",
                            kind: "tree",
                            ids: withTableIds(
                                TREE_ORDER.filter(
                                    (tree) => tree !== primaryTreeId,
                                ),
                                treeTable,
                            ),
                            table: treeTable,
                            view,
                            picked: (id) => id === secondaryTreeId,
                            ctx,
                            decision: "secondary_tree",
                        })
                      : undefined,
                  rows: secondaryLayout.map((ids, index) =>
                      runeRow({
                          key: `secondary_${index + 1}`,
                          label: `Row ${index + 1}`,
                          kind: "rune",
                          ids:
                              index === secondaryLayout.length - 1
                                  ? [...ids, ...unplaced]
                                  : ids,
                          table: secondaryRunes,
                          view,
                          picked: (id) => pair.has(id),
                          ctx,
                          decision: "secondary",
                      }),
                  ),
                  baselineText: secondaryRunes
                      ? `these runes ${lolmixWinBaselineText(secondaryRunes, view, ctx)}`
                      : undefined,
              };

    const shards = LOLMIX_SHARD_ROWS.map((shardRow, index) => {
        const decision = `shard_${index + 1}` as LolmixWinDecision;
        const picked = page?.shards[index] ?? pickOf(decision);
        return runeRow({
            key: decision,
            label: shardRow.label,
            kind: "shard",
            ids: withTableIds(shardRow.ids, tableOf(decision)),
            table: tableOf(decision),
            view,
            picked: (id) => id === picked,
            ctx,
            decision,
        });
    });

    const primaryTable = tableOf("primary_1");
    const tableRows = [
        ...primaryRows,
        ...(secondary?.trees ? [secondary.trees] : []),
        ...(secondary?.rows ?? []),
        ...shards,
    ].filter((row) => row.tableId !== undefined);
    return {
        viewKey: view.key,
        baselineText: primaryTable
            ? `each option ${lolmixWinBaselineText(primaryTable, view, ctx)}${secondary?.baselineText ? ", the secondary runes apart" : ""}`
            : undefined,
        thinText:
            tableRows.length > 0 && tableRows.every((row) => row.thin)
                ? `under the cutoff: every option here has under ${lolmixWinCutoffText(ctx, "or")}`
                : undefined,
        primary: {
            ...treeOf(primaryTreeId, ctx),
            keystones: withIds(primaryLayout[0] ?? [], [build.keystone_id]).map(
                (id) =>
                    runeOption(
                        "rune",
                        id,
                        ctx,
                        undefined,
                        id === build.keystone_id,
                        undefined,
                    ),
            ),
            rows: primaryRows,
        },
        secondary,
        shards,
    };
}

// The layout's ids, then any the layout does not know (a patch the dataset is
// behind on), so no row of the table is lost.
function withIds(layout: readonly number[], extra: readonly number[]) {
    return [...layout, ...extra.filter((id) => !layout.includes(id))];
}

function withTableIds(
    layout: readonly number[],
    table: LolmixWinTable | undefined,
) {
    return withIds(
        layout,
        (table?.rows ?? [])
            .map((row) => row.ids[0])
            .filter((id): id is number => id !== undefined),
    );
}

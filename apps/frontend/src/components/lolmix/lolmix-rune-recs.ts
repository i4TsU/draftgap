import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type {
    LolmixAnalyzeResponse,
    LolmixRecommendationEntry,
} from "../../api/lolmix-api";
import type {
    LolmixRunePage,
    LolmixRuneRecommendation,
    LolmixRuneSlot,
} from "../../api/lolmix-rune-recommendation";
import { parseLolmixRunePageKey } from "./lolmix-display";
import {
    LOLMIX_SHARD_ROWS,
    lolmixRuneIcon,
    lolmixRuneName,
    lolmixRuneTreeColor,
    lolmixRuneTreeIcon,
    lolmixRuneTreeIdForPathIndex,
    lolmixRuneTreeName,
    lolmixRuneTreeRows,
    lolmixShardIcon,
    lolmixShardName,
} from "./lolmix-runes";

// View model for the rune card. It reads the server's `rune_recommendation`
// when present ("recommendation"); older servers only send the legacy
// `rune_page` section, from which the overall Most Picked page (and the
// Highest Win page when it differs) is drawn ("fallback"). Page numbers from
// Lolalytics are keystone-level, so every stat here is labelled as such.

export type LolmixRuneView = {
    source: "recommendation" | "fallback"; // fallback = older server, built from the legacy rune_page section
    defaultPageId: string;
    pages: LolmixRuneViewPage[]; // 1..3, recommended first
    enemiesLabel?: string; // e.g. "2 of 5 enemies loaded"
    note?: string; // one short line, e.g. "Win rates are per keystone, not per page"
};

export type LolmixRuneViewPage = {
    // Stable across refetches for the same champion + lane.
    id: string;
    // Distinct within the view.
    label: string;
    // Plain-words reason ("Most played", "Better in this draft", ...).
    tag: string | undefined;
    reason: string;
    recommended: boolean;
    keystone: LolmixRuneKeystoneStats;
    // Versus the recommended keystone; undefined on the recommended page and
    // on secondary-tree alternatives (their numbers span every keystone).
    advantage: LolmixRuneAdvantageView | undefined;
    // Secondary-tree alternatives: how often the tree is taken, over all
    // keystones' games.
    treeShare: LolmixRuneTreeShareView | undefined;
    grid: LolmixRuneGrid;
    // The page is exactly Lolalytics' highest-win page.
    matchesLolalyticsWin: boolean;
    variant: LolmixRuneVariantView | undefined;
    key: string | undefined;
};

export type LolmixRuneKeystoneStats = {
    id: number;
    name: string;
    winRate: number | undefined;
    pickRate: number | undefined;
    games: number | undefined;
};

export type LolmixRuneAdvantageView = {
    // Percentage points, signed.
    pp: number;
    versus: string;
    significant: boolean;
    z: number | undefined;
    // Contributions in pp: overall keystone gap (trust-weighted) and draft.
    levelPp: number | undefined;
    draftPp: number | undefined;
};

export type LolmixRuneTreeShareView = {
    tree: string;
    // 0..1, share of all games (every keystone) using the tree as secondary.
    share: number;
};

export type LolmixRuneVariantView = {
    label: string;
    // Human slot names, e.g. "Primary row 2", "Defense shard".
    differsIn: string[];
    grid: LolmixRuneGrid;
};

export type LolmixRuneMarker = {
    kind: "suggestion" | "alternate" | "swapped";
    title: string;
};

export type LolmixRuneOption = {
    id: number;
    name: string;
    icon: string | undefined;
    picked: boolean;
    // Highlighted in a variant because it differs from the page.
    changed?: boolean;
    marker?: LolmixRuneMarker;
};

export type LolmixRuneRow = {
    key: string;
    label: string;
    options: LolmixRuneOption[];
};

export type LolmixRuneTreeView = {
    id: number;
    name: string;
    icon: string | undefined;
    color: string;
    rows: LolmixRuneRow[];
};

export type LolmixRuneGrid = {
    primary: LolmixRuneTreeView;
    secondary: LolmixRuneTreeView;
    shards: LolmixRuneRow[];
};

// Mirrors the engine's SWITCH_Z: below it an advantage is noise.
export const LOLMIX_RUNE_SIGNIFICANT_Z = 2.5;
export const LOLMIX_RUNE_MAX_PAGES = 3;
export const LOLMIX_RUNE_ENEMIES_TOTAL = 5;
export const LOLMIX_RUNE_KEYSTONE_NOTE =
    "Win and pick rates are per keystone, not per page";

const REASON_TAGS: Record<string, string> = {
    most_played: "Most played",
    draft_favoured: "Better in this draft",
    alt_keystone: "Alternative keystone",
    alt_secondary: "Alternative secondary",
    lolalytics_highest_win: "Lolalytics highest win",
};

const SHARD_SLOTS = ["shard_offense", "shard_flex", "shard_defense"];
const PRIMARY_SLOTS = ["keystone", "primary1", "primary2", "primary3"];

export function lolmixRuneView(
    data: LolmixAnalyzeResponse,
    dataset: Dataset | undefined,
): LolmixRuneView | undefined {
    const recommendation = data.rune_recommendation;
    if (recommendation) {
        const view = recommendationView(recommendation, dataset);
        if (view) return view;
    }
    return fallbackView(data, dataset);
}

// --- recommendation ----------------------------------------------------------

function recommendationView(
    recommendation: LolmixRuneRecommendation,
    dataset: Dataset | undefined,
): LolmixRuneView | undefined {
    const ordered = orderPages(recommendation);
    const shown = capPages(ordered);
    if (shown.length === 0) return;
    const labels = distinctLabels(
        shown.map((page) => ({
            base: keystoneName(page, dataset),
            tree: lolmixRuneTreeName(page.secondary_tree_id, dataset),
        })),
    );

    const pages = shown.map((page, index): LolmixRuneViewPage => {
        const recommended = index === 0;
        const reason = page.reason ?? (recommended ? "most_played" : "");
        const winVariant = page.variants.find(
            (variant) => variant.kind === "lolalytics_highest_win",
        );
        const grid = gridFromSlots(page, page.slots, dataset, {
            markers: true,
        });
        // A secondary-tree alternative has only tree numbers over every
        // keystone: no advantage line (older servers still send one).
        const treeAlternative = reason === "alt_secondary";
        const treeShare = page.secondary_tree?.share;
        return {
            id: page.id,
            label: labels[index]!,
            tag: REASON_TAGS[reason] ?? undefined,
            reason,
            recommended,
            keystone: keystoneStats(page, dataset),
            advantage:
                recommended || treeAlternative || !page.advantage
                    ? undefined
                    : {
                          pp: page.advantage.total * 100,
                          // The recommended tab's label, so a same-keystone
                          // alternative names the tree it is compared with.
                          versus: labels[0]!,
                          significant:
                              page.advantage.z !== undefined &&
                              Math.abs(page.advantage.z) >=
                                  LOLMIX_RUNE_SIGNIFICANT_Z,
                          z: page.advantage.z,
                          levelPp:
                              page.advantage.level === undefined
                                  ? undefined
                                  : page.advantage.level * 100,
                          draftPp:
                              page.advantage.draft === undefined
                                  ? undefined
                                  : page.advantage.draft * 100,
                      },
            treeShare:
                treeAlternative && treeShare !== undefined
                    ? {
                          tree: lolmixRuneTreeName(
                              page.secondary_tree_id,
                              dataset,
                          ),
                          share: treeShare,
                      }
                    : undefined,
            grid,
            matchesLolalyticsWin:
                reason === "lolalytics_highest_win" ||
                (!!winVariant && winVariant.differs_in.length === 0),
            variant:
                winVariant && winVariant.differs_in.length > 0
                    ? {
                          label: "Lolalytics' highest-win version",
                          differsIn: variantDifferenceLabels(
                              winVariant.differs_in,
                              page.slots,
                              winVariant.slots,
                          ),
                          grid: gridFromSlots(
                              {
                                  primary_tree_id:
                                      winVariant.primary_tree_id ??
                                      page.primary_tree_id,
                                  secondary_tree_id:
                                      winVariant.secondary_tree_id ??
                                      page.secondary_tree_id,
                              },
                              winVariant.slots,
                              dataset,
                              {
                                  markers: false,
                                  changed: new Set(
                                      changedIds(page.slots, winVariant.slots),
                                  ),
                              },
                          ),
                      }
                    : undefined,
            key: page.key,
        };
    });

    const loaded = recommendation.draft?.loaded_slots.length;
    return {
        source: "recommendation",
        defaultPageId: pages[0]!.id,
        pages,
        enemiesLabel:
            loaded === undefined
                ? undefined
                : `${Math.min(loaded, LOLMIX_RUNE_ENEMIES_TOTAL)} of ${LOLMIX_RUNE_ENEMIES_TOTAL} enemies loaded`,
        note: LOLMIX_RUNE_KEYSTONE_NOTE,
    };
}

function orderPages(recommendation: LolmixRuneRecommendation) {
    const pages = [...recommendation.pages];
    const defaultIndex = pages.findIndex(
        (page) => page.id === recommendation.default_page_id,
    );
    const recommendedIndex =
        defaultIndex >= 0
            ? defaultIndex
            : Math.max(
                  0,
                  pages.findIndex((page) => page.role === "recommended"),
              );
    const [recommended] = pages.splice(recommendedIndex, 1);
    return [recommended!, ...pages];
}

// Guard only: the engine already sends at most three pages, giving the
// highest-win entry the last slot when it needs one.
function capPages(pages: LolmixRunePage[]) {
    return pages
        .filter(
            (page, index) => pages.findIndex((p) => p.id === page.id) === index,
        )
        .slice(0, LOLMIX_RUNE_MAX_PAGES);
}

function keystoneName(page: LolmixRunePage, dataset: Dataset | undefined) {
    const slot = page.slots.find((s) => s.slot === "keystone");
    const id = page.keystone?.id ?? slot?.rune_id ?? 0;
    return lolmixRuneName(id, dataset, page.keystone?.name ?? slot?.name);
}

function keystoneStats(
    page: LolmixRunePage,
    dataset: Dataset | undefined,
): LolmixRuneKeystoneStats {
    const slot = page.slots.find((s) => s.slot === "keystone");
    return {
        id: page.keystone?.id ?? slot?.rune_id ?? 0,
        name: keystoneName(page, dataset),
        winRate: page.keystone?.wr,
        pickRate: page.keystone?.pr,
        games: page.keystone?.n,
    };
}

// The server compares the two secondary runes by position, so a page on rows
// 1+2 against a variant on rows 2+3 is reported as both positions differing
// although row 2 holds the same rune. Name the rows of the runes the variant
// adds instead.
function variantDifferenceLabels(
    differsIn: string[],
    pageSlots: LolmixRuneSlot[],
    variantSlots: LolmixRuneSlot[],
) {
    const isSecondary = (slot: LolmixRuneSlot) =>
        slot.slot.startsWith("secondary");
    const pageSecondary = new Set(
        pageSlots.filter(isSecondary).map((slot) => slot.rune_id),
    );
    const added = new Set(
        variantSlots
            .filter(isSecondary)
            .filter((slot) => !pageSecondary.has(slot.rune_id))
            .map((slot) => slot.slot),
    );
    const labels = differsIn
        .filter((slot) => !slot.startsWith("secondary") || added.has(slot))
        .map((slot) => slotLabel(slot, pageSlots, variantSlots));
    return [...new Set(labels)];
}

function slotLabel(
    slot: string,
    pageSlots: LolmixRuneSlot[],
    variantSlots: LolmixRuneSlot[],
) {
    if (slot === "keystone") return "Keystone";
    const primary = /^primary(\d)$/.exec(slot);
    if (primary) return `Primary row ${primary[1]}`;
    if (slot.startsWith("secondary")) {
        const row =
            variantSlots.find((s) => s.slot === slot)?.row ??
            pageSlots.find((s) => s.slot === slot)?.row;
        return row ? `Secondary row ${row}` : "Secondary";
    }
    const shard = LOLMIX_SHARD_ROWS.find((row) => `shard_${row.key}` === slot);
    if (shard) return `${shard.label} shard`;
    return slot;
}

function changedIds(
    pageSlots: LolmixRuneSlot[],
    variantSlots: LolmixRuneSlot[],
) {
    const keyOf = (slot: LolmixRuneSlot) =>
        slot.slot.startsWith("secondary")
            ? `secondary:${slot.rune_id}`
            : `${slot.slot}:${slot.rune_id}`;
    const mine = new Set(pageSlots.map(keyOf));
    return variantSlots.filter((slot) => !mine.has(keyOf(slot))).map(keyOf);
}

// --- grid --------------------------------------------------------------------

type GridOptions = {
    markers: boolean;
    changed?: Set<string>;
};

function gridFromSlots(
    page: Pick<LolmixRunePage, "primary_tree_id" | "secondary_tree_id">,
    slots: LolmixRuneSlot[],
    dataset: Dataset | undefined,
    options: GridOptions,
): LolmixRuneGrid {
    const bySlot = new Map(slots.map((slot) => [slot.slot, slot]));
    const primaryPicks = PRIMARY_SLOTS.map((name) => bySlot.get(name));
    const secondaryPicks = slots.filter((slot) =>
        slot.slot.startsWith("secondary"),
    );
    const primaryTree = treeOf(slots, PRIMARY_SLOTS, page.primary_tree_id);
    const secondaryTree = treeOf(
        secondaryPicks,
        secondaryPicks.map((s) => s.slot),
        page.secondary_tree_id,
    );

    const primaryRows = lolmixRuneTreeRows(primaryTree, dataset);
    const secondaryRows = lolmixRuneTreeRows(secondaryTree, dataset);

    return {
        primary: {
            ...treeHeader(primaryTree, dataset),
            rows: primaryRows.map((row, index) =>
                runeRow(
                    index === 0 ? "keystone" : `primary${index}`,
                    index === 0 ? "Keystone" : `Row ${index}`,
                    row,
                    primaryPicks[index] ? [primaryPicks[index]!] : [],
                    dataset,
                    options,
                    "",
                ),
            ),
        },
        secondary: {
            ...treeHeader(secondaryTree, dataset),
            rows: secondaryRows.slice(1).map((row, index) =>
                runeRow(
                    `secondary-row${index + 1}`,
                    `Row ${index + 1}`,
                    row,
                    secondaryPicks.filter((pick) => row.includes(pick.rune_id)),
                    dataset,
                    options,
                    "secondary",
                ),
            ),
        },
        shards: LOLMIX_SHARD_ROWS.map((row, index) => {
            const pick = bySlot.get(SHARD_SLOTS[index]!);
            const ids = withPick(row.ids, pick?.rune_id);
            return {
                key: SHARD_SLOTS[index]!,
                label: row.label,
                options: ids.map((id) =>
                    option(
                        id,
                        lolmixShardName(id),
                        lolmixShardIcon(id),
                        pick,
                        options,
                        SHARD_SLOTS[index]!,
                        (alt) => lolmixShardName(alt),
                    ),
                ),
            };
        }),
    };
}

function treeOf(
    slots: LolmixRuneSlot[],
    names: string[],
    fallback: number,
): number {
    const tree = slots.find(
        (slot) => names.includes(slot.slot) && slot.tree_id !== undefined,
    )?.tree_id;
    return tree ?? fallback;
}

function treeHeader(treeId: number, dataset: Dataset | undefined) {
    return {
        id: treeId,
        name: lolmixRuneTreeName(treeId, dataset),
        icon: lolmixRuneTreeIcon(treeId, dataset),
        color: lolmixRuneTreeColor(treeId),
    };
}

function runeRow(
    key: string,
    label: string,
    ids: number[],
    picks: LolmixRuneSlot[],
    dataset: Dataset | undefined,
    options: GridOptions,
    changedPrefix: string,
): LolmixRuneRow {
    let rowIds = ids;
    for (const pick of picks) rowIds = withPick(rowIds, pick.rune_id);
    return {
        key,
        label,
        options: rowIds.map((id) => {
            const pick =
                picks.find((p) => p.rune_id === id) ??
                picks.find(
                    (p) =>
                        p.alternates.includes(id) ||
                        p.matchup_suggestion?.rune_id === id ||
                        p.swapped_from === id,
                );
            return option(
                id,
                lolmixRuneName(
                    id,
                    dataset,
                    pick?.rune_id === id ? pick.name : undefined,
                ),
                lolmixRuneIcon(id, dataset),
                pick,
                options,
                changedPrefix || pick?.slot || key,
                (alt) => lolmixRuneName(alt, dataset),
            );
        }),
    };
}

function withPick(ids: number[], pick: number | undefined) {
    return pick === undefined || ids.includes(pick) ? ids : [...ids, pick];
}

function option(
    id: number,
    name: string,
    icon: string | undefined,
    slot: LolmixRuneSlot | undefined,
    options: GridOptions,
    changedKey: string,
    nameOf: (id: number) => string,
): LolmixRuneOption {
    const picked = slot?.rune_id === id;
    const result: LolmixRuneOption = { id, name, icon, picked };
    if (options.changed?.has(`${changedKey}:${id}`) && picked)
        result.changed = true;
    if (!options.markers || !slot) return result;
    const suggestion = slot.matchup_suggestion;
    if (suggestion && suggestion.rune_id === id && !picked) {
        result.marker = {
            kind: "suggestion",
            title: `Matchup option: ${name} does ${formatPp(suggestion.gain * 100)} better against this draft${zText(suggestion.z)}. Not applied.`,
        };
    } else if (picked && slot.swapped_from !== undefined) {
        result.marker = {
            kind: "swapped",
            title: `Swapped in for this draft (${formatPp(
                (suggestion?.gain ?? 0) * 100,
            )}${zText(suggestion?.z)}); most played: ${nameOf(slot.swapped_from)}.`,
        };
    } else if (!picked && slot.alternates.includes(id)) {
        result.marker = {
            kind: "alternate",
            title: `${name} is also common on this page.`,
        };
    }
    return result;
}

function formatPp(pp: number) {
    return `${pp >= 0 ? "+" : ""}${pp.toFixed(1)}pp`;
}

function zText(z: number | undefined) {
    return z === undefined ? "" : `, z ${z.toFixed(1)}`;
}

function distinctLabels(items: { base: string; tree: string }[]) {
    const counts = new Map<string, number>();
    for (const item of items)
        counts.set(item.base, (counts.get(item.base) ?? 0) + 1);
    const labels = items.map((item) =>
        (counts.get(item.base) ?? 0) > 1
            ? `${item.base} · ${item.tree}`
            : item.base,
    );
    const seen = new Map<string, number>();
    return labels.map((label) => {
        const count = (seen.get(label) ?? 0) + 1;
        seen.set(label, count);
        return count === 1 ? label : `${label} (${count})`;
    });
}

// --- fallback (older servers) ------------------------------------------------

function fallbackView(
    data: LolmixAnalyzeResponse,
    dataset: Dataset | undefined,
): LolmixRuneView | undefined {
    const section = data.sections.find((s) => s.name === "rune_page");
    if (!section) return;
    const overall = (kind: "pick" | "win") =>
        section.entries
            .filter((entry) => entry.overall_n > 0)
            .map((entry) => ({
                entry,
                page: parseLolmixRunePageKey(entry.name),
            }))
            .filter(({ page }) => page?.kind === kind && isComplete(page))
            .sort((a, b) => b.entry.overall_pr - a.entry.overall_pr)[0];
    const pick = overall("pick");
    if (!pick) return;
    const win = overall("win");
    const candidates: (typeof pick & { kind: "pick" | "win" })[] = [
        { ...pick, kind: "pick" },
    ];
    if (win && configOf(win.page!) !== configOf(pick.page!))
        candidates.push({ ...win, kind: "win" });

    const pages = candidates.map(
        ({ entry, page, kind }): LolmixRuneViewPage => {
            const slots = slotsFromLegacy(page!);
            const primaryTree =
                lolmixRuneTreeIdForPathIndex(page!.primaryPath) ?? 0;
            const secondaryTree =
                lolmixRuneTreeIdForPathIndex(page!.secondaryPath) ?? 0;
            const keystoneId = page!.primary[0]!;
            return {
                id: kind,
                label:
                    kind === "pick" ? "Most played" : "Lolalytics highest win",
                tag: undefined,
                reason:
                    kind === "pick" ? "most_played" : "lolalytics_highest_win",
                recommended: kind === "pick",
                keystone: legacyKeystone(entry, keystoneId, dataset),
                advantage: undefined,
                treeShare: undefined,
                grid: gridFromSlots(
                    {
                        primary_tree_id: primaryTree,
                        secondary_tree_id: secondaryTree,
                    },
                    slots,
                    dataset,
                    { markers: false },
                ),
                matchesLolalyticsWin: kind === "win",
                variant: undefined,
                key: entry.name,
            };
        },
    );
    return {
        source: "fallback",
        defaultPageId: "pick",
        pages,
        note: LOLMIX_RUNE_KEYSTONE_NOTE,
    };
}

type LegacyPage = NonNullable<ReturnType<typeof parseLolmixRunePageKey>>;

function isComplete(page: LegacyPage | undefined) {
    return (
        !!page &&
        page.primaryPath !== undefined &&
        page.secondaryPath !== undefined &&
        page.primary.length === 4 &&
        page.secondary.length === 2 &&
        page.shards.length === 3
    );
}

function configOf(page: LegacyPage) {
    return [
        page.primaryPath,
        page.secondaryPath,
        page.primary.join("_"),
        [...page.secondary].sort((a, b) => a - b).join("_"),
        page.shards.join("_"),
    ].join(";");
}

function slotsFromLegacy(page: LegacyPage): LolmixRuneSlot[] {
    const base = {
        alternates: [],
        matchup_suggestion: undefined,
        swapped_from: undefined,
        source: "observed",
        name: undefined,
    };
    const primaryTree = lolmixRuneTreeIdForPathIndex(page.primaryPath);
    const secondaryTree = lolmixRuneTreeIdForPathIndex(page.secondaryPath);
    return [
        ...page.primary.map((id, index) => ({
            ...base,
            slot: PRIMARY_SLOTS[index]!,
            row: index,
            rune_id: id,
            tree_id: primaryTree,
        })),
        ...page.secondary.map((id, index) => ({
            ...base,
            slot: `secondary${index + 1}`,
            row: 0,
            rune_id: id,
            tree_id: secondaryTree,
        })),
        ...page.shards.map((id, index) => ({
            ...base,
            slot: SHARD_SLOTS[index]!,
            row: index,
            rune_id: id,
            tree_id: undefined,
        })),
    ];
}

function legacyKeystone(
    entry: LolmixRecommendationEntry,
    keystoneId: number,
    dataset: Dataset | undefined,
): LolmixRuneKeystoneStats {
    // Summary rune pages carry the keystone's marginal numbers.
    return {
        id: keystoneId,
        name: lolmixRuneName(keystoneId, dataset),
        winRate: entry.overall_wr,
        pickRate: entry.overall_pr,
        games: entry.overall_n,
    };
}

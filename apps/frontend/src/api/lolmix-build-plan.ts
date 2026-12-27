// Types and a tolerant parser for the optional `build_plan` block of a LoLMix
// /analyze response (plan version 1). Malformed parts degrade to undefined or
// empty lists; an unknown version yields undefined. Never throws.
//
// Shares are 0-1 within-slot pick shares. Boots shares count only games that
// bought real boots. `wr_delta` compares an option with the rest of the same
// population. `wr_flag` marks the few gaps that go beyond the usual spread for
// that kind of decision, so most options have none; item slots 3 to 5 never
// do. It says how the option's players fared, not that the option is why.
//
// Everything from `shape` on (shapes, second_after_first, highlights, lobby,
// situational, boots.with_core, the lobby fields of the notes) came with a
// later server: each is optional and its absence means "nothing to say".

import {
    parseLolmixContrast,
    parseLolmixShape,
    type LolmixContrast,
    type LolmixShape,
} from "../components/lolmix/lolmix-evidence";

const LOLMIX_BUILD_PLAN_VERSION = 1;

type LolmixPlanWrFlag = "higher" | "lower";

type LolmixPlanOptionStats = {
    share: number;
    wr?: number;
    n?: number;
    wr_delta?: number;
    wr_se?: number;
    wr_flag?: LolmixPlanWrFlag;
};

type LolmixPlanItemOption = LolmixPlanOptionStats & {
    item_ids: number[];
    minute?: number;
};

type LolmixPlanSpellOption = LolmixPlanOptionStats & {
    spell_ids: number[];
};

type LolmixPlanSkillOption = LolmixPlanOptionStats & {
    // Letters: "QEWQQR" for the level 1-6 start, "QEW" for max order.
    sequence: string;
};

// How the picks of one decision are spread, and over how many options.
type LolmixPlanSpread = {
    shape?: LolmixShape;
    effective_options?: number;
};

type LolmixPlanChoice<T> = LolmixPlanSpread & {
    pick: T;
    alternatives: T[];
    games?: number;
    pick_source?: { slot: string; enemy_champion_id?: number };
};

// The boots bought in the games that had the plan's core.
type LolmixPlanBootsWithCore = {
    games?: number;
    options: LolmixPlanItemOption[];
    pick_share?: number;
    pick_fits: boolean;
};

type LolmixPlanBoots = LolmixPlanChoice<LolmixPlanItemOption> & {
    with_core?: LolmixPlanBootsWithCore;
    // "core_games": the most common boots do not go with the core, so the
    // choice and all its numbers come from the games with that core.
    chosen_among?: "all_games" | "core_games";
    // The choice this replaced, over all games. Only with "core_games".
    most_picked_overall?: LolmixPlanChoice<LolmixPlanItemOption> & {
        core_share?: number;
    };
};

type LolmixPlanFirstItem = LolmixPlanChoice<LolmixPlanItemOption> & {
    // The free support quest item.
    support_quest: boolean;
};

type LolmixPlanSecondAfterFirst = LolmixPlanChoice<LolmixPlanItemOption> & {
    first_item_ids: number[];
};

type LolmixPlanCore = LolmixPlanOptionStats &
    LolmixPlanSpread & {
        item_ids: number[];
        set_item_ids: number[];
        order_share?: number;
        minutes: (number | undefined)[];
        boots_position?: number;
        boots_position_shares: Record<string, number>;
        path_item_ids: number[];
        path_share?: number;
        path_minutes: (number | undefined)[];
    };

type LolmixPlanLaterSlot = LolmixPlanSpread & {
    slot: number;
    minute?: number;
    games?: number;
    options: LolmixPlanItemOption[];
};

type LolmixPlanAdaptationKind = "swap" | "more" | "less";
type LolmixPlanAdaptationSection =
    | "summoners"
    | "skills_start"
    | "starter"
    | "boots"
    | `item_${number}`;

export type LolmixPlanAdaptation = {
    section: LolmixPlanAdaptationSection;
    slot: string;
    enemy_champion_id?: number;
    kind: LolmixPlanAdaptationKind;
    applied: boolean;
    item_ids?: number[];
    spell_ids?: number[];
    sequence?: string;
    share_from: number;
    share_to: number;
    slot_games?: number;
    n?: number;
    wr?: number;
    wr_did?: number;
    wr_did_se?: number;
    wr_signal?: "better" | "worse";
    top_in_matchup: boolean;
    note?: string;
    // What becomes of the shift once all five enemies are counted.
    lobby_share?: number;
    lobby_effect?: LolmixPlanLobbyEffect;
    // The enemy slot pushing hardest the other way.
    lobby_against?: string;
    // True when the option is hardly ever bought with the plan's core.
    other_build?: boolean;
};

type LolmixPlanLobbyEffect = "holds" | "cancelled" | "reversed";

// Exactly one of the three is set, by the kind of decision.
export type LolmixPlanOptionIds = {
    item_ids?: number[];
    spell_ids?: number[];
    sequence?: string;
};

type LolmixPlanHighlightSection =
    | "summoners"
    | "skills_max_order"
    | "skills_start"
    | "starter"
    | "boots"
    | "first_item"
    | "second_after_first";

export type LolmixPlanHighlight = LolmixPlanOptionIds &
    LolmixPlanOptionStats & {
        type: LolmixContrast;
        section: LolmixPlanHighlightSection;
        // False when the option is too rare to be listed in the plan.
        in_plan: boolean;
    };

export type LolmixPlanLobbyChange = LolmixPlanOptionIds & {
    // "build": the lobby favours another way of building the champion.
    kind: "pick" | "build";
    share: number;
    lobby_share: number;
    confidence: "supported" | "leaning";
    // Enemy slots without whom nothing changes.
    rests_on: string[];
    wr_flag?: LolmixPlanWrFlag;
};

type LolmixPlanLobbyDecision = {
    options: (LolmixPlanOptionIds & { share: number; lobby_share: number })[];
    change?: LolmixPlanLobbyChange;
};

export type LolmixPlanLobbySection =
    | "summoners"
    | "skills_start"
    | "starter"
    | "boots";

const LOBBY_SECTIONS: readonly LolmixPlanLobbySection[] = [
    "summoners",
    "skills_start",
    "starter",
    "boots",
];

// An item bought clearly more or less often in this lobby, at any time in the
// game. It carries no win rate on purpose.
export type LolmixPlanSituationalItem = {
    item_ids: number[];
    kind: "more" | "less";
    share: number;
    lobby_share: number;
    by_enemy: Record<string, number>;
    in_plan: boolean;
};

export type LolmixBuildPlan = {
    version: 1;
    lane?: string;
    games?: number;
    wr?: number;
    enemies_used: { slot: string; champion_id?: number }[];
    enemies_known: number;
    enemies_total: number;
    auto_swap: boolean;
    summoners?: LolmixPlanChoice<LolmixPlanSpellOption>;
    skills?: {
        max_order?: LolmixPlanChoice<LolmixPlanSkillOption>;
        start?: LolmixPlanChoice<LolmixPlanSkillOption>;
    };
    starter?: LolmixPlanChoice<LolmixPlanItemOption>;
    core?: LolmixPlanCore;
    core_alternatives: LolmixPlanCore[];
    first_item?: LolmixPlanFirstItem;
    second_after_first?: LolmixPlanSecondAfterFirst;
    boots?: LolmixPlanBoots;
    later: LolmixPlanLaterSlot[];
    adaptations: LolmixPlanAdaptation[];
    highlights: LolmixPlanHighlight[];
    lobby: Partial<Record<LolmixPlanLobbySection, LolmixPlanLobbyDecision>>;
    situational?: {
        items: LolmixPlanSituationalItem[];
        other_build: LolmixPlanSituationalItem[];
    };
    notes: string[];
};

export function parseLolmixBuildPlan(
    value: unknown,
): LolmixBuildPlan | undefined {
    try {
        return parsePlan(value);
    } catch {
        return undefined;
    }
}

function parsePlan(value: unknown): LolmixBuildPlan | undefined {
    const record = asRecord(value);
    if (!record || record.version !== LOLMIX_BUILD_PLAN_VERSION) return;

    const enemiesUsed = list(record.enemies_used, (item) => {
        const enemy = asRecord(item);
        if (!enemy || typeof enemy.slot !== "string") return;
        return { slot: enemy.slot, champion_id: num(enemy.champion_id) };
    });
    const skills = asRecord(record.skills);
    const maxOrder = choice(skills?.max_order, skillOption);
    const start = choice(skills?.start, skillOption);

    return {
        version: 1,
        lane: str(record.lane),
        games: num(record.games),
        wr: num(record.wr),
        enemies_used: enemiesUsed,
        enemies_known: num(record.enemies_known) ?? enemiesUsed.length,
        enemies_total: num(record.enemies_total) ?? 5,
        auto_swap: record.auto_swap === true,
        summoners: choice(record.summoners, spellOption),
        skills:
            maxOrder || start
                ? { max_order: maxOrder, start: start }
                : undefined,
        starter: choice(record.starter, itemOption),
        core: core(record.core),
        core_alternatives: list(record.core_alternatives, core),
        first_item: firstItem(record.first_item),
        second_after_first: secondAfterFirst(record.second_after_first),
        boots: boots(record.boots),
        later: list(record.later, laterSlot),
        adaptations: list(record.adaptations, adaptation),
        highlights: list(record.highlights, highlight),
        lobby: lobby(record.lobby),
        situational: situational(record.situational),
        notes: list(record.notes, str),
    };
}

function stats(record: Record<string, unknown>) {
    const share = num(record.share);
    if (share === undefined) return;
    return {
        share,
        wr: num(record.wr),
        n: num(record.n),
        wr_delta: num(record.wr_delta),
        wr_se: num(record.wr_se),
        wr_flag: wrFlag(record.wr_flag),
    } satisfies LolmixPlanOptionStats;
}

function itemOption(value: unknown): LolmixPlanItemOption | undefined {
    const record = asRecord(value);
    const ids = record && ints(record.item_ids);
    const base = record && stats(record);
    if (!ids?.length || !base) return;
    return { ...base, item_ids: ids, minute: positive(record.minute) };
}

function spellOption(value: unknown): LolmixPlanSpellOption | undefined {
    const record = asRecord(value);
    const ids = record && ints(record.spell_ids);
    const base = record && stats(record);
    if (!ids?.length || !base) return;
    return { ...base, spell_ids: ids };
}

function skillOption(value: unknown): LolmixPlanSkillOption | undefined {
    const record = asRecord(value);
    const base = record && stats(record);
    const sequence = str(record?.sequence)?.toUpperCase();
    if (!base || !sequence || !/^[QWER]+$/.test(sequence)) return;
    return { ...base, sequence };
}

function choice<T>(
    value: unknown,
    parseOption: (value: unknown) => T | undefined,
): LolmixPlanChoice<T> | undefined {
    const record = asRecord(value);
    const pick = record && parseOption(record.pick);
    if (!record || !pick) return;
    const source = asRecord(record.pick_source);
    return {
        ...spread(record),
        pick,
        alternatives: list(record.alternatives, parseOption),
        games: num(record.games),
        pick_source:
            source && typeof source.slot === "string"
                ? {
                      slot: source.slot,
                      enemy_champion_id: num(source.enemy_champion_id),
                  }
                : undefined,
    };
}

function spread(record: Record<string, unknown>): LolmixPlanSpread {
    return {
        shape: parseLolmixShape(record.shape) ?? undefined,
        effective_options: positive(record.effective_options),
    };
}

function boots(value: unknown): LolmixPlanBoots | undefined {
    const record = asRecord(value);
    const picked = choice(value, itemOption);
    if (!record || !picked) return;
    const overall = choice(record.most_picked_overall, itemOption);
    const base: LolmixPlanBoots = {
        ...picked,
        chosen_among:
            record.chosen_among === "all_games" ||
            record.chosen_among === "core_games"
                ? record.chosen_among
                : undefined,
        most_picked_overall: overall && {
            ...overall,
            core_share: num(asRecord(record.most_picked_overall)?.core_share),
        },
    };
    const withCore = asRecord(record.with_core);
    if (!withCore || typeof withCore.pick_fits !== "boolean") return base;
    return {
        ...base,
        with_core: {
            games: num(withCore.games),
            options: list(withCore.options, itemOption),
            pick_share: num(withCore.pick_share),
            pick_fits: withCore.pick_fits,
        },
    };
}

function firstItem(value: unknown): LolmixPlanFirstItem | undefined {
    const base = choice(value, itemOption);
    return (
        base && {
            ...base,
            support_quest: asRecord(value)?.support_quest === true,
        }
    );
}

function secondAfterFirst(
    value: unknown,
): LolmixPlanSecondAfterFirst | undefined {
    const base = choice(value, itemOption);
    const firstIds = ints(asRecord(value)?.first_item_ids);
    if (!base || !firstIds?.length) return;
    return { ...base, first_item_ids: firstIds };
}

function core(value: unknown): LolmixPlanCore | undefined {
    const record = asRecord(value);
    const ids = record && ints(record.item_ids);
    const base = record && stats(record);
    if (!record || !ids?.length || !base) return;

    return {
        ...base,
        ...spread(record),
        item_ids: ids,
        set_item_ids:
            ints(record.set_item_ids) ?? [...ids].sort((a, b) => a - b),
        order_share: num(record.order_share),
        minutes: optionalNumbers(record.minutes, ids.length),
        boots_position: num(record.boots_position),
        boots_position_shares: numberRecord(record.boots_position_shares),
        path_item_ids: ints(record.path_item_ids) ?? [],
        path_share: num(record.path_share),
        path_minutes: optionalNumbers(
            record.path_minutes,
            ints(record.path_item_ids)?.length ?? 0,
        ),
    };
}

function laterSlot(value: unknown): LolmixPlanLaterSlot | undefined {
    const record = asRecord(value);
    const slot = num(record?.slot);
    if (!record || slot === undefined) return;
    const options = list(record.options, itemOption);
    if (options.length === 0) return;
    return {
        ...spread(record),
        slot,
        minute: positive(record.minute),
        games: num(record.games),
        options,
    };
}

function adaptation(value: unknown): LolmixPlanAdaptation | undefined {
    const record = asRecord(value);
    if (!record) return;
    const section = str(record.section);
    const slot = str(record.slot);
    const kind = record.kind;
    const shareFrom = num(record.share_from);
    const shareTo = num(record.share_to);
    if (
        !section ||
        !isAdaptationSection(section) ||
        !slot ||
        (kind !== "swap" && kind !== "more" && kind !== "less") ||
        shareFrom === undefined ||
        shareTo === undefined
    ) {
        return;
    }

    const ids = optionIds(record);
    if (!ids) return;
    const lobbyEffect = record.lobby_effect;

    return {
        section,
        slot,
        enemy_champion_id: num(record.enemy_champion_id),
        kind,
        applied: record.applied === true,
        ...ids,
        share_from: shareFrom,
        share_to: shareTo,
        slot_games: num(record.slot_games),
        n: num(record.n),
        wr: num(record.wr),
        wr_did: num(record.wr_did),
        wr_did_se: num(record.wr_did_se),
        wr_signal:
            record.wr_signal === "better" || record.wr_signal === "worse"
                ? record.wr_signal
                : undefined,
        top_in_matchup: record.top_in_matchup === true,
        note: str(record.note),
        lobby_share: num(record.lobby_share),
        lobby_effect:
            lobbyEffect === "holds" ||
            lobbyEffect === "cancelled" ||
            lobbyEffect === "reversed"
                ? lobbyEffect
                : undefined,
        lobby_against: str(record.lobby_against),
        other_build:
            typeof record.other_build === "boolean"
                ? record.other_build
                : undefined,
    };
}

function optionIds(
    record: Record<string, unknown>,
): LolmixPlanOptionIds | undefined {
    const itemIds = ints(record.item_ids);
    if (itemIds?.length) return { item_ids: itemIds };
    const spellIds = ints(record.spell_ids);
    if (spellIds?.length) return { spell_ids: spellIds };
    const sequence = str(record.sequence)?.toUpperCase();
    if (sequence && /^[QWER]+$/.test(sequence)) return { sequence };
}

function highlight(value: unknown): LolmixPlanHighlight | undefined {
    const record = asRecord(value);
    if (!record) return;
    const type = parseLolmixContrast(record.type);
    const section = str(record.section);
    const ids = optionIds(record);
    const base = stats(record);
    if (!type || !section || !isHighlightSection(section) || !ids || !base) {
        return;
    }
    return { ...base, ...ids, type, section, in_plan: record.in_plan === true };
}

function isHighlightSection(
    value: string,
): value is LolmixPlanHighlightSection {
    return (
        value === "summoners" ||
        value === "skills_max_order" ||
        value === "skills_start" ||
        value === "starter" ||
        value === "boots" ||
        value === "first_item" ||
        value === "second_after_first"
    );
}

function lobby(value: unknown): LolmixBuildPlan["lobby"] {
    const record = asRecord(value);
    const out: LolmixBuildPlan["lobby"] = {};
    for (const section of LOBBY_SECTIONS) {
        const decision = asRecord(record?.[section]);
        if (!decision) continue;
        out[section] = {
            options: list(decision.options, (item) => {
                const option = asRecord(item);
                const shares = option && lobbyShares(option);
                const ids = option && optionIds(option);
                return shares && ids ? { ...ids, ...shares } : undefined;
            }),
            change: lobbyChange(decision.change),
        };
    }
    return out;
}

function lobbyShares(record: Record<string, unknown>) {
    const share = num(record.share);
    const lobbyShare = num(record.lobby_share);
    if (share === undefined || lobbyShare === undefined) return;
    return { share, lobby_share: lobbyShare };
}

function lobbyChange(value: unknown): LolmixPlanLobbyChange | undefined {
    const record = asRecord(value);
    if (!record) return;
    const ids = optionIds(record);
    const shares = lobbyShares(record);
    const kind = record.kind;
    if (!ids || !shares || (kind !== "pick" && kind !== "build")) return;
    return {
        ...ids,
        ...shares,
        kind,
        // Anything but a clear "supported" is worded as uncertain.
        confidence: record.confidence === "supported" ? "supported" : "leaning",
        rests_on: list(record.rests_on, str),
        wr_flag: wrFlag(record.wr_flag),
    };
}

function situational(value: unknown): LolmixBuildPlan["situational"] {
    const record = asRecord(value);
    if (!record) return;
    return {
        items: list(record.items, situationalItem),
        other_build: list(record.other_build, situationalItem),
    };
}

function situationalItem(
    value: unknown,
): LolmixPlanSituationalItem | undefined {
    const record = asRecord(value);
    const ids = record && ints(record.item_ids);
    const shares = record && lobbyShares(record);
    if (!record || !ids?.length || !shares) return;
    if (record.kind !== "more" && record.kind !== "less") return;
    return {
        ...shares,
        item_ids: ids,
        kind: record.kind,
        by_enemy: numberRecord(record.by_enemy),
        in_plan: record.in_plan === true,
    };
}

function isAdaptationSection(
    value: string,
): value is LolmixPlanAdaptationSection {
    return (
        value === "summoners" ||
        value === "skills_start" ||
        value === "starter" ||
        value === "boots" ||
        /^item_\d+$/.test(value)
    );
}

function wrFlag(value: unknown): LolmixPlanWrFlag | undefined {
    return value === "higher" || value === "lower" ? value : undefined;
}

function list<T>(value: unknown, parse: (item: unknown) => T | undefined) {
    if (!Array.isArray(value)) return [];
    const out: T[] = [];
    for (const item of value) {
        const parsed = parse(item);
        if (parsed !== undefined) out.push(parsed);
    }
    return out;
}

function ints(value: unknown) {
    if (!Array.isArray(value)) return;
    if (!value.every((item) => Number.isInteger(item))) return;
    return value as number[];
}

function numberRecord(value: unknown) {
    const out: Record<string, number> = {};
    for (const [key, entry] of Object.entries(asRecord(value) ?? {})) {
        const parsed = num(entry);
        if (parsed !== undefined) out[key] = parsed;
    }
    return out;
}

function optionalNumbers(value: unknown, length: number) {
    const raw = Array.isArray(value) ? value : [];
    return Array.from({ length }, (_, index) => positive(raw[index]));
}

function num(value: unknown) {
    return typeof value === "number" && Number.isFinite(value)
        ? value
        : undefined;
}

function positive(value: unknown) {
    const parsed = num(value);
    return parsed !== undefined && parsed > 0 ? parsed : undefined;
}

function str(value: unknown) {
    return typeof value === "string" ? value : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    if (value == null || typeof value !== "object" || Array.isArray(value)) {
        return;
    }
    return value as Record<string, unknown>;
}

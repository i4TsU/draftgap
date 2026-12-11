// Types and a tolerant parser for the optional `build_plan` block of a LoLMix
// /analyze response (plan version 1). Malformed parts degrade to undefined or
// empty lists; an unknown version yields undefined. Never throws.
//
// Shares are 0-1 within-slot pick shares. Boots shares count only games that
// bought real boots. `wr_delta` compares an option with the rest of the same
// population; `wr_flag` is set only when that gap is material and significant.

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

type LolmixPlanChoice<T> = {
    pick: T;
    alternatives: T[];
    games?: number;
    pick_source?: { slot: string; enemy_champion_id?: number };
};

type LolmixPlanCore = LolmixPlanOptionStats & {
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

type LolmixPlanLaterSlot = {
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

type LolmixPlanAdaptation = {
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
    boots?: LolmixPlanChoice<LolmixPlanItemOption>;
    later: LolmixPlanLaterSlot[];
    adaptations: LolmixPlanAdaptation[];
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
        boots: choice(record.boots, itemOption),
        later: list(record.later, laterSlot),
        adaptations: list(record.adaptations, adaptation),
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

function core(value: unknown): LolmixPlanCore | undefined {
    const record = asRecord(value);
    const ids = record && ints(record.item_ids);
    const base = record && stats(record);
    if (!record || !ids?.length || !base) return;

    const positions: Record<string, number> = {};
    for (const [key, share] of Object.entries(
        asRecord(record.boots_position_shares) ?? {},
    )) {
        const parsed = num(share);
        if (parsed !== undefined) positions[key] = parsed;
    }

    return {
        ...base,
        item_ids: ids,
        set_item_ids:
            ints(record.set_item_ids) ?? [...ids].sort((a, b) => a - b),
        order_share: num(record.order_share),
        minutes: optionalNumbers(record.minutes, ids.length),
        boots_position: num(record.boots_position),
        boots_position_shares: positions,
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

    const itemIds = ints(record.item_ids);
    const spellIds = ints(record.spell_ids);
    const sequence = str(record.sequence)?.toUpperCase();
    const validSequence =
        sequence && /^[QWER]+$/.test(sequence) ? sequence : undefined;
    if (!itemIds?.length && !spellIds?.length && !validSequence) return;

    return {
        section,
        slot,
        enemy_champion_id: num(record.enemy_champion_id),
        kind,
        applied: record.applied === true,
        item_ids: itemIds?.length ? itemIds : undefined,
        spell_ids: spellIds?.length ? spellIds : undefined,
        sequence: validSequence,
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

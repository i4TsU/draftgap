// Parser for LoLMix's optional top-level `rune_recommendation` block.
//
// The block is additive (schema_version stays 1): the server omits it when it
// cannot compute one. Parsing never throws. An unknown `version` drops the
// whole block; malformed parts degrade to undefined or [] so one bad page does
// not hide the rest. Unknown `reason` / `source` strings are kept as strings.

export type LolmixRuneReason =
    | "most_played"
    | "draft_favoured"
    | "alt_keystone"
    | "alt_secondary"
    | "lolalytics_highest_win"
    | (string & {});

export type LolmixRuneSlotSource =
    | "observed"
    | "standard"
    | "voted"
    | "popularity"
    | "inferred"
    | "swapped"
    | (string & {});

export type LolmixRuneMatchupSuggestion = {
    rune_id: number;
    name: string | undefined;
    gain: number;
    z: number | undefined;
    applied: boolean;
};

export type LolmixRuneSlot = {
    // keystone | primary1-3 | secondary1-2 | shard_offense | shard_flex | shard_defense
    slot: string;
    // Row within the slot's tree (1-3 for minor runes, 0 for the keystone,
    // 0-2 for shards).
    row: number;
    rune_id: number;
    name: string | undefined;
    tree_id: number | undefined;
    source: LolmixRuneSlotSource | undefined;
    alternates: number[];
    matchup_suggestion: LolmixRuneMatchupSuggestion | undefined;
    swapped_from: number | undefined;
};

export type LolmixRuneKeystone = {
    id: number;
    name: string | undefined;
    // Keystone-level marginals: Lolalytics publishes no page-level numbers.
    wr: number | undefined;
    pr: number | undefined;
    n: number | undefined;
    draft_delta: number | undefined;
    draft_coverage: number | undefined;
};

export type LolmixRuneAdvantage = {
    total: number;
    level: number | undefined;
    draft: number | undefined;
    z: number | undefined;
};

export type LolmixRuneVariant = {
    id: string;
    kind: string;
    label: string | undefined;
    key: string | undefined;
    // Sent by newer servers: a highest-win variant of a derived page may use
    // another secondary tree than its page.
    primary_tree_id: number | undefined;
    secondary_tree_id: number | undefined;
    slots: LolmixRuneSlot[];
    differs_in: string[];
    keystone: LolmixRuneKeystone | undefined;
};

export type LolmixRunePage = {
    id: string;
    role: "recommended" | "alternative" | (string & {});
    label: string | undefined;
    reason: LolmixRuneReason | undefined;
    key: string | undefined;
    primary_tree_id: number;
    secondary_tree_id: number;
    slots: LolmixRuneSlot[];
    keystone: LolmixRuneKeystone | undefined;
    // Tree numbers are marginal over every keystone ("all_keystones"), not
    // this page's.
    secondary_tree:
        | {
              tree_id: number | undefined;
              share: number | undefined;
              scope: string | undefined;
          }
        | undefined;
    advantage: LolmixRuneAdvantage | undefined;
    switch_eligible: boolean;
    completion: string | undefined;
    sources: string[];
    variants: LolmixRuneVariant[];
};

export type LolmixRuneRecommendation = {
    version: 1;
    page_stats: string | undefined;
    default_page_id: string | undefined;
    draft:
        | {
              completeness: number | undefined;
              loaded_slots: string[];
              requested_slots: string[];
              failed_slots: string[];
          }
        | undefined;
    settings:
        | {
              keystone_switch_enabled: boolean | undefined;
              swap_enabled: boolean | undefined;
          }
        | undefined;
    pages: LolmixRunePage[];
};

export function parseLolmixRuneRecommendation(
    value: unknown,
): LolmixRuneRecommendation | undefined {
    try {
        const record = asRecord(value);
        if (!record || record.version !== 1) return;
        const pages = asArray(record.pages)
            .map(parsePage)
            .filter((page): page is LolmixRunePage => !!page);
        if (pages.length === 0) return;
        const draft = asRecord(record.draft);
        const settings = asRecord(record.settings);
        return {
            version: 1,
            page_stats: asString(record.page_stats),
            default_page_id: asString(record.default_page_id),
            draft: draft
                ? {
                      completeness: asNumber(draft.completeness),
                      loaded_slots: asStrings(draft.loaded_slots),
                      requested_slots: asStrings(draft.requested_slots),
                      failed_slots: asStrings(draft.failed_slots),
                  }
                : undefined,
            settings: settings
                ? {
                      keystone_switch_enabled: asBoolean(
                          settings.keystone_switch_enabled,
                      ),
                      swap_enabled: asBoolean(settings.swap_enabled),
                  }
                : undefined,
            pages,
        };
    } catch {
        return;
    }
}

function parsePage(value: unknown): LolmixRunePage | undefined {
    const record = asRecord(value);
    if (!record) return;
    const id = asString(record.id);
    const primaryTree = asNumber(record.primary_tree_id);
    const secondaryTree = asNumber(record.secondary_tree_id);
    const slots = parseSlots(record.slots);
    if (
        !id ||
        primaryTree === undefined ||
        secondaryTree === undefined ||
        !slots.some((slot) => slot.slot === "keystone")
    )
        return;
    const secondary = asRecord(record.secondary_tree);
    return {
        id,
        role: asString(record.role) ?? "alternative",
        label: asString(record.label),
        reason: asString(record.reason),
        key: asString(record.key),
        primary_tree_id: primaryTree,
        secondary_tree_id: secondaryTree,
        slots,
        keystone: parseKeystone(record.keystone),
        secondary_tree: secondary
            ? {
                  tree_id: asNumber(secondary.tree_id),
                  share: asNumber(secondary.share),
                  scope: asString(secondary.scope),
              }
            : undefined,
        advantage: parseAdvantage(record.advantage),
        switch_eligible: record.switch_eligible === true,
        completion: asString(record.completion),
        sources: asStrings(record.sources),
        variants: asArray(record.variants)
            .map(parseVariant)
            .filter((variant): variant is LolmixRuneVariant => !!variant),
    };
}

function parseVariant(value: unknown): LolmixRuneVariant | undefined {
    const record = asRecord(value);
    if (!record) return;
    const id = asString(record.id);
    const kind = asString(record.kind);
    const slots = parseSlots(record.slots);
    if (!id || !kind || slots.length === 0) return;
    return {
        id,
        kind,
        label: asString(record.label),
        key: asString(record.key),
        primary_tree_id: asNumber(record.primary_tree_id),
        secondary_tree_id: asNumber(record.secondary_tree_id),
        slots,
        differs_in: asStrings(record.differs_in),
        keystone: parseKeystone(record.keystone),
    };
}

function parseSlots(value: unknown): LolmixRuneSlot[] {
    return asArray(value)
        .map(parseSlot)
        .filter((slot): slot is LolmixRuneSlot => !!slot);
}

function parseSlot(value: unknown): LolmixRuneSlot | undefined {
    const record = asRecord(value);
    if (!record) return;
    const slot = asString(record.slot);
    const runeId = asInt(record.rune_id);
    if (!slot || runeId === undefined) return;
    return {
        slot,
        row: asInt(record.row) ?? 0,
        rune_id: runeId,
        name: asString(record.name),
        tree_id: asInt(record.tree_id),
        source: asString(record.source),
        alternates: asArray(record.alternates).flatMap((id) => {
            const parsed = asInt(id);
            return parsed === undefined ? [] : [parsed];
        }),
        matchup_suggestion: parseSuggestion(record.matchup_suggestion),
        swapped_from: asInt(record.swapped_from),
    };
}

function parseSuggestion(
    value: unknown,
): LolmixRuneMatchupSuggestion | undefined {
    const record = asRecord(value);
    if (!record) return;
    const runeId = asInt(record.rune_id);
    const gain = asNumber(record.gain);
    if (runeId === undefined || gain === undefined) return;
    return {
        rune_id: runeId,
        name: asString(record.name),
        gain,
        z: asNumber(record.z),
        applied: record.applied === true,
    };
}

function parseKeystone(value: unknown): LolmixRuneKeystone | undefined {
    const record = asRecord(value);
    if (!record) return;
    const id = asInt(record.id);
    if (id === undefined) return;
    return {
        id,
        name: asString(record.name),
        wr: asNumber(record.wr),
        pr: asNumber(record.pr),
        n: asNumber(record.n),
        draft_delta: asNumber(record.draft_delta),
        draft_coverage: asNumber(record.draft_coverage),
    };
}

function parseAdvantage(value: unknown): LolmixRuneAdvantage | undefined {
    const record = asRecord(value);
    if (!record) return;
    const total = asNumber(record.total);
    if (total === undefined) return;
    return {
        total,
        level: asNumber(record.level),
        draft: asNumber(record.draft),
        z: asNumber(record.z),
    };
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    return typeof value === "object" && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : undefined;
}

function asArray(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

function asString(value: unknown): string | undefined {
    return typeof value === "string" && value.length > 0 ? value : undefined;
}

function asStrings(value: unknown): string[] {
    return asArray(value).filter(
        (item): item is string => typeof item === "string",
    );
}

function asNumber(value: unknown): number | undefined {
    return typeof value === "number" && Number.isFinite(value)
        ? value
        : undefined;
}

function asInt(value: unknown): number | undefined {
    const number = asNumber(value);
    return number !== undefined && Number.isInteger(number)
        ? number
        : undefined;
}

function asBoolean(value: unknown): boolean | undefined {
    return typeof value === "boolean" ? value : undefined;
}

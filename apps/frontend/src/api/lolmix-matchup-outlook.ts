// Types and a tolerant parser for the optional `matchup_outlook` block of a
// LoLMix /analyze response: how the champion does against each enemy, compared
// with its other games in the lane. It describes the champion against the
// enemy and is no advice about runes or items. Older servers do not send it,
// and a malformed enemy is dropped. Never throws.

export type LolmixMatchupStanding =
    | "higher"
    | "lower"
    | "even"
    | "too_few_games";

export type LolmixMatchupOutlook = {
    // The champion's win rate and games in this lane, all opponents (0-1).
    base_wr?: number;
    base_n?: number;
    enemies: LolmixMatchupOutlookEnemy[];
};

export type LolmixMatchupOutlookEnemy = {
    // The matchup slot, as in the response's `enemies` list.
    slot: string;
    champion_id?: number;
    wr?: number;
    n?: number;
    // `wr` minus the win rate in the champion's other games, after shrinkage.
    shrunk_delta: number;
    // Its remaining uncertainty.
    sd?: number;
    standing: LolmixMatchupStanding;
};

const STANDINGS: readonly LolmixMatchupStanding[] = [
    "higher",
    "lower",
    "even",
    "too_few_games",
];

export function parseLolmixMatchupOutlook(
    value: unknown,
): LolmixMatchupOutlook | undefined {
    const record = asRecord(value);
    if (!record || !Array.isArray(record.enemies)) return;
    const enemies = record.enemies
        .map(parseEnemy)
        .filter((enemy) => enemy !== undefined);
    if (enemies.length === 0) return;
    return {
        base_wr: num(record.base_wr),
        base_n: num(record.base_n),
        enemies,
    };
}

function parseEnemy(value: unknown): LolmixMatchupOutlookEnemy | undefined {
    const record = asRecord(value);
    const shrunkDelta = num(record?.shrunk_delta);
    const standing = STANDINGS.find((name) => name === record?.standing);
    if (
        !record ||
        typeof record.slot !== "string" ||
        shrunkDelta === undefined ||
        !standing
    ) {
        return;
    }
    return {
        slot: record.slot,
        champion_id: num(record.champion_id),
        wr: num(record.wr),
        n: num(record.n),
        shrunk_delta: shrunkDelta,
        sd: num(record.sd),
        standing,
    };
}

function num(value: unknown) {
    return typeof value === "number" && Number.isFinite(value)
        ? value
        : undefined;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
    if (value == null || typeof value !== "object" || Array.isArray(value)) {
        return;
    }
    return value as Record<string, unknown>;
}

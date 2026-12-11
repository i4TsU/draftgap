// Stub owned by the runes workstream: the two export names are the contract.
export type LolmixRuneRecommendation = Record<string, unknown>;

export function parseLolmixRuneRecommendation(
    value: unknown,
): LolmixRuneRecommendation | undefined {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return undefined;
    }
    return value as LolmixRuneRecommendation;
}

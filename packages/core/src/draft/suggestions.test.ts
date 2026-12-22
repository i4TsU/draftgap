import { describe, expect, test } from "bun:test";
import { AnalyzeDraftConfig, analyzeDraft } from "./analysis";
import {
    RANK_OFFSETS_FIT_VERSION,
    withRankOffsets,
    type RankOffsets,
} from "./rank-offsets";
import { Suggestion, getSuggestions } from "./suggestions";
import {
    currentPatchOf,
    seeded,
    syntheticField,
} from "./testing/synthetic-dataset";
import { getStats } from "./utils";
import { Dataset } from "../models/dataset/Dataset";
import { Role, ROLES } from "../models/Role";
import { RiskLevel } from "../risk/risk-level";

const config = (
    riskLevel: RiskLevel = "medium",
    ignoreChampionWinrates = false,
): AnalyzeDraftConfig => ({ riskLevel, ignoreChampionWinrates, minGames: 0 });

// The way suggestions were computed before candidates were scored by their
// own terms: one whole-draft analysis per candidate.
function suggestionsByWholeDraft(
    dataset: Dataset,
    fullDataset: Dataset,
    team: Map<Role, string>,
    enemy: Map<Role, string>,
    analyzeConfig: AnalyzeDraftConfig,
) {
    const remainingRoles = ROLES.filter((role) => !team.has(role));
    const taken = new Set([...team.values(), ...enemy.values()]);
    const suggestions: Suggestion[] = [];
    for (const championKey of Object.keys(dataset.championData)) {
        if (taken.has(championKey)) continue;
        for (const role of remainingRoles) {
            if (
                (getStats(fullDataset, championKey, role).games / 30) * 7 <
                analyzeConfig.minGames
            )
                continue;
            team.set(role, championKey);
            const draftResult = analyzeDraft(
                dataset,
                fullDataset,
                team,
                enemy,
                analyzeConfig,
            );
            team.delete(role);
            suggestions.push({ championKey, role, draftResult });
        }
    }
    return suggestions.sort(
        (a, b) => b.draftResult.winrate - a.draftResult.winrate,
    );
}

function seededOffsets(dataset: Dataset, seed: number) {
    const random = seeded(seed);
    const byChampion: RankOffsets["byChampion"] = {};
    for (const championKey of Object.keys(dataset.championData)) {
        byChampion[championKey] = ROLES.map(() => random.normal() * 5);
    }
    return {
        version: dataset.version,
        date: dataset.date,
        fit: RANK_OFFSETS_FIT_VERSION,
        byChampion,
    } satisfies RankOffsets;
}

// Draft states from blind pick to last pick, picked from the field in order.
function states() {
    const pick = (roles: Role[], index: number) =>
        new Map(roles.map((role) => [role, `c${role}${index}`] as const));
    return [
        { team: pick([], 0), enemy: pick([], 1) },
        { team: pick([], 0), enemy: pick([Role.Middle], 1) },
        {
            team: pick([Role.Support], 0),
            enemy: pick([Role.Top, Role.Bottom], 1),
        },
        // Allies given out of role order, as a role swap leaves them.
        {
            team: pick([Role.Bottom, Role.Top, Role.Jungle], 0),
            enemy: pick([Role.Support, Role.Jungle, Role.Middle], 1),
        },
        {
            team: pick([Role.Support, Role.Top, Role.Middle, Role.Jungle], 2),
            enemy: pick([...ROLES].reverse(), 3),
        },
        {
            team: pick(
                [Role.Jungle, Role.Middle, Role.Bottom, Role.Support],
                4,
            ),
            enemy: pick([Role.Top, Role.Jungle, Role.Middle, Role.Bottom], 5),
        },
    ];
}

describe("getSuggestions against one whole-draft analysis per candidate", () => {
    const full = syntheticField(11);
    const current = currentPatchOf(full);
    const centred = withRankOffsets(full, seededOffsets(full, 5));

    for (const [name, fullDataset] of [
        ["without rank offsets", full],
        ["with rank offsets", centred],
    ] as const) {
        test(`${name}: same rows, same order, same numbers to the last bit`, () => {
            expect(fullDataset.rankOffsets !== undefined).toBe(
                name === "with rank offsets",
            );
            let rows = 0;
            for (const riskLevel of RiskLevel) {
                for (const ignore of [false, true]) {
                    for (const { team, enemy } of states()) {
                        const analyzeConfig = config(riskLevel, ignore);
                        const expected = suggestionsByWholeDraft(
                            current,
                            fullDataset,
                            new Map(team),
                            enemy,
                            analyzeConfig,
                        );
                        const actual = getSuggestions(
                            current,
                            fullDataset,
                            team,
                            enemy,
                            analyzeConfig,
                        );

                        expect(actual).toHaveLength(expected.length);
                        expected.forEach((row, i) => {
                            const got = actual[i]!;
                            expect(got.championKey).toBe(row.championKey);
                            expect(got.role).toBe(row.role);
                            expect(
                                Object.is(
                                    got.draftResult.totalRating,
                                    row.draftResult.totalRating,
                                ),
                            ).toBe(true);
                            expect(got.draftResult).toEqual(row.draftResult);
                            rows++;
                        });
                    }
                }
            }
            expect(rows).toBeGreaterThan(3000);
        });
    }

    test("the team is not touched", () => {
        const { team, enemy } = states()[3]!;
        const before = [...team.entries()];
        getSuggestions(current, full, team, enemy, config());
        expect([...team.entries()]).toEqual(before);
    });
});

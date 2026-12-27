import { describe, expect, test } from "bun:test";
import { analyzeDraft, type AnalyzeDraftConfig } from "../../draft/analysis";
import { getSuggestions } from "../../draft/suggestions";
import { getStats } from "../../draft/utils";
import { ROLES, type Role } from "../Role";
import { defaultChampionRoleData } from "./ChampionRoleData";
import type { Dataset } from "./Dataset";
import { packPairStats } from "./PackedPairStats";

const CHAMPIONS = ["266", "103", "84", "12", "32", "34", "1", "22"];
// Has pairs with other champions, but no data of its own.
const PAIR_ONLY_CHAMPION = "999";

function fakeCounts(...parts: number[]) {
    const seed = parts.reduce((hash, part) => (hash * 31 + part) % 9973, 7);
    // Some pairs are missing from the real dataset, so leave some out.
    if (seed % 7 === 0) return undefined;
    const games = 50 + (seed % 5000);
    // Published wins are not integers, because the rank bias is removed.
    return { games, wins: games * (0.4 + (seed % 101) / 500) };
}

function createDataset({ withPairs = true } = {}) {
    const dataset: Dataset = {
        version: "test",
        date: "",
        championData: {},
        itemData: {},
        runeData: {},
        runePathData: {},
        statShardData: {},
        summonerSpellData: {},
    };
    CHAMPIONS.forEach((key, champion) => {
        const statsByRole = Object.fromEntries(
            ROLES.map((role) => {
                const data = defaultChampionRoleData();
                Object.assign(data, fakeCounts(champion, role));
                return [role, data];
            }),
        ) as Record<Role, ReturnType<typeof defaultChampionRoleData>>;
        dataset.championData[key] = {
            id: key,
            key,
            name: key,
            i18n: {},
            statsByRole,
        };
        if (!withPairs) return;
        for (const role of ROLES) {
            for (const role2 of ROLES) {
                [...CHAMPIONS, PAIR_ONLY_CHAMPION].forEach((key2, other) => {
                    if (key === key2) return;
                    const pair = [champion, role, other, role2];
                    const matchup = fakeCounts(1, ...pair);
                    if (matchup) {
                        statsByRole[role].matchup[role2][key2] = {
                            championKey: key2,
                            ...matchup,
                        };
                    }
                    const duo = fakeCounts(2, ...pair);
                    if (duo && role !== role2) {
                        statsByRole[role].synergy[role2][key2] = {
                            championKey: key2,
                            ...duo,
                        };
                    }
                });
            }
        }
    });
    return dataset;
}

const team = new Map<Role, string>([
    [0, CHAMPIONS[0]!],
    [1, CHAMPIONS[1]!],
]);
const enemy = new Map<Role, string>([
    [1, CHAMPIONS[2]!],
    [2, CHAMPIONS[3]!],
    [4, CHAMPIONS[4]!],
]);
const config: AnalyzeDraftConfig = {
    ignoreChampionWinrates: false,
    riskLevel: "medium",
    minGames: 0,
};

describe("packPairStats", () => {
    test("getStats reads the same numbers from both forms", () => {
        const plain = createDataset();
        const packed = packPairStats(createDataset());
        expect(packed.pairs).toBeDefined();

        let found = 0;
        const keys = [...CHAMPIONS, PAIR_ONLY_CHAMPION, "unknown"];
        for (const key of keys) {
            for (const role of ROLES) {
                expect(getStats(packed, key, role)).toMatchObject({
                    games: getStats(plain, key, role).games,
                    wins: getStats(plain, key, role).wins,
                });
                for (const key2 of keys) {
                    for (const role2 of ROLES) {
                        const matchup = [role2, key2] as const;
                        const { games, wins } = getStats(
                            plain,
                            key,
                            role,
                            "matchup",
                            ...matchup,
                        );
                        expect(
                            getStats(packed, key, role, "matchup", ...matchup),
                        ).toEqual({ games, wins });
                        if (games > 0) found++;

                        if (role === role2) continue;
                        const duo = getStats(
                            plain,
                            key,
                            role,
                            "duo",
                            role2,
                            key2,
                        );
                        expect(
                            getStats(packed, key, role, "duo", role2, key2),
                        ).toEqual({ games: duo.games, wins: duo.wins });
                        if (duo.games > 0) found++;
                    }
                }
            }
        }
        expect(found).toBeGreaterThan(1000);
    });

    // The pair objects of a packed dataset are empty, so this also fails when
    // the analysis starts to read them directly instead of through getStats.
    test("the draft analysis gives the same result for both forms", () => {
        const current = createDataset({ withPairs: false });
        const plain = createDataset();
        const packed = packPairStats(createDataset());

        const draft = analyzeDraft(current, plain, team, enemy, config);
        expect(draft.allyDuoRating.duoResults[0]!.games).toBeGreaterThan(0);
        expect(analyzeDraft(current, packed, team, enemy, config)).toEqual(
            draft,
        );

        const suggestions = getSuggestions(current, plain, team, enemy, config);
        expect(suggestions.length).toBeGreaterThan(0);
        expect(getSuggestions(current, packed, team, enemy, config)).toEqual(
            suggestions,
        );
    });

    test("a dataset without pairs is left as it is", () => {
        const dataset = packPairStats(createDataset({ withPairs: false }));
        expect(dataset).toEqual(createDataset({ withPairs: false }));
        expect(dataset.pairs).toBeUndefined();
    });

    test("counts that do not fit the table leave the dataset as it is", () => {
        for (const games of [0.5, -1, 2 ** 32]) {
            const create = () => {
                const dataset = createDataset();
                const [key, key2] = CHAMPIONS as [string, string];
                dataset.championData[key]!.statsByRole[0].matchup[0][key2] = {
                    championKey: key2,
                    games,
                    wins: 0,
                };
                return dataset;
            };
            expect(packPairStats(create())).toEqual(create());
        }
    });
});

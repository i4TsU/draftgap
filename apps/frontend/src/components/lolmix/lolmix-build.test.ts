/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type {
    LolmixAnalyzeResponse,
    LolmixRecommendationEntry,
} from "../../api/lolmix-api";
import { parseLolmixBuildPlan } from "../../api/lolmix-build-plan";
import {
    decodeCompositeIds,
    greedySkillStart,
    lolmixBuildView,
} from "./lolmix-build";

const dataset = {
    version: "15.24.1",
    date: "2026-12-01",
    championData: {
        "238": { id: "Zed", key: "238", name: "Zed" },
    },
    itemData: {
        1055: { id: 1055, name: "Doran's Blade", gold: 450 },
        2003: { id: 2003, name: "Health Potion", gold: 50 },
        3006: { id: 3006, name: "Berserker's Greaves", gold: 1100 },
        3047: { id: 3047, name: "Plated Steelcaps", gold: 1200 },
        3031: { id: 3031, name: "Infinity Edge", gold: 3450 },
        6673: { id: 6673, name: "Immortal Shieldbow", gold: 3000 },
        3153: { id: 3153, name: "Blade of The Ruined King", gold: 3200 },
        6333: { id: 6333, name: "Death's Dance", gold: 3300 },
        3026: { id: 3026, name: "Guardian Angel", gold: 3200 },
    },
    runeData: {},
    runePathData: {},
    statShardData: {},
    summonerSpellData: {
        3: { id: "SummonerExhaust", key: 3, name: "Exhaust" },
        4: { id: "SummonerFlash", key: 4, name: "Flash" },
        14: { id: "SummonerDot", key: 14, name: "Ignite" },
    },
} as unknown as Dataset;

const base: LolmixAnalyzeResponse = {
    schema_version: 1,
    champion_id: 157,
    champion_name: "Yasuo",
    lane: "middle",
    patch: "30",
    tier: "emerald_plus",
    queue: 420,
    region: "all",
    top_n: 8,
    sections_requested: null,
    sections_returned: [],
    enemies: [
        {
            champion_id: 238,
            champion_name: "Zed",
            lane: "middle",
            slot: "lane",
        },
        { champion_id: 122, champion_name: "Darius", lane: "top", slot: "top" },
    ],
    warnings: [],
    sections: [],
};

const entry = (
    section: string,
    id: number,
    pr: number,
    overrides: Partial<LolmixRecommendationEntry> = {},
): LolmixRecommendationEntry => ({
    id,
    name: `${section} ${id}`,
    section,
    score: 0,
    overall_wr: 0.5,
    overall_pr: pr,
    overall_delta: 0,
    overall_n: Math.round(pr * 100_000),
    combined_wr: 0.5,
    combined_pr: pr,
    min_delta: 0,
    max_delta: 0,
    total_n_max: Math.round(pr * 100_000),
    per_matchup: {},
    ...overrides,
});

const plan = parseLolmixBuildPlan({
    version: 1,
    games: 463579,
    enemies_used: [
        { slot: "lane", champion_id: 238 },
        { slot: "top", champion_id: 122 },
    ],
    enemies_known: 2,
    enemies_total: 5,
    auto_swap: false,
    summoners: {
        pick: { spell_ids: [4, 14], share: 0.518, wr: 0.513, n: 240215 },
        alternatives: [{ spell_ids: [3, 4], share: 0.416 }],
    },
    skills: {
        max_order: { pick: { sequence: "QEW", share: 0.97 }, alternatives: [] },
        start: {
            pick: { sequence: "QEWQQR", share: 0.58 },
            alternatives: [{ sequence: "EQWQQR", share: 0.27 }],
        },
    },
    starter: {
        pick: { item_ids: [1055, 2003], share: 0.79 },
        alternatives: [],
    },
    core: {
        item_ids: [6673, 3031],
        set_item_ids: [3031, 6673],
        share: 0.455,
        wr: 0.556,
        wr_flag: "higher",
        minutes: [13, 20],
        boots_position: 1,
        boots_position_shares: { "1": 0.94 },
        path_item_ids: [3006, 6673, 3031],
        path_share: 0.93,
        path_minutes: [7, null, null],
    },
    core_alternatives: [
        {
            item_ids: [3153, 6673],
            share: 0.19,
            wr_flag: "lower",
            minutes: [14, 20],
            path_item_ids: [3006, 3153, 6673],
        },
    ],
    boots: {
        pick: { item_ids: [3006], share: 0.938, minute: 7 },
        alternatives: [],
    },
    later: [
        {
            slot: 3,
            minute: 26,
            options: [{ item_ids: [6333], share: 0.39, wr_flag: "higher" }],
        },
    ],
    adaptations: [
        {
            section: "summoners",
            slot: "lane",
            enemy_champion_id: 238,
            kind: "more",
            applied: false,
            spell_ids: [3, 4],
            share_from: 0.416,
            share_to: 0.504,
            wr_signal: "worse",
            wr_did: -0.02,
            top_in_matchup: true,
        },
        {
            section: "boots",
            slot: "lane",
            enemy_champion_id: 238,
            kind: "more",
            applied: false,
            item_ids: [3047],
            share_from: 0.013,
            share_to: 0.052,
            top_in_matchup: false,
        },
    ],
    notes: [],
})!;

describe("lolmixBuildView from a build plan", () => {
    const view = lolmixBuildView({ ...base, build_plan: plan }, dataset)!;

    test("marks the source and the known enemies", () => {
        expect(view.source).toBe("plan");
        expect(view.shareBasis).toBe("slot");
        expect(view.enemiesLabel).toBe("2 of 5 enemies known");
    });

    // The server's `enemies_known` leaves out an enemy whose page failed.
    test("a failed matchup page does not make an enemy unknown", () => {
        const label = (enemies: typeof base.enemies, enemies_known: number) =>
            lolmixBuildView(
                {
                    ...base,
                    enemies,
                    build_plan: { ...plan, enemies_known },
                },
                dataset,
            )!.enemiesLabel;
        expect(label(base.enemies, 1)).toBe("2 of 5 enemies known, 1 loaded");
        expect(label(base.enemies.slice(0, 1), 0)).toBe(
            "1 of 5 enemies known, 0 loaded",
        );
        expect(label([], 0)).toBe("0 of 5 enemies known");
    });

    test("resolves names and icons from the dataset", () => {
        expect(view.summonerSpellIds).toEqual([4, 14]);
        expect(view.summoners?.pick.spells.map((spell) => spell.name)).toEqual([
            "Flash",
            "Ignite",
        ]);
        expect(view.summoners?.pick.spells[0].iconUrl).toBe(
            "https://ddragon.leagueoflegends.com/cdn/15.24.1/img/spell/SummonerFlash.png",
        );
        expect(view.starter?.pick.items[0]).toEqual({
            id: 1055,
            name: "Doran's Blade",
            iconUrl:
                "https://ddragon.leagueoflegends.com/cdn/15.24.1/img/item/1055.png",
        });
    });

    test("exposes the level 1-6 sequence and max order", () => {
        expect(view.skills.sequence).toEqual(["Q", "E", "W", "Q", "Q", "R"]);
        expect(view.skills.maxOrderSequence).toEqual(["Q", "E", "W"]);
    });

    test("lays out the core path with boots and minutes", () => {
        expect(view.core?.items.map((item) => item.id)).toEqual([6673, 3031]);
        expect(
            view.core?.path.map((item) => [item.id, item.minute, item.isBoots]),
        ).toEqual([
            [3006, 7, true],
            [6673, 13, false],
            [3031, 20, false],
        ]);
        expect(view.core?.wrFlag).toBe("higher");
        expect(view.coreAlternatives[0].wrFlag).toBe("lower");
        expect(view.later[0].options[0].items[0].name).toBe("Death's Dance");
    });

    test("names the enemy behind each adaptation", () => {
        const [summoners, boots] = view.adaptations;
        expect(summoners.text).toBe("top pick vs Zed");
        expect(summoners.label).toBe("Exhaust + Flash");
        expect(summoners.enemy.championKey).toBe("238");
        expect(summoners.wrSignal).toBe("worse");
        expect(summoners.wrDid).toBe(-0.02);
        expect(boots.text).toBe("more common vs Zed");
        expect(boots.sectionLabel).toBe("Boots");
        expect(boots.wrSignal).toBeUndefined();
    });

    test("says why the core is missing when boots were unknown", () => {
        expect(view.coreNote).toBeUndefined();
        const noBoots = lolmixBuildView(
            {
                ...base,
                build_plan: {
                    ...plan,
                    core: undefined,
                    core_alternatives: [],
                    boots: undefined,
                    notes: ["core_omitted_boots_unknown"],
                },
            },
            dataset,
        )!;
        expect(noBoots.core).toBeUndefined();
        expect(noBoots.coreNote).toBe("boots_unknown");
    });

    test("works without a dataset", () => {
        const bare = lolmixBuildView({ ...base, build_plan: plan }, undefined)!;
        expect(bare.starter?.pick.items[0]).toEqual({
            id: 1055,
            name: "Item 1055",
            iconUrl: undefined,
        });
        expect(bare.adaptations[0].enemy.name).toBe("Zed");
        expect(bare.adaptations[0].enemy.championKey).toBeUndefined();
    });
});

describe("lolmixBuildView fallback for older servers", () => {
    const legacy: LolmixAnalyzeResponse = {
        ...base,
        warnings: [{ slot: "top", error_type: "HTTPError", message: "x" }],
        sections: [
            {
                name: "summoners",
                entries: [
                    // A rare high-score pair must not win.
                    entry("summoners", 40006, 0.007, { score: 0.09 }),
                    entry("summoners", 40014, 0.52),
                    entry("summoners", 30004, 0.42),
                ],
            },
            {
                name: "starters",
                entries: [
                    entry("starters", 10552003, 0.12),
                    entry("starters", 108620032003, 0.79),
                ],
            },
            {
                name: "boots",
                entries: [
                    entry("boots", 9999, 0.95),
                    entry("boots", 3006, 0.9),
                    entry("boots", 3047, 0.02),
                ],
            },
            {
                name: "skill_order",
                entries: [
                    entry("skill_order", 1, 0.02, { name: "EQW" }),
                    entry("skill_order", 2, 0.97, { name: "QEW" }),
                ],
            },
            {
                name: "skill_early",
                entries: [
                    ["L1 Q", 0.6],
                    ["L1 E", 0.4],
                    ["L2 Q", 0.7], // illegal: Q rank 2 needs level 3
                    ["L2 E", 0.25],
                    ["L2 W", 0.05],
                    ["L3 W", 0.8],
                    ["L4 Q", 0.9],
                    ["L5 Q", 0.9],
                    ["L5 R", 0.05], // illegal before level 6
                    ["L6 R", 0.99],
                ].map(([name, pr], index) =>
                    entry("skill_early", index + 1, pr as number, {
                        name: name as string,
                    }),
                ),
            },
            {
                name: "full_build",
                entries: [
                    entry("full_build", 300666733031, 0.3),
                    entry("full_build", 667330063031, 0.05),
                    entry("full_build", 300631536673, 0.1),
                ],
            },
            {
                name: "third_item",
                entries: [
                    entry("third_item", 3031, 0.2), // core item
                    entry("third_item", 6333, 0.18),
                    entry("third_item", 3026, 0.01),
                ],
            },
            {
                name: "fourth_item",
                entries: [
                    entry("fourth_item", 6333, 0.08), // already 3rd
                    entry("fourth_item", 3026, 0.05),
                ],
            },
        ],
    };
    const view = lolmixBuildView(legacy, dataset)!;

    test("picks by popularity and counts enemies without failed fetches", () => {
        expect(view.source).toBe("fallback");
        expect(view.shareBasis).toBe("games");
        expect(view.summonerSpellIds).toEqual([4, 14]);
        expect(view.summoners?.alternatives[0].spellIds).toEqual([3, 4]);
        expect(view.starter?.pick.items.map((item) => item.id)).toEqual([
            1086, 2003, 2003,
        ]);
        expect(view.skills.maxOrderSequence).toEqual(["Q", "E", "W"]);
        expect(view.enemiesLabel).toBe("2 of 5 enemies known, 1 loaded");
        expect(view.adaptations).toEqual([]);
    });

    test("excludes pseudo boots", () => {
        expect(view.boots?.pick.items[0].id).toBe(3006);
    });

    test("derives a legal level 1-6 start from the skill grid", () => {
        expect(view.skills.sequence).toEqual(["Q", "E", "W", "Q", "Q", "R"]);
    });

    test("merges core permutations and de-duplicates later slots", () => {
        expect(view.core?.items.map((item) => item.id)).toEqual([6673, 3031]);
        expect(view.core?.share).toBeCloseTo(0.35);
        expect(view.core?.bootsPosition).toBe(1);
        expect(view.coreAlternatives.map((core) => core.items[0].id)).toEqual([
            3153,
        ]);
        expect(
            view.later.map((slot) => slot.options.map((o) => o.items[0].id)),
        ).toEqual([[6333], [3026]]);
    });

    test("leaves the core out when the boots list is missing", () => {
        for (const boots of [
            [],
            [{ name: "boots", entries: [entry("boots", 9999, 0.95)] }],
        ]) {
            const noBoots = lolmixBuildView(
                {
                    ...legacy,
                    sections: [
                        ...legacy.sections.filter(
                            (section) => section.name !== "boots",
                        ),
                        ...boots,
                    ],
                },
                dataset,
            )!;

            // Not [3006, 6673]: Berserker's Greaves is not a core item.
            expect(noBoots.core).toBeUndefined();
            expect(noBoots.coreAlternatives).toEqual([]);
            expect(noBoots.coreNote).toBe("boots_unknown");
            expect(noBoots.summonerSpellIds).toEqual([4, 14]);
        }
        expect(view.coreNote).toBeUndefined();
    });

    test("names the boots pick in the core path when two boots are close", () => {
        // Steelcaps are the boots pick (45% vs 42%), but the single most
        // common build row is Mercury's bought second.
        const split = lolmixBuildView(
            {
                ...legacy,
                sections: [
                    ...legacy.sections.filter(
                        (section) =>
                            section.name !== "boots" &&
                            section.name !== "full_build",
                    ),
                    {
                        name: "boots",
                        entries: [
                            entry("boots", 3111, 0.42),
                            entry("boots", 3047, 0.45),
                        ],
                    },
                    {
                        name: "full_build",
                        entries: [
                            entry("full_build", 667331113031, 0.2),
                            entry("full_build", 304766733031, 0.15),
                            entry("full_build", 311166733031, 0.1),
                        ],
                    },
                ],
            },
            dataset,
        )!;

        expect(split.boots?.pick.items[0].id).toBe(3047);
        expect(split.core?.items.map((item) => item.id)).toEqual([6673, 3031]);
        // Boots first in 25% of games against second in 20%.
        expect(split.core?.bootsPosition).toBe(1);
        expect(split.core?.path.map((step) => step.id)).toEqual([
            3047, 6673, 3031,
        ]);
        expect(split.core?.path.map((step) => step.isBoots)).toEqual([
            true,
            false,
            false,
        ]);
        expect(split.core?.pathShare).toBeCloseTo(0.25 / 0.45);
    });

    test("uses the legacy sections when a plan has no usable parts", () => {
        const empty = parseLolmixBuildPlan({ version: 1, enemies_known: 1 })!;
        const fromEmptyPlan = lolmixBuildView(
            { ...legacy, build_plan: empty },
            dataset,
        )!;
        expect(fromEmptyPlan.source).toBe("fallback");
        expect(fromEmptyPlan.summonerSpellIds).toEqual([4, 14]);
    });

    test("returns undefined when nothing build-related is present", () => {
        expect(lolmixBuildView(base, dataset)).toBeUndefined();
    });
});

describe("fallback helpers", () => {
    test("decodes legacy composite ids", () => {
        expect(decodeCompositeIds(40014)).toEqual([4, 14]);
        expect(decodeCompositeIds(108620032003)).toEqual([1086, 2003, 2003]);
        expect(decodeCompositeIds(3006)).toEqual([3006]);
        expect(decodeCompositeIds(30000)).toBeUndefined();
        expect(decodeCompositeIds(Number.MAX_SAFE_INTEGER + 2)).toBeUndefined();
    });

    test("lets champions that rank R early level it like a basic", () => {
        const sequence = greedySkillStart({
            name: "skill_early",
            entries: [
                ["L1 R", 0.7],
                ["L2 Q", 0.6],
                ["L3 R", 0.6],
                ["L4 W", 0.6],
                ["L5 R", 0.6],
                ["L6 E", 0.6],
            ].map(([name, pr], index) =>
                entry("skill_early", index + 1, pr as number, {
                    name: name as string,
                }),
            ),
        });
        expect(sequence).toEqual(["R", "Q", "R", "W", "R", "E"]);
    });
});

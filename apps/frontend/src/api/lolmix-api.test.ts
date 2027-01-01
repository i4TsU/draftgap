/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type { ChampionData } from "@draftgap/core/src/models/dataset/ChampionData";
import { Role } from "@draftgap/core/src/models/Role";
import {
    LOLMIX_DEFAULT_TOP_N,
    LOLMIX_RECOMMENDATION_SECTIONS,
    LOLMIX_REQUEST_SECTIONS,
    type LolmixAnalyzeRequest,
    buildLolmixAnalyzeRequest,
    checkLolmixConnection,
    createLolmixConnectionController,
    fetchLolmixRecommendations,
    lolmixAnalyzeEndpoint,
    lolmixHealthEndpoint,
    lolmixServerConfig,
    parseLolmixResponse,
    withLolmixItemPath,
    roleToLolmixLane,
} from "./lolmix-api";
import { parseLolmixBuildPlan } from "./lolmix-build-plan";
import { lolmixLockedTeam } from "../components/lolmix/lolmix-refresh";

const champion = (key: number, id: string, name: string): ChampionData => ({
    id,
    key: String(key),
    name,
    i18n: {},
    statsByRole: {} as ChampionData["statsByRole"],
});

const dataset = {
    version: "15.24",
    date: "2026-06-20",
    championData: {
        "64": champion(64, "LeeSin", "Lee Sin"),
        "122": champion(122, "Darius", "Darius"),
        "157": champion(157, "Yasuo", "Yasuo"),
        "238": champion(238, "Zed", "Zed"),
    },
    itemData: {},
    runeData: {},
    runePathData: {},
    statShardData: {},
    summonerSpellData: {},
} as Dataset;

const emptyPick = {
    championKey: undefined,
    role: undefined,
    hover: false,
};

const minimalResponse = {
    schema_version: 1,
    champion_id: 157,
    champion_name: "Yasuo",
    lane: "middle",
    patch: "30",
    tier: "emerald_plus",
    queue: 420,
    region: "all",
    top_n: 8,
    sections_requested: ["summoners"],
    sections_returned: ["summoners"],
    enemies: [
        {
            champion_id: 122,
            champion_name: "Darius",
            lane: "top",
            slot: "top",
        },
    ],
    warnings: [
        {
            slot: "top",
            enemy_name: "Darius",
            error_type: "ValueError",
            message: "partial fetch failed",
        },
    ],
    sections: [
        {
            name: "summoners",
            entries: [
                {
                    id: 4,
                    name: "Flash + Ignite",
                    section: "summoners",
                    score: 0.034,
                    overall_wr: 0.512,
                    overall_pr: 0.42,
                    overall_delta: 0.012,
                    overall_n: 1200,
                    combined_wr: 0.527,
                    combined_pr: 0.433,
                    context_wr: 0.541,
                    context_delta: 0.029,
                    context_pr: 0.39,
                    context_coverage: 0.67,
                    min_delta: -0.02,
                    max_delta: 0.04,
                    total_n_max: 1600,
                    per_matchup: {
                        top: {
                            id: 4,
                            name: "Flash + Ignite",
                            wr: 0.54,
                            pr: 0.4,
                            delta1: 0.02,
                            delta2: 0.01,
                            n: 500,
                        },
                    },
                },
            ],
        },
    ],
};

const healthResponse = () =>
    new Response(
        JSON.stringify({
            status: "ok",
            app: "lolmix",
            schema_version: 1,
            version: "0.1.0",
        }),
        {
            status: 200,
            headers: { "Content-Type": "application/json" },
        },
    );

describe("roleToLolmixLane", () => {
    test("maps every DraftGap role to the lolmix lane name", () => {
        expect(roleToLolmixLane(Role.Top)).toBe("top");
        expect(roleToLolmixLane(Role.Jungle)).toBe("jungle");
        expect(roleToLolmixLane(Role.Middle)).toBe("middle");
        expect(roleToLolmixLane(Role.Bottom)).toBe("bottom");
        expect(roleToLolmixLane(Role.Support)).toBe("support");
    });
});

describe("buildLolmixAnalyzeRequest", () => {
    test("sends the minimum pick rate as it is set, also when it is off", () => {
        for (const minShare of [0, 0.05]) {
            const result = buildLolmixAnalyzeRequest({
                minShare,
                buildPick: { team: "ally", index: 0 },
                allyTeam: [{ championKey: "157", role: Role.Middle }],
                opponentTeam: [{ championKey: "122", role: Role.Top }],
                allyTeamComp: new Map([[Role.Middle, "157"]]),
                opponentTeamComp: new Map([[Role.Top, "122"]]),
                dataset,
            });
            expect(result.ok && result.payload.min_share).toBe(minShare);
        }
    });

    test("constructs a server payload from locked DraftGap picks", () => {
        const result = buildLolmixAnalyzeRequest({
            minShare: 0.01,
            buildPick: { team: "ally", index: 0 },
            allyTeam: [
                { championKey: "157", role: Role.Middle },
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
            ],
            opponentTeam: [
                { championKey: "122", role: Role.Top },
                { championKey: "64", role: Role.Jungle, hover: true },
                { championKey: "238", role: undefined },
                emptyPick,
                emptyPick,
            ],
            allyTeamComp: new Map([[Role.Middle, "157"]]),
            opponentTeamComp: new Map([
                [Role.Top, "122"],
                [Role.Middle, "238"],
            ]),
            dataset,
        });

        expect(result.ok).toBe(true);
        if (!result.ok) return;

        expect(result.payload).toEqual({
            my_champion_id: 157,
            my_lane: "middle",
            enemies: [
                { champion_id: 122, lane: "top" },
                { champion_id: 238, lane: "middle" },
            ],
            tier: "all",
            patch: "30",
            top_n: LOLMIX_DEFAULT_TOP_N,
            sections: [...LOLMIX_REQUEST_SECTIONS],
            use_cache: true,
            min_share: 0.01,
            item_path: {},
        });
    });

    test("carries the player's own items and leaves the rest as it is", () => {
        const request = {
            ok: true as const,
            payload: {
                my_champion_id: 157,
                my_lane: "middle" as const,
                enemies: [],
                tier: "all",
                patch: "30",
                top_n: LOLMIX_DEFAULT_TOP_N,
                sections: [...LOLMIX_REQUEST_SECTIONS],
                use_cache: true,
                min_share: 0.01,
                item_path: {},
            },
            championKey: "157",
            championName: "Yasuo",
            lane: "middle" as const,
            enemyCount: 0,
        };
        expect(withLolmixItemPath(request, { item_1: 3153 })).toEqual({
            ...request,
            payload: { ...request.payload, item_path: { item_1: 3153 } },
        });

        const invalid = {
            ok: false as const,
            reason: "missing-dataset" as const,
            message: "no data",
        };
        expect(withLolmixItemPath(invalid, { item_1: 3153 })).toBe(invalid);
    });

    test("asks for the build plan and the win-rate tables with their pseudo-sections", () => {
        expect([...LOLMIX_REQUEST_SECTIONS]).toEqual([
            ...LOLMIX_RECOMMENDATION_SECTIONS,
            "build_plan",
            "win_tables",
        ]);
    });

    test("requests visible recommendations and rune backing metric sections", () => {
        expect([...LOLMIX_RECOMMENDATION_SECTIONS]).toEqual([
            "summoners",
            "rune_page",
            "keystones",
            "runes_primary",
            "runes_secondary",
            "stat_shards",
            "skill_early",
            "starters",
            "first_completed_item",
            "boots",
            "second_item",
            "third_item",
            "fourth_item",
            "winning_items",
            "skill_order",
            "full_build",
        ]);
    });

    test("does not request builds for a hovered champion", () => {
        const result = buildLolmixAnalyzeRequest({
            minShare: 0.01,
            buildPick: { team: "ally", index: 0 },
            allyTeam: [
                { championKey: "157", role: Role.Middle, hover: true },
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
            ],
            opponentTeam: [
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
            ],
            allyTeamComp: new Map([[Role.Middle, "157"]]),
            opponentTeamComp: new Map(),
            dataset,
        });

        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.reason).toBe("missing-selected-champion");
    });

    test("sends the same request while an enemy clicks through champions", () => {
        const request = (clicked: string) =>
            buildLolmixAnalyzeRequest({
                minShare: 0.01,
                buildPick: { team: "ally", index: 0 },
                allyTeam: lolmixLockedTeam(
                    [{ championKey: "157", role: Role.Middle, hover: false }],
                    [],
                ),
                opponentTeam: lolmixLockedTeam(
                    [
                        { championKey: "122", role: Role.Top, hover: false },
                        { championKey: clicked, role: undefined, hover: false },
                    ],
                    [undefined, clicked],
                ),
                allyTeamComp: new Map([[Role.Middle, "157"]]),
                opponentTeamComp: new Map([[Role.Top, "122"]]),
                dataset,
            });

        const first = request("64");
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        expect(first.payload.enemies).toEqual([
            { champion_id: 122, lane: "top" },
        ]);
        expect(request("238")).toEqual(first);
    });

    test("does not send hover-only opponent champions", () => {
        const result = buildLolmixAnalyzeRequest({
            minShare: 0.01,
            buildPick: { team: "ally", index: 0 },
            allyTeam: [
                { championKey: "157", role: Role.Middle },
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
            ],
            opponentTeam: [
                { championKey: "64", role: Role.Jungle, hover: true },
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
            ],
            allyTeamComp: new Map([[Role.Middle, "157"]]),
            opponentTeamComp: new Map([[Role.Jungle, "64"]]),
            dataset,
        });

        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.payload.enemies).toEqual([]);
    });

    test("reports incomplete selected draft state before fetching", () => {
        const result = buildLolmixAnalyzeRequest({
            minShare: 0.01,
            buildPick: { team: "ally", index: 0 },
            allyTeam: [
                { championKey: "157", role: undefined },
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
            ],
            opponentTeam: [
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
                emptyPick,
            ],
            allyTeamComp: new Map(),
            opponentTeamComp: new Map(),
            dataset,
        });

        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.reason).toBe("missing-selected-role");
    });
});

describe("fetchLolmixRecommendations", () => {
    test("returns unavailable when the server cannot be reached", async () => {
        const result = await fetchLolmixRecommendations(
            "http://127.0.0.1:8765/analyze",
            {
                my_champion_id: 157,
                my_lane: "middle",
                enemies: [],
                tier: "all",
                patch: "30",
                top_n: LOLMIX_DEFAULT_TOP_N,
                sections: [...LOLMIX_RECOMMENDATION_SECTIONS],
                use_cache: true,
                min_share: 0.01,
                item_path: {},
            },
            async () => {
                throw new TypeError("Failed to fetch");
            },
        );

        expect(result).toEqual({
            status: "unavailable",
            message: "Failed to fetch",
        });
    });

    describe("time limit", () => {
        const payload: LolmixAnalyzeRequest = {
            my_champion_id: 157,
            my_lane: "middle",
            enemies: [],
            tier: "all",
            patch: "30",
            top_n: LOLMIX_DEFAULT_TOP_N,
            sections: [...LOLMIX_RECOMMENDATION_SECTIONS],
            use_cache: true,
            min_share: 0.01,
            item_path: {},
        };
        const never = new Promise<never>(() => {});
        const hangingBody = () => {
            const response = new Response("{}", { status: 200 });
            response.json = () => never;
            return response;
        };

        test.each([
            ["no answer", () => never],
            ["a body that does not end", async () => hangingBody()],
        ])("reports %s as a timeout", async (_name, fetcher) => {
            const result = await fetchLolmixRecommendations(
                "http://127.0.0.1:8765/analyze",
                payload,
                fetcher,
                undefined,
                20,
            );
            expect(result).toEqual({
                status: "unavailable",
                timedOut: true,
                message: "lolmix-server request timed out after 0.02s.",
            });
        });

        test("a request the app cancels while the body loads is no timeout", async () => {
            const controller = new AbortController();
            const reason = new Error("another request took over");
            const result = fetchLolmixRecommendations(
                "http://127.0.0.1:8765/analyze",
                payload,
                async () => {
                    setTimeout(() => controller.abort(reason), 5);
                    return hangingBody();
                },
                controller.signal,
            );
            await expect(result).rejects.toBe(reason);
        });
    });

    test("parses a successful response and preserves combined rates", async () => {
        const result = await fetchLolmixRecommendations(
            "http://127.0.0.1:8765/analyze",
            {
                my_champion_id: 157,
                my_lane: "middle",
                enemies: [{ champion_id: 122, lane: "top" }],
                tier: "all",
                patch: "30",
                top_n: LOLMIX_DEFAULT_TOP_N,
                sections: [...LOLMIX_RECOMMENDATION_SECTIONS],
                use_cache: true,
                min_share: 0.01,
                item_path: {},
            },
            async () =>
                new Response(JSON.stringify(minimalResponse), {
                    status: 200,
                    headers: { "Content-Type": "application/json" },
                }),
        );

        expect(result.status).toBe("success");
        if (result.status !== "success") return;
        const entry = result.data.sections[0].entries[0];
        expect(entry.combined_wr).toBe(0.527);
        expect(entry.combined_pr).toBe(0.433);
        expect(entry.context_wr).toBe(0.541);
        expect(entry.context_delta).toBe(0.029);
        expect(entry.context_pr).toBe(0.39);
        expect(entry.context_coverage).toBe(0.67);
    });

    test("surfaces lolmix validation errors", async () => {
        const result = await fetchLolmixRecommendations(
            "http://127.0.0.1:8765/analyze",
            {
                my_champion_id: 157,
                my_lane: "middle",
                enemies: [],
                tier: "all",
                patch: "30",
                top_n: LOLMIX_DEFAULT_TOP_N,
                sections: [...LOLMIX_RECOMMENDATION_SECTIONS],
                use_cache: true,
                min_share: 0.01,
                item_path: {},
            },
            async () =>
                new Response(
                    JSON.stringify({
                        error: {
                            type: "invalid_request",
                            message: "invalid analyze request",
                            details: [
                                {
                                    field: "my_lane",
                                    message: "must be one of: top",
                                },
                            ],
                        },
                    }),
                    {
                        status: 400,
                        headers: { "Content-Type": "application/json" },
                    },
                ),
        );

        expect(result.status).toBe("validation-error");
        if (result.status !== "validation-error") return;
        expect(result.error.details[0].field).toBe("my_lane");
    });
});

describe("lolmix connection", () => {
    test("builds health and analyze endpoints from configured host and port", () => {
        expect(lolmixServerConfig(" http://localhost:9000 ", 9001)).toEqual({
            host: "localhost",
            port: 9001,
        });
        expect(lolmixHealthEndpoint("localhost", 9001)).toBe(
            "http://localhost:9001/health",
        );
        expect(lolmixAnalyzeEndpoint("localhost", 9001)).toBe(
            "http://localhost:9001/analyze",
        );
    });

    test("transitions through checking before a successful connection", async () => {
        let resolveResponse!: (response: Response) => void;
        const pendingResponse = new Promise<Response>((resolve) => {
            resolveResponse = resolve;
        });
        const controller = createLolmixConnectionController(
            async () => pendingResponse,
        );

        const check = controller.check({
            host: "127.0.0.1",
            port: 8765,
        });

        expect(controller.state().status).toBe("checking");
        resolveResponse(healthResponse());

        const state = await check;
        expect(state.status).toBe("connected");
        expect(controller.state().status).toBe("connected");
    });

    test("returns unavailable when the server cannot be reached", async () => {
        const state = await checkLolmixConnection(
            {
                host: "127.0.0.1",
                port: 8765,
            },
            async () => {
                throw new TypeError("Failed to fetch");
            },
        );

        expect(state.status).toBe("unavailable");
        if (state.status !== "unavailable") return;
        expect(state.message).toContain("Failed to fetch");
    });

    test("returns error for an unexpected health response", async () => {
        const state = await checkLolmixConnection(
            {
                host: "127.0.0.1",
                port: 8765,
            },
            async () =>
                new Response(JSON.stringify({ status: "ok" }), {
                    status: 200,
                    headers: { "Content-Type": "application/json" },
                }),
        );

        expect(state.status).toBe("error");
    });

    test("retry can move from unavailable to connected", async () => {
        let calls = 0;
        const controller = createLolmixConnectionController(async () => {
            calls += 1;
            if (calls === 1) {
                throw new TypeError("Failed to fetch");
            }
            return healthResponse();
        });

        expect(
            (
                await controller.check({
                    host: "127.0.0.1",
                    port: 8765,
                })
            ).status,
        ).toBe("unavailable");
        expect(
            (
                await controller.check({
                    host: "127.0.0.1",
                    port: 8765,
                })
            ).status,
        ).toBe("connected");
        expect(calls).toBe(2);
    });

    test("configuration changes are reflected in connection checks", async () => {
        const calledUrls: string[] = [];
        const controller = createLolmixConnectionController(async (input) => {
            calledUrls.push(String(input));
            return healthResponse();
        });

        await controller.check({
            host: "127.0.0.1",
            port: 8765,
        });
        await controller.check({
            host: "localhost",
            port: 9001,
        });

        expect(calledUrls).toEqual([
            "http://127.0.0.1:8765/health",
            "http://localhost:9001/health",
        ]);
    });

    test("does not perform a connection action until explicitly checked", () => {
        let calls = 0;
        createLolmixConnectionController(async () => {
            calls += 1;
            return healthResponse();
        });

        expect(calls).toBe(0);
    });
});

describe("parseLolmixResponse", () => {
    test("preserves combined_wr and combined_pr", () => {
        const parsed = parseLolmixResponse(minimalResponse);

        expect(parsed?.sections[0].entries[0].combined_wr).toBe(0.527);
        expect(parsed?.sections[0].entries[0].combined_pr).toBe(0.433);
    });

    test("omits the optional blocks when an older server leaves them out", () => {
        const parsed = parseLolmixResponse(minimalResponse);

        expect(parsed).toBeDefined();
        expect(parsed && "build_plan" in parsed).toBe(false);
        expect(parsed && "rune_recommendation" in parsed).toBe(false);
    });

    test("drops the build_plan pseudo section an older server echoes back", () => {
        const parsed = parseLolmixResponse({
            ...minimalResponse,
            sections_requested: ["summoners", "build_plan"],
            sections_returned: ["summoners", "build_plan"],
            sections: [
                ...minimalResponse.sections,
                { name: "build_plan", entries: [] },
            ],
        });

        expect(parsed?.sections.map((section) => section.name)).toEqual([
            "summoners",
        ]);
        expect(parsed?.sections_returned).toEqual(["summoners"]);
        expect(parsed?.sections_requested).toEqual(["summoners", "build_plan"]);
    });

    test("drops the win_tables pseudo section a server from before the block echoes back", () => {
        const parsed = parseLolmixResponse({
            ...minimalResponse,
            sections_requested: ["summoners", "build_plan", "win_tables"],
            sections_returned: ["summoners", "win_tables"],
            sections: [
                ...minimalResponse.sections,
                { name: "win_tables", entries: [] },
            ],
        });

        expect(parsed?.sections.map((section) => section.name)).toEqual([
            "summoners",
        ]);
        expect(parsed?.sections_returned).toEqual(["summoners"]);
        expect(parsed && "win_tables" in parsed).toBe(false);
    });

    test("parses the build plan and rune recommendation blocks", () => {
        const parsed = parseLolmixResponse({
            ...minimalResponse,
            build_plan: {
                version: 1,
                enemies_used: [{ slot: "lane", champion_id: 238 }],
                enemies_known: 1,
                enemies_total: 5,
                auto_swap: false,
                summoners: {
                    pick: { spell_ids: [4, 14], share: 0.52 },
                    alternatives: [],
                },
                core_alternatives: [],
                later: [],
                adaptations: [],
                notes: [],
            },
            rune_recommendation: {
                version: 1,
                pages: [
                    {
                        id: "8008-8400",
                        primary_tree_id: 8000,
                        secondary_tree_id: 8400,
                        slots: [{ slot: "keystone", rune_id: 8008 }],
                    },
                ],
            },
        });

        expect(parsed?.build_plan?.summoners?.pick.spell_ids).toEqual([4, 14]);
        expect(parsed?.build_plan?.enemies_known).toBe(1);
        expect(parsed?.rune_recommendation?.pages[0]?.id).toBe("8008-8400");
    });

    test("keeps the response when the optional blocks are unreadable", () => {
        const parsed = parseLolmixResponse({
            ...minimalResponse,
            build_plan: { version: 99 },
            rune_recommendation: "bad",
        });

        expect(parsed?.sections).toHaveLength(1);
        expect(parsed && "build_plan" in parsed).toBe(false);
        expect(parsed && "rune_recommendation" in parsed).toBe(false);
    });
});

describe("parseLolmixBuildPlan", () => {
    const plan = {
        version: 1,
        lane: "middle",
        games: 463579,
        wr: 0.5139,
        enemies_used: [{ slot: "lane", champion_id: 238 }, { slot: 7 }],
        enemies_known: 1,
        enemies_total: 5,
        auto_swap: false,
        summoners: {
            pick: {
                spell_ids: [4, 14],
                share: 0.5182,
                wr: 0.513,
                n: 240215,
                wr_delta: -0.0018,
                wr_se: 0.0015,
                wr_flag: null,
            },
            alternatives: [{ spell_ids: [3, 4], share: 0.4157 }, "junk"],
            games: 463579,
        },
        skills: {
            max_order: { pick: { sequence: "QEW", share: 0.97 } },
            start: { pick: { sequence: "QEWQQR", share: 0.58 } },
        },
        starter: { pick: { item_ids: [1086, 2003, 2003], share: 0.79 } },
        core: {
            item_ids: [6673, 3031],
            set_item_ids: [3031, 6673],
            share: 0.455,
            wr_flag: "higher",
            minutes: [13.0, 20.0],
            boots_position: 1,
            boots_position_shares: { "1": 0.94, none: 0.02 },
            path_item_ids: [3006, 6673, 3031],
            path_share: 0.93,
            path_minutes: [7.0, null, null],
        },
        core_alternatives: [],
        boots: {
            pick: { item_ids: [3006], share: 0.938, minute: 7.0 },
            alternatives: [],
        },
        later: [
            {
                slot: 3,
                minute: 25.95,
                games: 274073,
                options: [{ item_ids: [6333], share: 0.39, minute: 26.0 }],
            },
            { slot: 4, options: [] },
        ],
        adaptations: [
            {
                section: "summoners",
                slot: "lane",
                enemy_champion_id: 238,
                kind: "swap",
                applied: false,
                spell_ids: [3, 4],
                share_from: 0.4157,
                share_to: 0.5044,
                wr_signal: null,
                top_in_matchup: true,
                note: "top_choice_vs_enemy",
            },
            { section: "summoners", slot: "lane", kind: "teleport" },
            { section: "runes", slot: "lane", kind: "more" },
        ],
        notes: ["matchup_adaptations_single_enemy", 3],
    };

    test("parses a version 1 plan into typed parts", () => {
        const parsed = parseLolmixBuildPlan(plan)!;

        expect(parsed.enemies_used).toEqual([
            { slot: "lane", champion_id: 238 },
        ]);
        expect(parsed.summoners?.pick).toMatchObject({
            spell_ids: [4, 14],
            share: 0.5182,
            wr_flag: undefined,
        });
        expect(parsed.summoners?.alternatives).toHaveLength(1);
        expect(parsed.skills?.start?.pick.sequence).toBe("QEWQQR");
        expect(parsed.core?.minutes).toEqual([13, 20]);
        expect(parsed.core?.path_minutes).toEqual([7, undefined, undefined]);
        expect(parsed.core?.boots_position_shares).toEqual({
            "1": 0.94,
            none: 0.02,
        });
        expect(parsed.later.map((slot) => slot.slot)).toEqual([3]);
        expect(parsed.adaptations).toHaveLength(1);
        expect(parsed.adaptations[0]).toMatchObject({
            kind: "swap",
            applied: false,
            spell_ids: [3, 4],
            wr_signal: undefined,
        });
        expect(parsed.notes).toEqual(["matchup_adaptations_single_enemy"]);
    });

    test("rejects unknown versions and non-objects", () => {
        for (const value of [
            undefined,
            null,
            3,
            "plan",
            [],
            {},
            { ...plan, version: 2 },
            { ...plan, version: "1" },
        ]) {
            expect(parseLolmixBuildPlan(value)).toBeUndefined();
        }
    });

    test("degrades malformed parts instead of failing", () => {
        const parsed = parseLolmixBuildPlan({
            version: 1,
            summoners: { pick: { spell_ids: "4_14", share: 0.5 } },
            skills: { start: { pick: { sequence: "Q1E", share: 0.5 } } },
            starter: { pick: { item_ids: [1055.5], share: 0.5 } },
            core: { item_ids: [6673, 3031] },
            core_alternatives: "none",
            boots: null,
            later: [{ slot: "3", options: [] }],
            adaptations: { section: "boots" },
        })!;

        expect(parsed).toBeDefined();
        expect(parsed.summoners).toBeUndefined();
        expect(parsed.skills).toBeUndefined();
        expect(parsed.starter).toBeUndefined();
        expect(parsed.core).toBeUndefined();
        expect(parsed.core_alternatives).toEqual([]);
        expect(parsed.boots).toBeUndefined();
        expect(parsed.later).toEqual([]);
        expect(parsed.adaptations).toEqual([]);
        expect(parsed.enemies_known).toBe(0);
        expect(parsed.enemies_total).toBe(5);
    });

    test("never throws on hostile input", () => {
        const hostile = {
            version: 1,
            get summoners() {
                throw new Error("boom");
            },
        };
        expect(parseLolmixBuildPlan(hostile)).toBeUndefined();
    });
});

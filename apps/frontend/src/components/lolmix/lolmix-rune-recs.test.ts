import { describe, expect, test } from "bun:test";
import { parseLolmixResponse } from "../../api/lolmix-api";
import { parseLolmixRuneRecommendation } from "../../api/lolmix-rune-recommendation";
import {
    LOLMIX_RUNE_MAX_PAGES,
    lolmixRuneView,
    type LolmixRuneGrid,
} from "./lolmix-rune-recs";

// Synthetic payloads shaped like LoLMix's /analyze output (Yasuo mid).

const LT_PAGE = {
    primary: [8008, 9101, 9104, 8299],
    secondary: [8444, 8451],
    shards: [5005, 5008, 5011],
};

function slots(
    page: { primary: number[]; secondary: number[]; shards: number[] },
    extras: Record<string, Record<string, unknown>> = {},
) {
    const primaryTree = Math.floor(page.primary[0]! / 100) * 100;
    const out: Record<string, unknown>[] = [];
    page.primary.forEach((id, index) =>
        out.push({
            slot: index === 0 ? "keystone" : `primary${index}`,
            row: index,
            rune_id: id,
            name: `Rune ${id}`,
            tree_id: id === 8008 || id >= 9000 ? 8000 : primaryTree,
            source: "observed",
            alternates: [],
            matchup_suggestion: null,
            swapped_from: null,
        }),
    );
    page.secondary.forEach((id, index) =>
        out.push({
            slot: `secondary${index + 1}`,
            row: index + 2,
            rune_id: id,
            name: `Rune ${id}`,
            tree_id: undefined,
            source: "observed",
            alternates: [],
            matchup_suggestion: null,
            swapped_from: null,
        }),
    );
    ["offense", "flex", "defense"].forEach((key, index) =>
        out.push({
            slot: `shard_${key}`,
            row: index,
            rune_id: page.shards[index],
            name: `Shard ${page.shards[index]}`,
            tree_id: null,
            source: "observed",
            alternates: [],
            matchup_suggestion: null,
            swapped_from: null,
        }),
    );
    return out.map((slot) => ({
        ...slot,
        ...(extras[slot.slot as string] ?? {}),
    }));
}

function runePage(overrides: Record<string, unknown> = {}) {
    return {
        id: "8008-8400",
        role: "recommended",
        label: "Lethal Tempo",
        reason: "most_played",
        key: "rune_page:v2;kind=pick;pri_path=0;sec_path=3;primary=8008_9101_9104_8299;secondary=8451_8444;shards=5005_5008_5011",
        primary_tree_id: 8000,
        secondary_tree_id: 8400,
        slots: slots(LT_PAGE),
        keystone: {
            id: 8008,
            name: "Lethal Tempo",
            wr: 0.513,
            pr: 0.82,
            n: 380100,
            draft_delta: -0.0037,
            draft_coverage: 0.8,
            matchups: {},
        },
        secondary_tree: { tree_id: 8400, share: 0.92, wr: 0.513 },
        advantage: null,
        switch_eligible: false,
        completion: "observed",
        sources: ["overall:pick"],
        variants: [],
        ...overrides,
    };
}

const FF = runePage({
    id: "8021-8400",
    role: "alternative",
    label: "Fleet Footwork",
    reason: "draft_favoured",
    key: "rune_page:v2;kind=;pri_path=0;sec_path=3;primary=8021_9111_9104_8299;secondary=8401_8473;shards=5005_5008_5011",
    slots: slots({
        primary: [8021, 9111, 9104, 8299],
        secondary: [8401, 8473],
        shards: [5005, 5008, 5011],
    }),
    keystone: {
        id: 8021,
        name: "Fleet Footwork",
        wr: 0.521,
        pr: 0.109,
        n: 50372,
    },
    advantage: { total: 0.0204, level: 0.008, draft: 0.0164, z: 3.81 },
    switch_eligible: true,
    completion: "derived",
});

const GRASP_PAGE = {
    primary: [8437, 8401, 8473, 8451],
    secondary: [9104, 8299],
    shards: [5005, 5008, 5011],
};

const GRASP = runePage({
    id: "8437-8000",
    role: "alternative",
    label: "Grasp of the Undying",
    reason: "alt_keystone",
    primary_tree_id: 8400,
    secondary_tree_id: 8000,
    slots: slots(GRASP_PAGE),
    keystone: {
        id: 8437,
        name: "Grasp of the Undying",
        wr: 0.521,
        pr: 0.059,
        n: 27510,
    },
    advantage: { total: 0.0038, level: 0.008, draft: -0.0002, z: 0.64 },
    variants: [
        {
            id: "8437-8000:lolalytics_highest_win",
            kind: "lolalytics_highest_win",
            label: "Lolalytics Highest Win",
            key: "rune_page:v2;kind=win;pri_path=3;sec_path=0;primary=8437_8401_8473_8451;secondary=9104_8299;shards=5005_5008_5011",
            slots: slots(GRASP_PAGE),
            differs_in: [],
            keystone: { id: 8437, name: "Grasp of the Undying" },
        },
    ],
});

function recommendation(pages: unknown[], extra: Record<string, unknown> = {}) {
    return {
        version: 1,
        page_stats: "keystone",
        default_page_id: "8008-8400",
        draft: {
            completeness: 0.33,
            loaded_slots: ["jungle", "top"],
            requested_slots: ["jungle", "top", "lane"],
            failed_slots: ["lane"],
        },
        settings: { keystone_switch_enabled: false, swap_enabled: false },
        pages,
        ...extra,
    };
}

function response(
    extra: Record<string, unknown> = {},
    sections: unknown[] = [],
) {
    const parsed = parseLolmixResponse({
        schema_version: 1,
        champion_id: 157,
        champion_name: "Yasuo",
        lane: "middle",
        patch: "30",
        tier: "emerald_plus",
        queue: 420,
        region: "all",
        top_n: 8,
        sections_requested: ["rune_page"],
        sections_returned: ["rune_page"],
        enemies: [],
        warnings: [],
        sections,
        ...extra,
    });
    if (!parsed) throw new Error("response did not parse");
    return parsed;
}

function legacyEntry(
    id: number,
    name: string,
    overrides: Record<string, unknown> = {},
) {
    return {
        id,
        name,
        section: "rune_page",
        score: 0.01,
        overall_wr: 0.509,
        overall_pr: 0.826,
        overall_delta: 0,
        overall_n: 380100,
        combined_wr: 0.509,
        combined_pr: 0.826,
        min_delta: 0,
        max_delta: 0,
        total_n_max: 380100,
        per_matchup: {},
        ...overrides,
    };
}

const PICK_KEY =
    "rune_page:v2;kind=pick;pri_path=0;sec_path=3;primary=8008_9101_9104_8299;secondary=8451_8444;shards=5005_5008_5011";
const WIN_KEY =
    "rune_page:v2;kind=win;pri_path=3;sec_path=0;primary=8437_8401_8473_8451;secondary=9104_8299;shards=5005_5008_5011";
const OPTIMAL_KEY = PICK_KEY.replace("kind=pick", "kind=optimal").replace(
    "5011",
    "5001",
);

function picked(grid: LolmixRuneGrid) {
    return {
        primary: grid.primary.rows.map(
            (row) => row.options.find((o) => o.picked)?.id,
        ),
        secondary: grid.secondary.rows.map(
            (row) => row.options.find((o) => o.picked)?.id,
        ),
        shards: grid.shards.map((row) => row.options.find((o) => o.picked)?.id),
    };
}

describe("parseLolmixRuneRecommendation", () => {
    test("parses pages, slots, keystone stats and variants", () => {
        const parsed = parseLolmixRuneRecommendation(
            recommendation([runePage(), FF, GRASP]),
        )!;
        expect(parsed.pages.map((page) => page.id)).toEqual([
            "8008-8400",
            "8021-8400",
            "8437-8000",
        ]);
        expect(parsed.pages[0]!.slots).toHaveLength(9);
        expect(parsed.pages[1]!.advantage?.z).toBe(3.81);
        expect(parsed.pages[2]!.variants[0]!.differs_in).toEqual([]);
        expect(parsed.draft?.failed_slots).toEqual(["lane"]);
    });

    test("reads tree scope and a variant's own trees when sent", () => {
        const page = runePage({
            secondary_tree: {
                tree_id: 8400,
                share: 0.6,
                wr: 0.5,
                scope: "all_keystones",
            },
            variants: [
                {
                    id: "8008-8400:lolalytics_highest_win",
                    kind: "lolalytics_highest_win",
                    primary_tree_id: 8000,
                    secondary_tree_id: 8300,
                    slots: slots({ ...LT_PAGE, secondary: [8345, 8347] }),
                    differs_in: ["secondary1", "secondary2"],
                },
            ],
        });
        const parsed = parseLolmixRuneRecommendation(recommendation([page]))!;
        expect(parsed.pages[0]!.secondary_tree?.scope).toBe("all_keystones");
        expect(parsed.pages[0]!.variants[0]!.secondary_tree_id).toBe(8300);
        // Older servers send neither.
        const old = parseLolmixRuneRecommendation(recommendation([GRASP]))!;
        expect(old.pages[0]!.variants[0]!.secondary_tree_id).toBeUndefined();
    });

    test("rejects unknown versions and non-objects without throwing", () => {
        expect(
            parseLolmixRuneRecommendation(
                recommendation([runePage()], { version: 2 }),
            ),
        ).toBeUndefined();
        expect(parseLolmixRuneRecommendation("bad")).toBeUndefined();
        expect(parseLolmixRuneRecommendation(null)).toBeUndefined();
        expect(
            parseLolmixRuneRecommendation(recommendation([])),
        ).toBeUndefined();
    });

    test("drops malformed pages and parts, keeps unknown reasons and sources", () => {
        const odd = runePage({
            id: "8021-8400",
            reason: "brand_new_reason",
            keystone: "nope",
            advantage: { total: "x" },
            variants: [{ id: "v" }, 5],
            slots: [
                ...slots(LT_PAGE, { primary1: { source: "future_source" } }),
                { slot: "primary2" },
            ],
        });
        const parsed = parseLolmixRuneRecommendation(
            recommendation([runePage(), odd, { id: "broken" }, 7]),
        )!;
        expect(parsed.pages).toHaveLength(2);
        const page = parsed.pages[1]!;
        expect(page.reason).toBe("brand_new_reason");
        expect(page.keystone).toBeUndefined();
        expect(page.advantage).toBeUndefined();
        expect(page.variants).toEqual([]);
        expect(page.slots).toHaveLength(9);
        expect(page.slots.find((s) => s.slot === "primary1")?.source).toBe(
            "future_source",
        );
    });
});

describe("lolmixRuneView from rune_recommendation", () => {
    test("shows distinct tabs, recommended first, with plain-words tags", () => {
        const view = lolmixRuneView(
            response({
                rune_recommendation: recommendation([runePage(), FF, GRASP]),
            }),
            undefined,
        )!;
        expect(view.source).toBe("recommendation");
        expect(view.defaultPageId).toBe("8008-8400");
        expect(view.pages.map((page) => [page.label, page.tag])).toEqual([
            ["Lethal Tempo", "Most played"],
            ["Fleet Footwork", "Players win more in this draft"],
            ["Grasp of the Undying", "Alternative keystone"],
        ]);
        expect(view.enemiesLabel).toBe("2 of 5 enemies loaded");
        expect(view.note).toContain("per keystone");
    });

    test("keystone stats and advantage significance", () => {
        const view = lolmixRuneView(
            response({
                rune_recommendation: recommendation([runePage(), FF, GRASP]),
            }),
            undefined,
        )!;
        const [lt, ff, grasp] = view.pages;
        expect(lt!.keystone).toEqual({
            id: 8008,
            name: "Lethal Tempo",
            winRate: 0.513,
            pickRate: 0.82,
            games: 380100,
        });
        expect(lt!.advantage).toBeUndefined();
        expect(ff!.advantage?.pp).toBeCloseTo(2.04);
        expect(ff!.advantage?.versus).toBe("Lethal Tempo");
        expect(ff!.advantage?.significant).toBe(true);
        expect(grasp!.advantage?.significant).toBe(false);
    });

    test("draws every option by row, pick highlighted, in client positions", () => {
        const view = lolmixRuneView(
            response({ rune_recommendation: recommendation([runePage()]) }),
            undefined,
        )!;
        const grid = view.pages[0]!.grid;
        expect(grid.primary.name).toBe("Precision");
        expect(
            grid.primary.rows.map((row) => row.options.map((o) => o.id)),
        ).toEqual([
            [8005, 8008, 8021, 8010],
            [9101, 9111, 8009],
            [9104, 9105, 9103],
            [8014, 8017, 8299],
        ]);
        expect(grid.secondary.name).toBe("Resolve");
        expect(grid.secondary.rows).toHaveLength(3);
        expect(picked(grid)).toEqual({
            primary: [8008, 9101, 9104, 8299],
            secondary: [undefined, 8444, 8451],
            shards: [5005, 5008, 5011],
        });
        expect(grid.shards.map((row) => row.options.length)).toEqual([3, 3, 3]);
    });

    test("labels the same keystone apart by secondary tree", () => {
        const inspiration = runePage({
            id: "8008-8300",
            role: "alternative",
            label: "Lethal Tempo · Inspiration",
            reason: "alt_secondary",
            secondary_tree_id: 8300,
            slots: slots({ ...LT_PAGE, secondary: [8345, 8347] }),
            secondary_tree: {
                tree_id: 8300,
                share: 0.43,
                wr: 0.51,
                scope: "all_keystones",
            },
            // Older servers sent an all-keystone tree advantage here.
            advantage: { total: 0.0003, z: 0.28 },
        });
        const view = lolmixRuneView(
            response({
                rune_recommendation: recommendation([runePage(), inspiration]),
            }),
            undefined,
        )!;
        expect(view.pages.map((page) => page.label)).toEqual([
            "Lethal Tempo · Resolve",
            "Lethal Tempo · Inspiration",
        ]);
        expect(view.pages[1]!.tag).toBe("Alternative secondary");
        expect(view.pages[1]!.grid.secondary.name).toBe("Inspiration");
        // Tree numbers span every keystone: a share, never a pp advantage.
        expect(view.pages[1]!.advantage).toBeUndefined();
        expect(view.pages[1]!.treeShare).toEqual({
            tree: "Inspiration",
            share: 0.43,
        });
        expect(view.pages[0]!.treeShare).toBeUndefined();
    });

    test("a highest-win variant on another secondary tree draws that tree", () => {
        const page = runePage({
            id: "8021-8400",
            reason: "alt_keystone",
            variants: [
                {
                    id: "8021-8400:lolalytics_highest_win",
                    kind: "lolalytics_highest_win",
                    primary_tree_id: 8000,
                    secondary_tree_id: 8300,
                    slots: slots({ ...LT_PAGE, secondary: [8345, 8347] }),
                    differs_in: ["secondary1", "secondary2"],
                },
            ],
        });
        const view = lolmixRuneView(
            response({ rune_recommendation: recommendation([page]) }),
            undefined,
        )!;
        const variant = view.pages[0]!.variant!;
        expect(view.pages[0]!.grid.secondary.name).toBe("Resolve");
        expect(variant.grid.secondary.name).toBe("Inspiration");
        expect(picked(variant.grid).secondary).toEqual([undefined, 8345, 8347]);
        expect(variant.differsIn).toEqual([
            "Secondary row 2",
            "Secondary row 3",
        ]);
    });

    test("identical labels never reach two tabs", () => {
        const twin = runePage({
            id: "twin",
            role: "alternative",
            reason: "alt_keystone",
        });
        const view = lolmixRuneView(
            response({
                rune_recommendation: recommendation([runePage(), twin]),
            }),
            undefined,
        )!;
        const labels = view.pages.map((page) => page.label);
        expect(new Set(labels).size).toBe(labels.length);
    });

    test("a highest-win variant without differences becomes a tag", () => {
        const view = lolmixRuneView(
            response({
                rune_recommendation: recommendation([runePage(), GRASP]),
            }),
            undefined,
        )!;
        const grasp = view.pages[1]!;
        expect(grasp.matchesLolalyticsWin).toBe(true);
        expect(grasp.variant).toBeUndefined();
        expect(view.pages[0]!.matchesLolalyticsWin).toBe(false);
    });

    test("a variant sharing one secondary rune names only the row it adds", () => {
        // Page: Resolve rows 1 and 2. Variant: rows 2 and 3, same row-2 rune.
        const withVariant = runePage({
            slots: slots(
                { ...LT_PAGE, secondary: [8401, 8444] },
                { secondary1: { row: 1 }, secondary2: { row: 2 } },
            ),
            variants: [
                {
                    id: "8008-8400:lolalytics_highest_win",
                    kind: "lolalytics_highest_win",
                    label: "Lolalytics Highest Win",
                    key: "x",
                    slots: slots({ ...LT_PAGE, secondary: [8444, 8451] }),
                    differs_in: ["secondary1", "secondary2"],
                },
            ],
        });
        const view = lolmixRuneView(
            response({ rune_recommendation: recommendation([withVariant]) }),
            undefined,
        )!;

        expect(view.pages[0]!.variant!.differsIn).toEqual(["Secondary row 3"]);
    });

    test("a highest-win variant with differences is a toggle on its page", () => {
        const winSlots = slots({
            primary: [8008, 9111, 9104, 8017],
            secondary: [8444, 8451],
            shards: [5005, 5008, 5001],
        });
        const withVariant = runePage({
            variants: [
                {
                    id: "8008-8400:lolalytics_highest_win",
                    kind: "lolalytics_highest_win",
                    label: "Lolalytics Highest Win",
                    key: "x",
                    slots: winSlots,
                    differs_in: ["primary1", "primary3", "shard_defense"],
                },
            ],
        });
        const view = lolmixRuneView(
            response({ rune_recommendation: recommendation([withVariant]) }),
            undefined,
        )!;
        expect(view.pages).toHaveLength(1);
        const variant = view.pages[0]!.variant!;
        expect(variant.differsIn).toEqual([
            "Primary row 1",
            "Primary row 3",
            "Defense shard",
        ]);
        expect(picked(variant.grid).primary).toEqual([8008, 9111, 9104, 8017]);
        const changed = variant.grid.primary.rows
            .flatMap((row) => row.options)
            .filter((o) => o.changed)
            .map((o) => o.id);
        expect(changed).toEqual([9111, 8017]);
        expect(
            variant.grid.shards[2]!.options.find((o) => o.picked)?.changed,
        ).toBe(true);
    });

    test("matchup suggestions and alternates become markers, not numbers", () => {
        const page = runePage({
            slots: slots(LT_PAGE, {
                primary1: {
                    alternates: [9111],
                    matchup_suggestion: {
                        rune_id: 8009,
                        name: "Presence of Mind",
                        gain: 0.018,
                        z: 2.4,
                        applied: false,
                    },
                },
            }),
        });
        const view = lolmixRuneView(
            response({ rune_recommendation: recommendation([page]) }),
            undefined,
        )!;
        const row = view.pages[0]!.grid.primary.rows[1]!;
        const marker = (id: number) =>
            row.options.find((o) => o.id === id)?.marker;
        expect(marker(9101)).toBeUndefined();
        expect(marker(9111)?.kind).toBe("alternate");
        expect(marker(8009)?.kind).toBe("suggestion");
        expect(marker(8009)?.title).toContain("+1.8pp");
        expect(row.options.map((o) => o.name).join(" ")).not.toMatch(/\d\.\d/);
    });

    test("an applied swap marks the picked rune", () => {
        const page = runePage({
            slots: slots(
                { ...LT_PAGE, primary: [8008, 8009, 9104, 8299] },
                {
                    primary1: {
                        source: "swapped",
                        swapped_from: 9101,
                        matchup_suggestion: {
                            rune_id: 8009,
                            gain: 0.02,
                            z: 3,
                            applied: true,
                        },
                    },
                },
            ),
        });
        const view = lolmixRuneView(
            response({ rune_recommendation: recommendation([page]) }),
            undefined,
        )!;
        const option = view.pages[0]!.grid.primary.rows[1]!.options.find(
            (o) => o.picked,
        )!;
        expect(option.id).toBe(8009);
        expect(option.marker?.kind).toBe("swapped");
    });

    test("shows Lolalytics' highest-win entry and guards at three tabs", () => {
        const win = runePage({
            id: "lolalytics-win-8005-8400",
            role: "alternative",
            label: "Lolalytics Highest Win",
            reason: "lolalytics_highest_win",
            slots: slots({ ...LT_PAGE, primary: [8005, 9101, 9104, 8299] }),
            keystone: {
                id: 8005,
                name: "Press the Attack",
                wr: 0.52,
                pr: 0.02,
                n: 9000,
            },
            advantage: null,
        });
        const view = lolmixRuneView(
            response({
                rune_recommendation: recommendation([runePage(), FF, win]),
            }),
            undefined,
        )!;
        expect(view.pages.map((page) => page.id)).toEqual([
            "8008-8400",
            "8021-8400",
            "lolalytics-win-8005-8400",
        ]);
        const last = view.pages[2]!;
        expect(last.label).toBe("Press the Attack");
        expect(last.tag).toBe("Lolalytics highest win");
        expect(last.matchesLolalyticsWin).toBe(true);

        // The engine sends at most three; anything beyond is cut.
        const guarded = lolmixRuneView(
            response({
                rune_recommendation: recommendation([
                    runePage(),
                    FF,
                    GRASP,
                    win,
                ]),
            }),
            undefined,
        )!;
        expect(guarded.pages).toHaveLength(LOLMIX_RUNE_MAX_PAGES);
    });

    test("default_page_id decides which page comes first", () => {
        const view = lolmixRuneView(
            response({
                rune_recommendation: recommendation(
                    [runePage({ role: "alternative" }), FF],
                    {
                        default_page_id: "8021-8400",
                    },
                ),
            }),
            undefined,
        )!;
        expect(view.pages[0]!.id).toBe("8021-8400");
        expect(view.pages[0]!.recommended).toBe(true);
        expect(view.defaultPageId).toBe("8021-8400");
    });
});

describe("lolmixRuneView fallback for older servers", () => {
    const sections = (entries: unknown[]) => [{ name: "rune_page", entries }];

    test("shows the overall pick page, then the win page when it differs", () => {
        const view = lolmixRuneView(
            response(
                {},
                sections([
                    legacyEntry(3, OPTIMAL_KEY),
                    legacyEntry(2, WIN_KEY, {
                        overall_pr: 0.061,
                        overall_wr: 0.517,
                        overall_n: 27510,
                    }),
                    legacyEntry(1, PICK_KEY),
                    legacyEntry(4, PICK_KEY.replace("8008", "8021"), {
                        overall_n: 0,
                    }),
                ]),
            ),
            undefined,
        )!;
        expect(view.source).toBe("fallback");
        expect(view.defaultPageId).toBe("pick");
        expect(view.pages.map((page) => [page.id, page.label])).toEqual([
            ["pick", "Most played"],
            ["win", "Lolalytics highest win"],
        ]);
        expect(view.pages[0]!.keystone.winRate).toBe(0.509);
        expect(view.pages[1]!.keystone.games).toBe(27510);
        expect(picked(view.pages[1]!.grid).primary).toEqual([
            8437, 8401, 8473, 8451,
        ]);
        expect(view.pages[1]!.grid.secondary.name).toBe("Precision");
    });

    test("a win page equal to the pick page is not shown twice", () => {
        const sameWin = PICK_KEY.replace("kind=pick", "kind=win").replace(
            "secondary=8451_8444",
            "secondary=8444_8451",
        );
        const view = lolmixRuneView(
            response(
                {},
                sections([legacyEntry(1, PICK_KEY), legacyEntry(2, sameWin)]),
            ),
            undefined,
        )!;
        expect(view.pages.map((page) => page.id)).toEqual(["pick"]);
    });

    test("the same keystone with different minors stays two distinct tabs", () => {
        const sameKeystoneWin = PICK_KEY.replace(
            "kind=pick",
            "kind=win",
        ).replace("9101", "9111");
        const view = lolmixRuneView(
            response(
                {},
                sections([
                    legacyEntry(1, PICK_KEY),
                    legacyEntry(2, sameKeystoneWin),
                ]),
            ),
            undefined,
        )!;
        const labels = view.pages.map((page) => page.label);
        expect(labels).toEqual(["Most played", "Lolalytics highest win"]);
    });

    test("an unusable recommendation falls back to the legacy section", () => {
        const view = lolmixRuneView(
            response(
                { rune_recommendation: { version: 2, pages: [] } },
                sections([legacyEntry(1, PICK_KEY)]),
            ),
            undefined,
        )!;
        expect(view.source).toBe("fallback");
    });

    test("no rune data at all gives no view", () => {
        expect(lolmixRuneView(response(), undefined)).toBeUndefined();
        expect(
            lolmixRuneView(
                response({}, sections([legacyEntry(3, OPTIMAL_KEY)])),
                undefined,
            ),
        ).toBeUndefined();
    });
});

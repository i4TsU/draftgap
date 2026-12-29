/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import { parseLolmixResponse } from "./lolmix-api";
import { parseLolmixWinTables } from "./lolmix-win-tables";

const row = (key: string, diff: number, extra: object = {}) => ({
    key,
    ids: key.split("_").map(Number),
    n: 30_000,
    share: 0.3,
    wr: 0.5 + diff,
    diff,
    margin: 0.004,
    low_sample: false,
    marks: [],
    ...extra,
});

const keystoneTable = {
    decision: "keystone",
    baseline: "champion",
    baseline_wr: 0.5,
    games: 100_000,
    rows: [
        row("8229", 0.04, {
            vs: [
                {
                    slot: "lane",
                    champion_id: 238,
                    n: 4_000,
                    wr: 0.55,
                    diff: 0.06,
                    shift: 0.022,
                    margin: 0.015,
                    low_sample: false,
                    notable: true,
                },
            ],
            lobby: { shift: 0.01, margin: 0.012, enemies: 3, notable: false },
        }),
        row("9923", -0.02),
        row("8439", -0.03, { n: 90, low_sample: true, low_share: true }),
    ],
    rows_cut: 0,
    top: "8229",
    close: [],
    pick: "8229",
    pick_reason: "wins_most",
    most_picked: "9923",
};

const secondaryTable = {
    decision: "secondary",
    baseline: "slot",
    baseline_wr: 0.54,
    games: 20_000,
    tree_id: 8000,
    rows: [row("9105", 0.01), row("8017", 0.002)],
    rows_cut: 0,
    top: "9105",
    close: ["8017"],
    pick: "9105",
    pick_reason: "tied_most_games",
    most_picked: "9105",
    pick_ties: ["8017", "not-listed"],
    pair: ["9105", "8017"],
};

const block = {
    version: 1,
    low_sample_games: 2000,
    min_share: 0.01,
    champion: { games: 100_000, wr: 0.5 },
    start_keystone_id: 8229,
    views: [
        {
            key: "all",
            kind: "all",
            games: 100_000,
            wr: 0.5,
            diff: null,
            tables: [keystoneTable],
        },
        {
            key: "keystone:8229",
            kind: "keystone",
            keystone_id: 8229,
            games: 30_000,
            wr: 0.54,
            diff: 0.04,
            tables: [secondaryTable],
        },
        {
            key: "first_item:2503",
            kind: "first_item",
            item_id: 2503,
            games: 25_000,
            wr: 0.55,
            diff: 0.05,
            tables: [],
        },
    ],
    builds: [
        {
            keystone_id: 8229,
            view: "keystone:8229",
            games: 30_000,
            wr: 0.54,
            diff: 0.04,
            margin: 0.004,
            low_sample: false,
            runes: {
                primary_tree_id: 8200,
                secondary_tree_id: 8000,
                primary: [8229, 8226, 8210, 8237],
                secondary: [9105, 8017],
                shards: [5008, 5008, 5001],
            },
            steps: [
                {
                    decision: "item_2",
                    view: "first_item:2503",
                    pick: row("6653", 0.02),
                    close: [row("3157", 0.018)],
                    most_picked: row("4645", -0.01),
                    pick_reason: "tied_most_games",
                    skipped: { key: "3100", reason: "excluded", by: [3078] },
                    unavailable: ["3100", "3078"],
                },
                {
                    decision: "skill_order",
                    view: "keystone:8229",
                    pick: { ...row("WEQ", 0.01), ids: [] },
                    close: [],
                    most_picked: null,
                    pick_reason: "only_option",
                    skipped: null,
                },
            ],
        },
    ],
    pages: {
        keystones_wanted: [8229, 9923],
        keystones_loaded: [8229],
        first_items_wanted: [2503],
        first_items_loaded: [2503],
        failed: [{ kind: "keystone", id: 9923, reason: "not_loaded" }],
    },
    notes: ["tables_list_the_most_played_rows"],
};

const response = {
    schema_version: 1,
    champion_id: 35,
    champion_name: "Shaco",
    lane: "jungle",
    patch: "30",
    tier: "all",
    queue: 420,
    region: "all",
    top_n: 8,
    sections_requested: [],
    sections_returned: [],
    enemies: [],
    warnings: [],
    sections: [],
};

describe("parseLolmixWinTables", () => {
    test("reads views, tables and rows", () => {
        const parsed = parseLolmixWinTables(block)!;

        expect(parsed.start_keystone_id).toBe(8229);
        expect(parsed.champion).toEqual({ games: 100_000, wr: 0.5 });
        expect(parsed.views.map((view) => view.kind)).toEqual([
            "all",
            "keystone",
            "first_item",
        ]);
        const [all, keystone] = parsed.views;
        expect(all.diff).toBeUndefined();
        expect(keystone).toMatchObject({ keystone_id: 8229, diff: 0.04 });

        const table = all.tables[0];
        expect(table).toMatchObject({
            decision: "keystone",
            baseline: "champion",
            pick: "8229",
            pick_reason: "wins_most",
            most_picked: "9923",
        });
        expect(table.rows.map((item) => item.key)).toEqual([
            "8229",
            "9923",
            "8439",
        ]);
        expect(table.rows[0].vs[0]).toMatchObject({
            slot: "lane",
            champion_id: 238,
            shift: 0.022,
            notable: true,
        });
        expect(table.rows[0].lobby?.enemies).toBe(3);
        expect(table.rows[1].vs).toEqual([]);
        expect(table.rows[2].low_sample).toBe(true);
        expect(table.rows.map((entry) => entry.low_share)).toEqual([
            false,
            false,
            true,
        ]);
        expect(parsed.min_share).toBe(0.01);
        expect(keystone.tables[0].pair).toEqual(["9105", "8017"]);
        expect(keystone.tables[0].tree_id).toBe(8000);
        expect(keystone.tables[0].pick_ties).toEqual(["8017"]);
    });

    test("reads builds, failed pages and notes", () => {
        const parsed = parseLolmixWinTables(block)!;

        const [build] = parsed.builds;
        expect(build.runes?.primary).toEqual([8229, 8226, 8210, 8237]);
        const [second, skills] = build.steps;
        expect(second.view).toBe("first_item:2503");
        expect(second.pick.ids).toEqual([6653]);
        expect(second.close.map((item) => item.key)).toEqual(["3157"]);
        expect(second.most_picked?.key).toBe("4645");
        expect(second.skipped).toEqual({
            key: "3100",
            reason: "excluded",
            by: [3078],
        });
        expect(second.unavailable).toEqual(["3100", "3078"]);
        expect(skills.pick).toMatchObject({ key: "WEQ", ids: [] });
        expect(skills.skipped).toBeUndefined();
        expect(skills.most_picked).toBeUndefined();
        expect(parsed.pages.keystones_loaded).toEqual([8229]);
        expect(parsed.pages.failed).toEqual([
            { kind: "keystone", id: 9923, reason: "not_loaded" },
        ]);
        expect(parsed.notes).toEqual(["tables_list_the_most_played_rows"]);
    });

    test("rejects unknown versions, non-objects and a block without a table", () => {
        for (const value of [
            undefined,
            null,
            "block",
            [],
            {},
            { ...block, version: 2 },
            { ...block, views: undefined },
            { ...block, views: [{ key: "all" }, { kind: "all" }, null] },
            { ...block, views: [{ key: "all", kind: "all", tables: [] }] },
        ]) {
            expect(parseLolmixWinTables(value)).toBeUndefined();
        }
    });

    test("keeps what it can read when every optional key is missing", () => {
        const parsed = parseLolmixWinTables({
            version: 1,
            views: [
                {
                    key: "all",
                    kind: "all",
                    tables: [
                        {
                            decision: "boots",
                            rows: [{ key: "3158", n: 10, wr: 0.5, diff: 0 }],
                        },
                    ],
                },
            ],
        })!;

        expect(parsed.builds).toEqual([]);
        expect(parsed.notes).toEqual([]);
        expect(parsed.pages.failed).toEqual([]);
        const [table] = parsed.views[0].tables;
        expect(table).toMatchObject({ rows_cut: 0, close: [] });
        expect(table.pick).toBeUndefined();
        expect(table.rows[0]).toMatchObject({
            ids: [],
            marks: [],
            vs: [],
            low_sample: false,
        });
    });

    test("drops malformed parts and keys that name no listed row", () => {
        const parsed = parseLolmixWinTables({
            ...block,
            future_key: { anything: true },
            views: [
                {
                    ...block.views[0],
                    tables: [
                        {
                            ...keystoneTable,
                            rows: [
                                row("8229", 0.04, { vs: [{ slot: "lane" }] }),
                                { key: "9923" },
                                { ...row("8439", 0), diff: Number.NaN },
                            ],
                            close: ["9923", 5, "8229"],
                            most_picked: "9923",
                            pick_reason: "a_new_reason",
                        },
                        { ...keystoneTable, decision: "a_new_decision" },
                        { ...keystoneTable, rows: [] },
                    ],
                },
                { key: "keystone:1", kind: "keystone", tables: [] },
            ],
            builds: [
                { view: "keystone:8229" },
                {
                    keystone_id: 8229,
                    runes: { ...block.builds[0].runes, shards: [5008] },
                    steps: [
                        { decision: "boots", view: "keystone:8229" },
                        "step",
                        block.builds[0].steps[0],
                    ],
                },
            ],
        })!;

        expect(parsed.views).toHaveLength(1);
        const [table, ...others] = parsed.views[0].tables;
        expect(others).toEqual([]);
        expect(table.rows.map((item) => item.key)).toEqual(["8229"]);
        expect(table.rows[0].vs).toEqual([]);
        expect(table.close).toEqual(["8229"]);
        expect(table.most_picked).toBeUndefined();
        expect(table.pick_reason).toBeUndefined();
        expect(parsed.builds).toHaveLength(1);
        expect(parsed.builds[0].runes).toBeUndefined();
        expect(parsed.builds[0].view).toBe("keystone:8229");
        expect(parsed.builds[0].steps.map((step) => step.decision)).toEqual([
            "item_2",
        ]);
    });

    test("never throws on hostile input", () => {
        const hostile = new Proxy(
            {},
            {
                get() {
                    throw new Error("no");
                },
            },
        );
        expect(parseLolmixWinTables(hostile)).toBeUndefined();
        for (const junk of [0, "x", [[]], { a: 1 }]) {
            expect(() =>
                parseLolmixWinTables({
                    version: 1,
                    champion: junk,
                    views: [{ key: "all", kind: "all", tables: junk }, junk],
                    builds: junk,
                    pages: junk,
                    notes: junk,
                }),
            ).not.toThrow();
        }
    });
});

describe("win_tables in a LoLMix response", () => {
    test("is attached when the server sends a readable block", () => {
        const parsed = parseLolmixResponse({ ...response, win_tables: block });

        expect(parsed?.win_tables?.builds[0].keystone_id).toBe(8229);
    });

    test("is left out of the response when absent or unreadable", () => {
        for (const extra of [
            {},
            { win_tables: null },
            { win_tables: "bad" },
            { win_tables: { version: 9 } },
        ]) {
            const parsed = parseLolmixResponse({ ...response, ...extra });
            expect(parsed).toBeDefined();
            expect(parsed && "win_tables" in parsed).toBe(false);
        }
    });
});

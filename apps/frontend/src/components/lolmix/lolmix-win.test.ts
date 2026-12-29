/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type {
    LolmixWinBuild,
    LolmixWinTable,
    LolmixWinTableRow,
    LolmixWinTables,
    LolmixWinView,
} from "../../api/lolmix-win-tables";
import {
    LOLMIX_WIN_DEFAULT_FLOOR,
    formatLolmixWinGames,
    formatLolmixWinMargin,
    formatLolmixWinPoints,
    formatLolmixWinPointsExact,
    formatLolmixWinRate,
    formatLolmixWinShare,
    lolmixWinAxis,
    lolmixWinAxisMark,
    lolmixWinBaselineText,
    lolmixWinBuildHeading,
    lolmixWinContext,
    lolmixWinKeystoneTable,
    lolmixWinLobby,
    lolmixWinNumber,
    lolmixWinNumberClass,
    lolmixWinPickReason,
    lolmixWinRowIdentity,
    lolmixWinRunes,
    lolmixWinShownBuild,
    lolmixWinRowShare,
    lolmixWinStrip,
    lolmixWinStripBackground,
    lolmixWinTableFor,
    lolmixWinTableId,
    lolmixWinTableModel,
    lolmixWinViewLabel,
    type LolmixWinContext,
} from "./lolmix-win";

// Small hand-made inputs. Ids are real rune ids so the built-in tree layouts
// place them; there is no dataset, so names fall back to "Rune 8229".

const ENEMIES = [
    { slot: "top", champion_id: 122, champion_name: "Darius" },
    { slot: "support", champion_id: 99, champion_name: "Lux" },
];

const CTX: LolmixWinContext = {
    dataset: undefined,
    enemies: ENEMIES,
    championName: "Shaco",
    floor: 2000,
    minShare: 0.01,
};

function row(
    key: string,
    values: Partial<LolmixWinTableRow> & { n: number; diff: number },
): LolmixWinTableRow {
    return {
        key,
        ids: [Number(key)],
        wr: 0.5 + values.diff,
        share: 0.1,
        margin: 0.002,
        low_sample: false,
        low_share: false,
        marks: [],
        vs: [],
        ...values,
    };
}

function table(
    decision: LolmixWinTable["decision"],
    rows: LolmixWinTableRow[],
    extra: Partial<LolmixWinTable> = {},
): LolmixWinTable {
    return {
        decision,
        baseline: "champion",
        baseline_wr: 0.493,
        rows,
        rows_cut: 0,
        close: [],
        pick_ties: [],
        ...extra,
    };
}

const ALL_VIEW: LolmixWinView = { key: "all", kind: "all", tables: [] };

// Arcane Comet (8229) and First Strike (8369) cannot be told apart; Hail of
// Blades (9923) is the most picked; Conqueror (8010) has few games.
function keystoneTable(): LolmixWinTable {
    return table(
        "keystone",
        [
            row("8229", {
                n: 198000,
                diff: 0.0413,
                share: 0.176,
                lobby: {
                    shift: 0.007,
                    margin: 0.004,
                    enemies: 2,
                    notable: true,
                },
                vs: [
                    {
                        slot: "support",
                        champion_id: 99,
                        n: 9000,
                        shift: 0.004,
                        margin: 0.011,
                        low_sample: false,
                        notable: false,
                    },
                    {
                        slot: "top",
                        champion_id: 122,
                        n: 8000,
                        shift: 0.01,
                        margin: 0.012,
                        low_sample: false,
                        notable: false,
                    },
                ],
            }),
            row("8369", {
                n: 11000,
                diff: 0.039,
                share: 0.01,
                margin: 0.009,
            }),
            row("9923", {
                n: 625000,
                diff: -0.005,
                share: 0.56,
                margin: 0.001,
                vs: [
                    {
                        slot: "top",
                        champion_id: 122,
                        shift: 0.006,
                        margin: 0.004,
                        low_sample: false,
                        notable: true,
                    },
                    {
                        slot: "support",
                        champion_id: 99,
                        shift: -0.008,
                        margin: 0.005,
                        low_sample: false,
                        notable: true,
                    },
                ],
                lobby: { shift: -0.001, margin: 0.003, notable: false },
            }),
            row("8010", {
                n: 1600,
                diff: -0.072,
                share: 0.001,
                margin: 0.024,
                low_sample: true,
                low_share: false,
            }),
        ],
        {
            top: "8229",
            close: ["8369"],
            pick: "8229",
            pick_reason: "tied_most_games",
            most_picked: "9923",
        },
    );
}

function keystoneView(): LolmixWinView {
    return {
        key: "keystone:8229",
        kind: "keystone",
        keystone_id: 8229,
        games: 198000,
        wr: 0.534,
        tables: [
            table(
                "primary_1",
                [
                    row("8226", { n: 172000, diff: 0.001, share: 0.88 }),
                    row("8224", { n: 17000, diff: -0.015, share: 0.085 }),
                    row("8275", {
                        n: 0,
                        diff: 0,
                        share: 0,
                        marks: ["unplayed"],
                    }),
                ],
                {
                    baseline_wr: 0.534,
                    top: "8226",
                    pick: "8226",
                    pick_reason: "wins_most",
                    most_picked: "8226",
                },
            ),
            table(
                "primary_2",
                [
                    row("8210", { n: 187000, diff: 0, share: 0.96 }),
                    row("8234", { n: 2600, diff: -0.016, margin: 0.02 }),
                ],
                {
                    baseline_wr: 0.534,
                    top: "8210",
                    close: ["8234"],
                    pick: "8210",
                    pick_reason: "tied_most_games",
                    most_picked: "8210",
                },
            ),
            table(
                "secondary_tree",
                [
                    row("8000", { n: 172000, diff: 0.001, share: 0.88 }),
                    row("8100", { n: 17000, diff: -0.006, share: 0.086 }),
                ],
                { baseline_wr: 0.534, top: "8000", pick: "8000" },
            ),
            table(
                "secondary",
                [
                    row("9111", { n: 168000, diff: 0.001, share: 0.98 }),
                    row("8014", { n: 155000, diff: 0, share: 0.9 }),
                    row("9104", {
                        n: 1300,
                        diff: -0.043,
                        share: 0.008,
                        low_sample: true,
                        low_share: false,
                    }),
                ],
                {
                    baseline: "slot",
                    baseline_wr: 0.535,
                    tree_id: 8000,
                    pair: ["9111", "8014"],
                },
            ),
            table(
                "shard_1",
                [
                    row("5005", { n: 19000, diff: -0.014 }),
                    row("5007", { n: 158000, diff: 0.002 }),
                ],
                { baseline_wr: 0.534, top: "5007", pick: "5007" },
            ),
        ],
    };
}

function build(extra: Partial<LolmixWinBuild> = {}): LolmixWinBuild {
    return {
        keystone_id: 8229,
        view: "keystone:8229",
        games: 198000,
        wr: 0.534,
        diff: 0.0413,
        margin: 0.002,
        low_sample: false,
        low_share: false,
        runes: {
            primary_tree_id: 8200,
            secondary_tree_id: 8000,
            primary: [8229, 8226, 8210, 8236],
            secondary: [9111, 8014],
            shards: [5007, 5008, 5001],
        },
        steps: [],
        ...extra,
    };
}

function block(extra: Partial<LolmixWinTables> = {}): LolmixWinTables {
    return {
        version: 1,
        low_sample_games: 2000,
        champion: { games: 1120000, wr: 0.493 },
        start_keystone_id: 8229,
        views: [{ ...ALL_VIEW, tables: [keystoneTable()] }, keystoneView()],
        builds: [build()],
        pages: {
            keystones_wanted: [8229, 9923],
            keystones_loaded: [8229],
            first_items_wanted: [],
            first_items_loaded: [],
            failed: [{ kind: "keystone", id: 9923, reason: "timeout" }],
        },
        notes: [],
        ...extra,
    };
}

describe("win-rate numbers", () => {
    test("points carry their sign and a real minus", () => {
        expect(formatLolmixWinPoints(0.0413)).toBe("+4.1");
        expect(formatLolmixWinPoints(-0.005)).toBe("−0.5");
        expect(formatLolmixWinPoints(0.0004)).toBe("0.0");
        expect(formatLolmixWinPoints(-0.0004)).toBe("0.0");
        expect(formatLolmixWinPointsExact(0.0413)).toBe("+4.13");
        expect(formatLolmixWinPointsExact(-0.00004)).toBe("0.00");
    });

    test("margins, rates, games and shares", () => {
        expect(formatLolmixWinMargin(0.002)).toBe("±0.2");
        expect(formatLolmixWinMargin(0.0003)).toBe("±<0.1");
        expect(formatLolmixWinMargin(undefined)).toBeUndefined();
        expect(formatLolmixWinRate(0.534)).toBe("53.4%");
        expect(formatLolmixWinGames(198000)).toBe("198k");
        expect(formatLolmixWinGames(1600)).toBe("1.6k");
        expect(formatLolmixWinGames(308)).toBe("308");
        expect(formatLolmixWinShare(0.176)).toBe("18%");
        expect(formatLolmixWinShare(0.094)).toBe("9.4%");
        expect(formatLolmixWinShare(0.0996)).toBe("10%");
        expect(formatLolmixWinShare(0.0002)).toBe("<0.1%");
        expect(formatLolmixWinShare(1)).toBe("100%");
        expect(formatLolmixWinShare(undefined)).toBeUndefined();
    });

    test("a difference is clear only outside its margin", () => {
        const clear = lolmixWinNumber(0.0413, 0.002);
        expect(clear).toMatchObject({
            text: "+4.1",
            direction: "up",
            marginText: "±0.2",
            clear: true,
        });
        expect(lolmixWinNumber(-0.022, 0.025)).toMatchObject({
            text: "−2.2",
            direction: "down",
            clear: false,
        });
        expect(lolmixWinNumber(0.0001, 0.002).direction).toBe("flat");
        // No margin, no claim.
        expect(lolmixWinNumber(0.05, undefined)).toMatchObject({
            marginText: undefined,
            clear: false,
        });
    });

    test("colour follows the sign only for a clear difference", () => {
        expect(lolmixWinNumberClass(lolmixWinNumber(0.0413, 0.002))).toBe(
            "text-winrate-great",
        );
        expect(lolmixWinNumberClass(lolmixWinNumber(-0.022, 0.002))).toBe(
            "text-winrate-meh",
        );
        expect(lolmixWinNumberClass(lolmixWinNumber(-0.072, 0.024))).toBe(
            "text-winrate-shiggo",
        );
        // Inside the margin, whatever its size.
        expect(lolmixWinNumberClass(lolmixWinNumber(-0.022, 0.025))).toBe(
            "text-neutral-300",
        );
        expect(lolmixWinNumberClass(lolmixWinNumber(0.0001, 0.00001))).toBe(
            "text-neutral-300",
        );
    });
});

describe("win-rate words", () => {
    test("each pick reason has a tag and a sentence", () => {
        const place = { highest: false, mostPicked: false };
        const FLOORS = { floor: 2000, minShare: 0.01 };
        const label = (
            reason: Parameters<typeof lolmixWinPickReason>[0],
            at: Partial<typeof place> = {},
        ) => lolmixWinPickReason(reason, FLOORS, { ...place, ...at }).label;
        expect(label("wins_most")).toBe("wins most");
        expect(label("wins_most_tied")).toBe("wins most · tied");
        // A tied pick says whether it is the highest of the tied rows.
        expect(label("tied_most_games", { highest: true })).toBe(
            "wins most · tied",
        );
        expect(label("tied_most_games")).toBe("tied · more games");
        expect(label("tied_most_games", { mostPicked: true })).toBe(
            "tied · most picked",
        );
        expect(lolmixWinPickReason("only_option", FLOORS, place)).toEqual({
            label: "only option above the cutoff",
            text: "The only option with at least 2,000 games and a 1% pick rate.",
        });
        // Without a minimum pick rate only the games are named.
        const gamesOnly = { floor: 500, minShare: 0 };
        expect(
            lolmixWinPickReason("no_row_above_floor", gamesOnly, place).text,
        ).toBe(
            "No option has at least 500 games, so none is compared. This is the most picked one.",
        );
        expect(label(undefined)).toBe("in the build");
    });

    test("the wording makes no claim about cause", () => {
        const model = lolmixWinTableModel(keystoneTable(), ALL_VIEW, CTX);
        const words = JSON.stringify(model).toLowerCase();
        for (const banned of ["best", "optimal", "should", "because"]) {
            expect(words).not.toContain(banned);
        }
    });

    test("views and baselines are named by the games they hold", () => {
        expect(lolmixWinViewLabel(ALL_VIEW, CTX)).toBe("all Shaco games");
        expect(lolmixWinViewLabel(keystoneView(), CTX)).toBe("Rune 8229 games");
        const firstItem: LolmixWinView = {
            key: "first_item:6653",
            kind: "first_item",
            item_id: 6653,
            tables: [],
        };
        expect(lolmixWinViewLabel(firstItem, CTX)).toBe(
            "after Item 6653, all keystones",
        );
        expect(lolmixWinBaselineText(keystoneTable(), ALL_VIEW, CTX)).toBe(
            "against all Shaco games (49.3%)",
        );
        expect(
            lolmixWinBaselineText(
                { baseline: "champion", baseline_wr: 0.534 },
                keystoneView(),
                CTX,
            ),
        ).toBe("against Rune 8229 games (53.4%)");
        expect(
            lolmixWinBaselineText(
                { baseline: "champion", baseline_wr: undefined },
                firstItem,
                CTX,
            ),
        ).toBe("against games with Item 6653 first");
        expect(
            lolmixWinBaselineText(
                { baseline: "slot", baseline_wr: 0.52 },
                keystoneView(),
                CTX,
            ),
        ).toBe("against the games in this table (52.0%)");
    });
});

describe("win-rate row names", () => {
    test("a starter collapses repeated items", () => {
        const identity = lolmixWinRowIdentity(
            "starter",
            { key: "1056_2003_2003", ids: [1056, 2003, 2003] },
            CTX,
        );
        expect(identity.name).toBe("Item 1056 + Item 2003 ×2");
        expect(identity.icons).toHaveLength(2);
        expect(identity.icons[1]).toMatchObject({ kind: "item", count: 2 });
    });

    test("comparison rows of boots and support items have a name", () => {
        expect(
            lolmixWinRowIdentity("boots", { key: "9999", ids: [9999] }, CTX)
                .name,
        ).toBe("No boots");
        expect(
            lolmixWinRowIdentity("support_item", { key: "0", ids: [0] }, CTX)
                .name,
        ).toBe("No quest item");
    });

    test("skill rows read from their key", () => {
        const order = lolmixWinRowIdentity(
            "skill_order",
            { key: "QEW", ids: [] },
            CTX,
        );
        expect(order.name).toBe("Q › E › W");
        expect(order.icons).toEqual([
            { kind: "skill", slot: "Q", name: "Q", level: undefined },
            { kind: "skill", slot: "E", name: "E", level: undefined },
            { kind: "skill", slot: "W", name: "W", level: undefined },
        ]);
        const start = lolmixWinRowIdentity(
            "skill_start",
            { key: "EQW", ids: [] },
            CTX,
        );
        expect(start.name).toBe("E Q W");
        expect(start.icons[2]).toEqual({
            kind: "skill",
            slot: "W",
            name: "Level 3: W",
            level: 3,
        });
    });

    test("spell pairs keep both ids", () => {
        const pair = lolmixWinRowIdentity(
            "summoners",
            { key: "4_11", ids: [4, 11] },
            CTX,
        );
        expect(pair.name).toBe("Spell 4 + Spell 11");
        expect(pair.icons.map((icon) => icon.kind)).toEqual(["spell", "spell"]);
    });
});

describe("win-rate axis", () => {
    test("the domain covers the counted rows with their margins and zero", () => {
        const axis = lolmixWinAxis([
            { diff: 0.04, margin: 0.01, scale: true },
            { diff: -0.02, margin: 0.005, scale: true },
            // Low sample: does not stretch the axis.
            { diff: -0.2, margin: 0.1, scale: false },
        ]);
        // 0.075 wide before the 6% padding either side.
        expect(axis.max).toBeCloseTo(0.05 + 0.075 * 0.06, 6);
        expect(axis.min).toBeCloseTo(-0.025 - 0.075 * 0.06, 6);
        expect(axis.zero).toBeCloseTo(-axis.min / (axis.max - axis.min), 6);
        expect(axis.minText).toBe("−3.0");
        expect(axis.maxText).toBe("+5.5");
    });

    test("an end that zero sits close to has no label", () => {
        const high = lolmixWinAxis([
            { diff: 0.004, margin: 0.001, scale: true },
            { diff: -0.03, margin: 0.005, scale: true },
        ]);
        expect(high.zero).toBeGreaterThan(0.7);
        expect(high.maxText).toBeUndefined();
        expect(high.minText).toBe("−3.7");
        const low = lolmixWinAxis([
            { diff: 0.03, margin: 0.005, scale: true },
            { diff: -0.004, margin: 0.001, scale: true },
        ]);
        expect(low.minText).toBeUndefined();
        expect(low.maxText).toBe("+3.7");
    });

    test("near-equal rows do not look like a spread", () => {
        const axis = lolmixWinAxis([
            { diff: 0.0005, margin: 0.0001, scale: true },
            { diff: -0.0003, margin: 0.0001, scale: true },
        ]);
        expect(axis.min).toBeLessThanOrEqual(-0.005);
        expect(axis.max).toBeGreaterThanOrEqual(0.005);
        expect(axis.zero).toBeCloseTo(0.5, 6);
    });

    test("a table of rows that do not count still gets an axis", () => {
        const axis = lolmixWinAxis([{ diff: 0.1, margin: 0.05, scale: false }]);
        expect(axis.max).toBeGreaterThan(0.15);
    });

    test("marks are clamped and say when the dot lies beyond", () => {
        const axis = lolmixWinAxis([
            { diff: 0.04, margin: 0.01, scale: true },
            { diff: -0.02, margin: 0.005, scale: true },
        ]);
        const inside = lolmixWinAxisMark(axis, 0.04, 0.01);
        expect(inside.beyond).toBeUndefined();
        expect(inside.from).toBeLessThan(inside.at);
        expect(inside.to).toBeGreaterThan(inside.at);
        expect(inside.to).toBeLessThanOrEqual(1);
        const beyond = lolmixWinAxisMark(axis, -0.2, 0.1);
        expect(beyond).toEqual({ at: 0, from: 0, to: 0, beyond: "low" });
        expect(lolmixWinAxisMark(axis, 0.3, undefined).beyond).toBe("high");
        // Without a margin the whisker has no length.
        const bare = lolmixWinAxisMark(axis, 0.01, undefined);
        expect(bare.from).toBe(bare.at);
        expect(bare.to).toBe(bare.at);
    });
});

describe("win-rate strip", () => {
    const boots = table("boots", [
        row("1", { n: 40000, diff: 0.02 }),
        row("2", { n: 90000, diff: -0.01 }),
        row("3", { n: 100, diff: 0.3, low_sample: true }),
        row("4", { n: 5000, diff: -0.2, marks: ["pseudo"] }),
    ]);

    test("a tick per option with enough games, taller with more games", () => {
        const strip = lolmixWinStrip(boots, "1")!;
        expect(strip.ticks.map((tick) => tick.key)).toEqual(["1", "2"]);
        const [first, second] = strip.ticks;
        expect(first!.at).toBeGreaterThan(strip.zero);
        expect(second!.at).toBeLessThan(strip.zero);
        expect(second!.height).toBe(1);
        expect(first!.height).toBeCloseTo(2 / 3);
        expect([first!.picked, second!.picked]).toEqual([true, false]);
        expect(strip.from).toBeLessThanOrEqual(first!.at);
        expect(strip.to).toBeGreaterThanOrEqual(first!.at);
    });

    test("a table without a row above the floor shows all its options", () => {
        const thin = table("boots", [
            row("1", { n: 900, diff: 0.02, low_sample: true }),
            row("2", { n: 90, diff: 0.1, low_sample: true }),
        ]);
        expect(lolmixWinStrip(thin, "1")!.ticks).toHaveLength(2);
    });

    test("one option has no strip", () => {
        expect(
            lolmixWinStrip(
                table("boots", [row("1", { n: 9000, diff: 0 })]),
                "1",
            ),
        ).toBeUndefined();
        expect(lolmixWinStrip(boots, "9")).toBeUndefined();
    });

    test("it is one background with a layer per tick", () => {
        const css = lolmixWinStripBackground(lolmixWinStrip(boots, "1")!);
        // Two ticks, the pick's margin, zero and the ground line.
        expect(css.match(/linear-gradient/g)).toHaveLength(5);
        expect(css).not.toContain("NaN");
    });
});

describe("win-rate lobby shifts", () => {
    test("a notable average is the row's mark", () => {
        const lobby = lolmixWinLobby(keystoneTable().rows[0]!, CTX);
        expect(lobby?.mark).toEqual({
            direction: "up",
            text: "+0.7",
            label: "lobby",
            more: 0,
        });
        // In the response's enemy order, not the row's.
        expect(lobby?.enemies.map((entry) => entry.enemy)).toEqual([
            "Darius",
            "Lux",
        ]);
        expect(lobby?.average).toMatchObject({ text: "+0.7", enemies: 2 });
        expect(lobby?.title.split("\n")).toEqual([
            "Against this lobby, compared with Shaco's other games:",
            "vs Darius: +1.00 ±1.20 points compared with the other games · 8,000 games",
            "vs Lux: +0.40 ±1.10 points compared with the other games · 9,000 games",
            "Average over 2 enemies: +0.70 ±0.40 · outside its margin",
        ]);
    });

    test("otherwise the strongest notable enemy, with a count of the rest", () => {
        const lobby = lolmixWinLobby(keystoneTable().rows[2]!, CTX);
        expect(lobby?.mark).toEqual({
            direction: "down",
            text: "−0.8",
            label: "vs Lux",
            more: 1,
        });
    });

    test("nothing notable, nothing to show", () => {
        const quiet = lolmixWinLobby(
            {
                vs: [
                    {
                        slot: "top",
                        shift: 0.002,
                        margin: 0.01,
                        low_sample: false,
                        notable: false,
                    },
                ],
                lobby: { shift: 0.002, margin: 0.01, notable: false },
            },
            CTX,
        );
        expect(quiet?.mark).toBeUndefined();
        expect(lolmixWinLobby({ vs: [] }, CTX)).toBeUndefined();
    });

    test("an enemy the response does not name falls back to its lane", () => {
        const lobby = lolmixWinLobby(
            {
                vs: [
                    {
                        slot: "jungle",
                        shift: 0.02,
                        margin: 0.01,
                        low_sample: false,
                        notable: true,
                    },
                ],
            },
            CTX,
        );
        expect(lobby?.mark?.label).toBe("vs Jungle");
    });
});

describe("win-rate table model", () => {
    test("rows keep the server's order with everything a row draws", () => {
        const model = lolmixWinTableModel(keystoneTable(), ALL_VIEW, CTX);
        expect(model).toMatchObject({
            id: "all/keystone",
            decision: "keystone",
            viewKey: "all",
            label: "Keystone",
            viewLabel: "all Shaco games",
            baselineText: "against all Shaco games (49.3%)",
            cutText: undefined,
        });
        expect(model.rows.map((entry) => entry.key)).toEqual([
            "8229",
            "8369",
            "9923",
            "8010",
        ]);
        expect(model.rows[0]).toMatchObject({
            name: "Rune 8229",
            wrText: "54.1%",
            gamesText: "198k",
            shareText: "18%",
            picked: true,
            underCutoff: false,
            marked: false,
            tail: false,
            select: undefined,
        });
        expect(model.rows[0]!.diff).toMatchObject({
            text: "+4.1",
            marginText: "±0.2",
            clear: true,
        });
        expect(model.rows[0]!.title).toBe(
            "Rune 8229: 54.13% win rate in 198,000 games (18% of the table) · +4.13 ±0.20 points against all Shaco games (49.3%)",
        );
    });

    test("tags: the pick says why, ties and the most picked row are named", () => {
        const model = lolmixWinTableModel(keystoneTable(), ALL_VIEW, CTX);
        const tags = (key: string) =>
            model.rows
                .find((entry) => entry.key === key)!
                .tags.map((tag) => `${tag.kind}:${tag.label}`);
        // The pick's tag already says "tied".
        expect(tags("8229")).toEqual(["pick:wins most · tied"]);
        expect(tags("8369")).toEqual(["tied:tied"]);
        expect(tags("9923")).toEqual(["most-picked:most picked"]);
        expect(tags("8010")).toEqual(["low-sample:low sample"]);
    });

    test("a pick on top of the rows it is tied with says so once", () => {
        const model = lolmixWinTableModel(
            { ...keystoneTable(), pick_reason: "wins_most_tied" },
            ALL_VIEW,
            CTX,
        );
        expect(model.rows[0]!.tags.map((tag) => tag.label)).toEqual([
            "wins most · tied",
        ]);
    });

    test("a tied row that is not the pick is tagged even when it is on top", () => {
        const input = keystoneTable();
        const model = lolmixWinTableModel(
            { ...input, top: "8369", close: ["8229"] },
            ALL_VIEW,
            CTX,
        );
        expect(model.rows[1]!.tags.map((tag) => tag.label)).toEqual(["tied"]);
        expect(model.rows[0]!.tags.map((tag) => tag.label)).toEqual([
            "tied · more games",
        ]);
    });

    test("a tag that says most picked is not followed by the same words", () => {
        const model = lolmixWinTableModel(
            {
                ...keystoneTable(),
                top: "8369",
                close: ["8229"],
                most_picked: "8229",
            },
            ALL_VIEW,
            CTX,
        );
        expect(model.rows[0]!.tags.map((tag) => tag.label)).toEqual([
            "tied · most picked",
        ]);
    });

    test("a clear pick is not called tied, and no row gets a tag for nothing", () => {
        const model = lolmixWinTableModel(
            table(
                "boots",
                [
                    row("3020", { n: 90000, diff: 0.012 }),
                    row("3158", { n: 30000, diff: -0.004 }),
                    row("9999", {
                        n: 20000,
                        diff: -0.09,
                        marks: ["pseudo"],
                    }),
                ],
                {
                    top: "3020",
                    pick: "3020",
                    pick_reason: "wins_most",
                    most_picked: "3020",
                },
            ),
            ALL_VIEW,
            CTX,
        );
        expect(model.rows[0]!.tags.map((tag) => tag.label)).toEqual([
            "wins most",
            "most picked",
        ]);
        expect(model.rows[1]!.tags).toEqual([]);
        expect(model.rows[2]).toMatchObject({
            name: "No boots",
            marked: true,
        });
        expect(model.rows[2]!.tags.map((tag) => tag.label)).toEqual([
            "no finished boots",
        ]);
    });

    test("marks have fixed words", () => {
        const model = lolmixWinTableModel(
            table("item_2", [
                row("3089", { n: 5000, diff: 0.05, marks: ["snowball"] }),
                row("3869", { n: 5000, diff: 0.01, marks: ["support_quest"] }),
                row("3020", { n: 5000, diff: 0.0, marks: ["boots"] }),
                row("1", { n: 5000, diff: -0.01, marks: ["some_new_mark"] }),
            ]),
            ALL_VIEW,
            CTX,
        );
        expect(model.rows.map((entry) => entry.tags[0]!.label)).toEqual([
            "bought when ahead",
            "quest item",
            "boots",
            "some new mark",
        ]);
        const support = lolmixWinTableModel(
            table("support_item", [
                row("0", { n: 5000, diff: -0.05, marks: ["pseudo"] }),
            ]),
            ALL_VIEW,
            CTX,
        );
        expect(support.rows[0]!.tags[0]!.label).toBe("no quest item");
    });

    test("low-sample and marked rows do not stretch the axis", () => {
        const model = lolmixWinTableModel(keystoneTable(), ALL_VIEW, CTX);
        // Conqueror at −7.2 lies beyond an axis that ends near −0.6.
        expect(model.axis.min).toBeGreaterThan(-0.02);
        expect(model.rows[3]!.axis!.beyond).toBe("low");
        expect(model.rows[0]!.axis!.beyond).toBeUndefined();
    });

    test("three or more untagged low-sample rows fold into a tail", () => {
        const few = (key: string, diff: number) =>
            row(key, { n: 900, diff, margin: 0.03, low_sample: true });
        const input = keystoneTable();
        const model = lolmixWinTableModel(
            {
                ...input,
                rows: [...input.rows, few("8005", -0.08), few("8008", -0.09)],
            },
            ALL_VIEW,
            CTX,
        );
        expect(model.tailCount).toBe(3);
        expect(model.tailLabel).toBe(
            "3 more with under 2,000 games or a 1% pick rate",
        );
        expect(
            model.rows.filter((entry) => entry.tail).map((e) => e.key),
        ).toEqual(["8010", "8005", "8008"]);
    });

    test("a rarely picked row is treated like a low-sample one", () => {
        const rare = (key: string, diff: number) =>
            row(key, { n: 9000, diff, share: 0.004, low_share: true });
        const input = keystoneTable();
        const pick = input.rows[0]!;
        const model = lolmixWinTableModel(
            {
                ...input,
                rows: [
                    rare("8021", 0.3),
                    ...input.rows,
                    rare("8005", -0.08),
                    rare("8008", -0.09),
                ],
            },
            ALL_VIEW,
            CTX,
        );
        const shown = model.rows.find((entry) => entry.key === "8021")!;
        expect(shown).toMatchObject({ underCutoff: true, tail: true });
        expect(shown.tags).toEqual([
            {
                kind: "low-sample",
                label: "under 1%",
                title: "Picked in under 1% of these games, the minimum pick rate these tables were made with.",
            },
        ]);
        // A share that rounds up to the pick rate does not contradict the tag.
        const share = (value: number, minShare: number) =>
            lolmixWinRowShare(
                { share: value, low_share: value < minShare },
                { floor: 2000, minShare },
            );
        expect(share(0.04999, 0.05)).toBe("<5%");
        expect(share(0.00496, 0.005)).toBe("<0.5%");
        expect(share(0.199, 0.2)).toBe("<20%");
        expect(share(0.0494, 0.05)).toBe("4.9%");
        expect(share(0.05, 0.05)).toBe("5.0%");
        // It does not stretch the axis of the rows that are compared.
        expect(model.axis).toEqual(
            lolmixWinTableModel(input, ALL_VIEW, CTX).axis,
        );
        // Nor is it a tick among them, unless there are no others.
        const strip = (rows: LolmixWinTableRow[]) =>
            lolmixWinStrip(table("boots", rows), pick.key)?.ticks.map(
                (tick) => tick.key,
            );
        const other = row("8010", { n: 9000, diff: -0.01 });
        expect(strip([rare("8021", 0.3), pick, other])).toEqual([
            pick.key,
            other.key,
        ]);
        expect(
            strip([rare("8021", 0.3), { ...pick, low_share: true }]),
        ).toEqual(["8021", pick.key]);
    });

    test("one or two low-sample rows stay in view", () => {
        const model = lolmixWinTableModel(keystoneTable(), ALL_VIEW, CTX);
        expect(model.tailCount).toBe(0);
        expect(model.tailLabel).toBeUndefined();
        expect(model.rows.some((entry) => entry.tail)).toBe(false);
    });

    test("a low-sample row with a tag of its own never folds", () => {
        const few = (key: string) =>
            row(key, { n: 900, diff: -0.01, margin: 0.03, low_sample: true });
        const model = lolmixWinTableModel(
            table("starter", [few("1"), few("2"), few("3"), few("4")], {
                pick: "1",
                pick_reason: "no_row_above_floor",
                most_picked: "1",
            }),
            ALL_VIEW,
            CTX,
        );
        expect(model.rows[0]!.tail).toBe(false);
        expect(model.rows[0]!.tags.map((tag) => tag.label)).toEqual([
            "under the cutoff · most picked",
        ]);
        expect(model.rows[0]!.tags[0]!.kind).toBe("low-sample");
        expect(model.tailCount).toBe(3);
    });

    test("cut rows and item minutes are said once", () => {
        const model = lolmixWinTableModel(
            table(
                "item_2",
                [
                    row("3089", { n: 5000, diff: 0.02, minute: 17.6 }),
                    row("3157", { n: 4000, diff: 0.01 }),
                ],
                { baseline: "slot", baseline_wr: 0.55, rows_cut: 93 },
            ),
            keystoneView(),
            CTX,
        );
        expect(model.cutText).toBe("93 rarely played rows are not listed");
        expect(model.baselineText).toBe(
            "against the games in this table (55.0%)",
        );
        expect(model.headText).toBe(
            "Rune 8229 games, against the games in this table (55.0%)",
        );
        expect(model.rows[0]!.title).toContain(
            "finished at minute 18 on average",
        );
        expect(model.rows[1]!.title).not.toContain("minute");
        const one = lolmixWinTableModel(
            table("item_3", [], { rows_cut: 1 }),
            ALL_VIEW,
            CTX,
        );
        expect(one.cutText).toBe("1 rarely played row is not listed");
        expect(one.rows).toEqual([]);
    });

    test("a table is found by view and decision, or not at all", () => {
        expect(lolmixWinTableId("all", "keystone")).toBe("all/keystone");
        expect(lolmixWinTableFor(block(), "all", "keystone", CTX)?.id).toBe(
            "all/keystone",
        );
        expect(
            lolmixWinTableFor(block(), "keystone:8229", "primary_1", CTX)?.id,
        ).toBe("keystone:8229/primary_1");
        expect(
            lolmixWinTableFor(block(), "all", "primary_1", CTX),
        ).toBeUndefined();
        expect(
            lolmixWinTableFor(block(), "keystone:1", "primary_1", CTX),
        ).toBeUndefined();
    });
});

describe("win-rate keystones and builds", () => {
    test("the shown build follows the selection, then the server, then the list", () => {
        const second = build({ keystone_id: 9923, view: "keystone:9923" });
        const two = block({ builds: [build(), second] });
        expect(lolmixWinShownBuild(two, 9923)).toBe(second);
        expect(lolmixWinShownBuild(two, undefined)?.keystone_id).toBe(8229);
        // A remembered keystone whose page is gone in the new response.
        expect(lolmixWinShownBuild(two, 8010)?.keystone_id).toBe(8229);
        expect(
            lolmixWinShownBuild(
                block({ builds: [second], start_keystone_id: 8229 }),
                undefined,
            ),
        ).toBe(second);
        expect(
            lolmixWinShownBuild(
                block({ builds: [build(), second], start_keystone_id: 9923 }),
                undefined,
            ),
        ).toBe(second);
        expect(
            lolmixWinShownBuild(block({ builds: [] }), 8229),
        ).toBeUndefined();
    });

    test("keystone rows say whether they select a build, and why not", () => {
        const model = lolmixWinKeystoneTable(block(), CTX)!;
        const select = (key: string) =>
            model.rows.find((entry) => entry.key === key)!.select;
        expect(select("8229")).toEqual({
            available: true,
            title: "Show the Rune 8229 build",
        });
        expect(select("9923")).toEqual({
            available: false,
            title: "No build: the page of Rune 9923 games did not load",
        });
        expect(select("8369")).toEqual({
            available: false,
            title: "No build: LoLMix loads the pages of up to three keystones, and Rune 8369 is not one of them",
        });
    });

    test("a row that selects a build stays in view however few games it has", () => {
        const few = (key: string) =>
            row(key, { n: 300, diff: 0, low_sample: true });
        const view: LolmixWinView = {
            ...ALL_VIEW,
            tables: [
                table("keystone", [
                    row("8128", { n: 9000, diff: 0.01 }),
                    ...["8229", "8369", "9923", "8010"].map(few),
                ]),
            ],
        };
        const model = lolmixWinKeystoneTable(
            block({ views: [view], builds: [build()] }),
            CTX,
        )!;
        expect(
            model.rows.filter((entry) => entry.tail).map((entry) => entry.key),
        ).toEqual(["8369", "9923", "8010"]);
        expect(model.tailCount).toBe(3);
    });

    test("without a keystone table there is no keystone model", () => {
        expect(
            lolmixWinKeystoneTable(block({ views: [keystoneView()] }), CTX),
        ).toBeUndefined();
    });

    test("the heading is the keystone's row over all games", () => {
        const heading = lolmixWinBuildHeading(block(), build(), CTX);
        expect(heading).toMatchObject({
            name: "Rune 8229",
            wrText: "53.4%",
            gamesText: "198k",
            shareText: "18%",
            treesText: "Sorcery · Precision",
        });
        expect(heading.diff).toMatchObject({
            text: "+4.1",
            marginText: "±0.2",
        });
        expect(heading.tags.map((tag) => tag.label)).toEqual([
            "wins most · tied",
        ]);
    });

    test("a build without numbers of its own takes them from its row", () => {
        const heading = lolmixWinBuildHeading(
            block(),
            build({
                games: undefined,
                wr: undefined,
                diff: undefined,
                margin: undefined,
                runes: undefined,
            }),
            CTX,
        );
        expect(heading.diff?.text).toBe("+4.1");
        expect(heading.wrText).toBe("54.1%");
        expect(heading.gamesText).toBe("198k");
        expect(heading.treesText).toBeUndefined();
    });
});

describe("win-rate rune page", () => {
    test("rows are in the client's order with the build's picks", () => {
        const runes = lolmixWinRunes(block(), build(), CTX)!;
        expect(runes).toMatchObject({
            viewKey: "keystone:8229",
            baselineText:
                "each option against Rune 8229 games (53.4%), the secondary runes apart",
        });
        expect(runes.primary).toMatchObject({ id: 8200, name: "Sorcery" });
        expect(runes.primary.keystones.map((option) => option.id)).toEqual([
            8214, 8229, 8230, 8992,
        ]);
        expect(
            runes.primary.keystones.filter((o) => o.picked).map((o) => o.id),
        ).toEqual([8229]);
        // The keystone row has icons only.
        expect(runes.primary.keystones[1]!.diff).toBeUndefined();

        const first = runes.primary.rows[0]!;
        expect(first).toMatchObject({
            key: "primary_1",
            decision: "primary_1",
            label: "Row 1",
            tableId: "keystone:8229/primary_1",
        });
        expect(first.options.map((option) => option.id)).toEqual([
            8224, 8226, 8275,
        ]);
        expect(first.options[1]).toMatchObject({
            picked: true,
            tied: false,
            gamesText: "172k",
            shareText: "88%",
        });
        expect(first.options[1]!.diff?.text).toBe("+0.1");
        expect(first.title).toContain("Primary row 1, against Rune 8229 games");
    });

    test("a page without one option above the floor says so once", () => {
        expect(lolmixWinRunes(block(), build(), CTX)!.thinText).toBeUndefined();
        const thin = block();
        thin.views = thin.views.map((view) => ({
            ...view,
            tables: view.tables.map((t) => ({
                ...t,
                pick_reason: "no_row_above_floor" as const,
            })),
        }));
        expect(lolmixWinRunes(thin, build(), CTX)!.thinText).toBe(
            "under the cutoff: every option here has under 2,000 games or a 1% pick rate",
        );
    });

    test("a rune nobody took has no numbers", () => {
        const runes = lolmixWinRunes(block(), build(), CTX)!;
        const unplayed = runes.primary.rows[0]!.options[2]!;
        expect(unplayed.diff).toBeUndefined();
        expect(unplayed.shareText).toBeUndefined();
        // Neither in the tooltip nor in the full table: the server's zeros are
        // no win rate.
        expect(unplayed.title).toBe("Rune 8275: not played in these games");
        const model = lolmixWinTableFor(
            block(),
            "keystone:8229",
            "primary_1",
            CTX,
        )!;
        const entry = model.rows.find((r) => r.key === "8275")!;
        expect(entry).toMatchObject({
            diff: undefined,
            wrText: undefined,
            shareText: undefined,
            axis: undefined,
            gamesText: "0",
            title: "Rune 8275: not played in these games",
        });
    });

    test("an option the page cannot tell from the highest one is tied", () => {
        const runes = lolmixWinRunes(block(), build(), CTX)!;
        const second = runes.primary.rows[1]!;
        expect(second.options.map((o) => [o.id, o.picked, o.tied])).toEqual([
            [8210, true, false],
            [8234, false, true],
            // In the layout, not in the table.
            [8233, false, false],
        ]);
        expect(second.options[2]!.diff).toBeUndefined();
        expect(second.options[2]!.gamesText).toBeUndefined();
    });

    test("a row without a table still shows the build's pick", () => {
        const runes = lolmixWinRunes(block(), build(), CTX)!;
        const third = runes.primary.rows[2]!;
        expect(third.tableId).toBeUndefined();
        expect(third.title).toBeUndefined();
        expect(third.options.filter((o) => o.picked).map((o) => o.id)).toEqual([
            8236,
        ]);
    });

    test("the secondary side has the other trees, the pair and the shards", () => {
        const runes = lolmixWinRunes(block(), build(), CTX)!;
        const secondary = runes.secondary!;
        expect(secondary).toMatchObject({
            id: 8000,
            name: "Precision",
            baselineText:
                "these runes against games with Precision secondary (53.5%)",
        });
        // The same words where the runes' numbers are given in full.
        expect(secondary.rows[0]!.title).toContain(
            "Secondary runes, against games with Precision secondary",
        );
        // Every tree but the primary one, in the client's order.
        expect(secondary.trees?.options.map((option) => option.id)).toEqual([
            8000, 8100, 8400, 8300,
        ]);
        expect(
            secondary.trees?.options.filter((o) => o.picked).map((o) => o.id),
        ).toEqual([8000]);
        expect(secondary.rows.map((entry) => entry.key)).toEqual([
            "secondary_1",
            "secondary_2",
            "secondary_3",
        ]);
        // One table behind the three rows.
        expect(new Set(secondary.rows.map((entry) => entry.tableId))).toEqual(
            new Set(["keystone:8229/secondary"]),
        );
        const picked = secondary.rows.flatMap((entry) =>
            entry.options.filter((o) => o.picked).map((o) => o.id),
        );
        expect(picked).toEqual([9111, 8014]);
        const few = secondary.rows[1]!.options.find(
            (option) => option.id === 9104,
        );
        expect(few).toMatchObject({ underCutoff: true, gamesText: "1.3k" });

        expect(runes.shards.map((entry) => entry.label)).toEqual([
            "Offense",
            "Flex",
            "Defense",
        ]);
        expect(runes.shards[0]!.options.map((option) => option.id)).toEqual([
            5008, 5005, 5007,
        ]);
        expect(
            runes.shards.map(
                (entry) => entry.options.find((o) => o.picked)?.id,
            ),
        ).toEqual([5007, 5008, 5001]);
        expect(runes.shards[0]!.tableId).toBe("keystone:8229/shard_1");
        expect(runes.shards[1]!.tableId).toBeUndefined();
    });

    test("without secondary runes one baseline holds for the whole page", () => {
        const input = block();
        input.views = input.views.map((view) => ({
            ...view,
            tables: view.tables.filter((t) => t.decision !== "secondary"),
        }));
        const runes = lolmixWinRunes(input, build(), CTX)!;
        expect(runes.baselineText).toBe(
            "each option against Rune 8229 games (53.4%)",
        );
        expect(runes.secondary!.baselineText).toBeUndefined();
    });

    test("without a rune page the picks come from the tables", () => {
        const runes = lolmixWinRunes(
            block(),
            build({ runes: undefined }),
            CTX,
        )!;
        // The tree is found from the keystone.
        expect(runes.primary.id).toBe(8200);
        expect(
            runes.primary.rows.map(
                (entry) => entry.options.find((o) => o.picked)?.id,
            ),
        ).toEqual([8226, 8210, undefined]);
        expect(runes.secondary?.id).toBe(8000);
        expect(
            runes.secondary?.rows.flatMap((entry) =>
                entry.options.filter((o) => o.picked).map((o) => o.id),
            ),
        ).toEqual([9111, 8014]);
        expect(runes.shards[0]!.options.find((o) => o.picked)?.id).toBe(5007);
    });

    test("a rune the layout does not know is still listed", () => {
        const input = block();
        const view = input.views[1]!;
        view.tables[0]!.rows.push(row("8999", { n: 4000, diff: 0.002 }));
        const runes = lolmixWinRunes(input, build(), CTX)!;
        expect(runes.primary.rows[0]!.options.map((o) => o.id)).toEqual([
            8224, 8226, 8275, 8999,
        ]);
    });

    test("no view, no rune page", () => {
        expect(
            lolmixWinRunes(block(), build({ view: "keystone:1" }), CTX),
        ).toBeUndefined();
    });
});

describe("a response without the block", () => {
    test("the context still has the default floor", () => {
        const ctx = lolmixWinContext(
            { enemies: ENEMIES, champion_name: "Shaco", win_tables: undefined },
            undefined,
        );
        expect(ctx).toEqual({
            dataset: undefined,
            enemies: ENEMIES,
            championName: "Shaco",
            floor: LOLMIX_WIN_DEFAULT_FLOOR,
            minShare: 0,
        });
    });

    test("an empty block gives no table, no build and no rune page", () => {
        const empty = block({
            views: [],
            builds: [],
            start_keystone_id: undefined,
        });
        const ctx = lolmixWinContext(
            { enemies: [], champion_name: "Shaco", win_tables: empty },
            undefined,
        );
        expect(ctx.floor).toBe(2000);
        expect(lolmixWinKeystoneTable(empty, ctx)).toBeUndefined();
        expect(lolmixWinShownBuild(empty, 8229)).toBeUndefined();
        expect(lolmixWinTableFor(empty, "all", "boots", ctx)).toBeUndefined();
    });
});

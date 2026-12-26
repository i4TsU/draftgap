import { describe, expect, test } from "bun:test";
import { parseLolmixResponse } from "../../api/lolmix-api";
import { parseLolmixRuneRecommendation } from "../../api/lolmix-rune-recommendation";
import { lolmixAdvantageTitle } from "./lolmix-rune-field";
import { lolmixRuneView } from "./lolmix-rune-recs";

// Small hand-made payloads in the shape of the server's newer
// rune_recommendation keys (Yasuo mid, invented numbers).

type Raw = Record<string, unknown>;

const TREE: Record<number, number> = { 8008: 8000, 8021: 8000, 8437: 8400 };

function slot(name: string, row: number, id: number, extra: Raw = {}) {
    return {
        slot: name,
        row,
        rune_id: id,
        name: `Rune ${id}`,
        source: "popularity",
        alternates: [],
        matchup_suggestion: null,
        swapped_from: null,
        ...extra,
    };
}

function page(id: string, keystone: number, extra: Raw = {}, slots: Raw = {}) {
    const tree = TREE[keystone]!;
    const base = [
        slot("keystone", 0, keystone, { tree_id: tree }),
        slot("primary1", 1, tree === 8000 ? 9101 : 8446, { tree_id: tree }),
        slot("primary2", 2, tree === 8000 ? 9104 : 8429, { tree_id: tree }),
        slot("primary3", 3, tree === 8000 ? 8014 : 8451, { tree_id: tree }),
        slot("secondary1", 2, 8345, { tree_id: 8300 }),
        slot("secondary2", 3, 8347, { tree_id: 8300 }),
        slot("shard_offense", 0, 5005),
        slot("shard_flex", 1, 5008),
        slot("shard_defense", 2, 5011),
    ];
    return {
        id,
        role: "alternative",
        reason: "alt_keystone",
        primary_tree_id: tree,
        secondary_tree_id: 8300,
        slots: base.map((s) => ({ ...s, ...((slots[s.slot] as Raw) ?? {}) })),
        keystone: { id: keystone, name: `Key ${keystone}`, wr: 0.5, pr: 0.5 },
        secondary_tree: { tree_id: 8300, share: 0.43, scope: "all_keystones" },
        advantage: null,
        variants: [],
        ...extra,
    };
}

const DEFAULT_EXTRA = { role: "recommended", reason: "most_played" };

function key(id: number, share: number, standing: string, extra: Raw = {}) {
    return {
        id,
        name: `Key ${id}`,
        share,
        page_id: null,
        wr: 0.5,
        n: 10000,
        standing,
        tag: null,
        ...extra,
    };
}

function view(pages: unknown[], extra: Raw = {}) {
    const data = parseLolmixResponse({
        schema_version: 1,
        champion_id: 157,
        champion_name: "Yasuo",
        lane: "middle",
        patch: "30",
        tier: "all",
        queue: 420,
        region: "all",
        top_n: 8,
        sections_requested: ["rune_page"],
        sections_returned: ["rune_page"],
        enemies: [
            {
                champion_id: 238,
                champion_name: "Zed",
                lane: "middle",
                slot: "lane",
            },
        ],
        warnings: [],
        sections: [],
        rune_recommendation: {
            version: 1,
            default_page_id: "a",
            pages,
            ...extra,
        },
    });
    return lolmixRuneView(data!, undefined)!;
}

const decision = (verdict: string, shape: string, options: unknown[]) => ({
    keystone_decision: { verdict, shape, default_id: 8008, options },
});

const twoPages = (advantage: Raw | null = null) => [
    page("a", 8008, DEFAULT_EXTRA),
    page("b", 8437, { advantage }),
];

describe("older servers", () => {
    test("without the new keys the card has nothing to add", () => {
        const result = view(twoPages({ total: 0.02, level: 0.01, z: 3 }));
        expect(result.keystones).toBeUndefined();
        expect(result.pickShifts).toEqual([]);
        for (const shown of result.pages) {
            expect(shown.conclusion).toBeUndefined();
            expect(shown.basis).toBeUndefined();
            expect(shown.grid.secondary.share).toBeUndefined();
            expect(shown.tabNote).toBe(shown.tag);
            for (const row of [
                ...shown.grid.primary.rows,
                ...shown.grid.shards,
            ])
                for (const option of row.options) {
                    expect(option.rivalShare).toBeUndefined();
                    expect(option.stats).toBeUndefined();
                }
        }
        // The z rule still decides there.
        expect(result.pages[1]!.advantage?.significant).toBe(true);
    });

    test("unknown words read as absent", () => {
        const parsed = parseLolmixRuneRecommendation({
            version: 1,
            pages: [
                page("a", 8008, {
                    page_basis: "new_kind",
                    coverage: { low: "x" },
                    advantage: { total: 0.1, standing: "superb" },
                }),
            ],
            keystone_decision: {
                verdict: "maybe",
                shape: "round",
                options: [key(8008, 0.9, "odd", { tag: "x" }), { id: 1 }, 4],
            },
            pick_shifts: [{ enemy_slot: "lane" }, 3],
        })!;
        expect(parsed.pages[0]!.page_basis).toBeUndefined();
        expect(parsed.pages[0]!.coverage).toBeUndefined();
        expect(parsed.pages[0]!.advantage?.standing).toBeUndefined();
        expect(parsed.keystone_decision?.verdict).toBeUndefined();
        expect(parsed.keystone_decision?.shape).toBeUndefined();
        expect(parsed.keystone_decision?.options).toHaveLength(1);
        expect(parsed.keystone_decision?.options[0]!.tag).toBeUndefined();
        expect(parsed.pick_shifts).toEqual([]);
    });
});

describe("a page against the recommended one", () => {
    test("the standing decides, not z", () => {
        const [, stronger] = view(
            twoPages({
                total: 0.022,
                level: 0.04,
                draft: 0.002,
                z: 1.7,
                standing: "stronger",
            }),
        ).pages;
        expect(stronger!.advantage).toBeUndefined();
        expect(stronger!.tone).toBe("up");
        expect(stronger!.conclusion?.text).toBe(
            "Its players win more than Key 8008 players",
        );
        expect(stronger!.conclusion?.title).toContain("+4.0 points");
        expect(stronger!.conclusion?.title).toContain("half counts");

        // A large z does not make an even keystone look different.
        const [, even] = view(
            twoPages({ total: 0.03, z: 9, standing: "even" }),
        ).pages;
        expect(even!.tone).toBe("none");
        expect(even!.conclusion?.text).toBe(
            "Results do not separate it from Key 8008",
        );
    });

    test("another page of the same keystone is not compared with itself", () => {
        const [, other] = view([
            page("a", 8008, DEFAULT_EXTRA),
            page("b", 8008, {
                reason: "alt_secondary",
                advantage: { total: 0, standing: "even" },
            }),
        ]).pages;
        expect(other!.conclusion).toBeUndefined();
    });
});

describe("the keystone choice", () => {
    test("one common keystone is no choice", () => {
        const result = view(
            [page("a", 8008, DEFAULT_EXTRA)],
            decision("clear", "settled", [key(8008, 0.96, "default")]),
        );
        expect(result.keystones).toBeUndefined();
        expect(result.pages[0]!.conclusion).toBeUndefined();
    });

    test("a clear choice adds no sentence and no verdict word", () => {
        const { keystones, pages } = view(
            twoPages(),
            decision("clear", "settled", [
                key(8008, 0.94, "default"),
                key(8437, 0.04, "even", { page_id: "b" }),
            ]),
        );
        expect(keystones?.verdictLabel).toBeUndefined();
        expect(keystones?.headline).toBeUndefined();
        expect(pages[0]!.conclusion).toBeUndefined();
    });

    test("close results behind one popular keystone get a few quiet words", () => {
        const { keystones } = view(
            twoPages(),
            decision("close", "lean", [
                key(8008, 0.7, "default"),
                key(8437, 0.2, "even", { page_id: "b" }),
            ]),
        );
        expect(keystones?.headline).toBeUndefined();
        expect(keystones?.verdictLabel).toBe("no clear difference");
        expect(keystones?.verdictText).toContain("not the same as equal");
    });

    test("a contested choice names the keystone whose players win more", () => {
        const { keystones, pages } = view(
            twoPages({ total: 0.03, standing: "stronger" }),
            decision("contested", "lean", [
                key(8008, 0.56, "default", { wr: 0.488 }),
                key(8021, 0.23, "even"),
                key(8437, 0.18, "stronger", {
                    page_id: "b",
                    total: 0.03,
                    wr: 0.534,
                }),
            ]),
        );
        expect(pages[0]!.conclusion).toBe(keystones!.headline!);
        expect(keystones!.headline).toMatchObject({
            tone: "up",
            text: "Key 8437 is less common, but its players win more: 53.4% against 48.8%",
        });
        expect(keystones!.verdictLabel).toBeUndefined();
        expect(pages[1]!.tabNote).toBe("50% · players win more");
    });

    test("several keystones whose players win more each get their numbers", () => {
        const { keystones } = view(
            twoPages(),
            decision("contested", "lean", [
                key(8008, 0.6, "default"),
                key(8437, 0.15, "stronger", { level: 0.035, total: 0.019 }),
                key(8021, 0.12, "stronger", { level: 0.03, total: 0.017 }),
            ]),
        );
        const { text, title } = keystones!.headline!;
        expect(text).toBe(
            "Key 8437 and Key 8021 are less common, but their players win more",
        );
        expect(title).toContain(
            "Key 8437 compared with Key 8008: win-rate gap over all games +3.5 points",
        );
        expect(title).toContain(
            "Key 8021 compared with Key 8008: win-rate gap over all games +3.0 points",
        );
    });

    test("win rates that point the other way are not put behind it", () => {
        const { keystones } = view(
            twoPages(),
            decision("contested", "lean", [
                key(8008, 0.7, "default", { wr: 0.51 }),
                key(8437, 0.2, "stronger", { wr: 0.505, total: 0.02 }),
            ]),
        );
        expect(keystones!.headline?.text).toBe(
            "Key 8437 is less common, but its players win more",
        );
    });

    test("a keystone almost nobody takes does not make a headline", () => {
        const { keystones } = view(
            twoPages(),
            decision("clear", "settled", [
                key(8008, 0.95, "default"),
                key(8437, 0.03, "stronger", { page_id: "b" }),
            ]),
        );
        expect(keystones!.headline).toBeUndefined();
        expect(keystones!.rows[1]!.result).toBe("wins more");
    });

    test("nearly everyone on one keystone leaves the verdict to the list", () => {
        const { keystones } = view(
            twoPages(),
            decision("close", "settled", [
                key(8008, 0.87, "default"),
                key(8437, 0.12, "even", { page_id: "b" }),
            ]),
        );
        expect(keystones!.verdictLabel).toBeUndefined();
        expect(keystones!.verdictText).toContain("not the same as equal");
    });

    test("a divided choice names only the keystones it is between", () => {
        const { keystones } = view(
            twoPages(),
            decision("close", "split", [
                key(8008, 0.41, "default"),
                key(8437, 0.4, "even", { page_id: "b" }),
                key(8021, 0.1, "even"),
            ]),
        );
        expect(keystones!.headline).toMatchObject({
            tone: "none",
            shape: "split",
            text: "Results do not separate Key 8008 and Key 8437",
        });
    });

    test("a common keystone without a page stays visible", () => {
        const { keystones } = view(
            twoPages(),
            decision("close", "lean", [
                key(8008, 0.6, "default"),
                key(8437, 0.2, "even", { page_id: "b" }),
                key(8021, 0.16, "weaker", { tag: "popular_weaker" }),
                key(8010, 0.03, "weaker"),
            ]),
        );
        expect(keystones!.headline).toMatchObject({
            tone: "down",
            text: "16% of players take Key 8021, and they win less",
        });
        // Not "no clear difference" beside a sentence that names one.
        expect(keystones!.verdictLabel).toBeUndefined();
        // Both are in the list; only the common one is drawn beside the tabs.
        expect(keystones!.rows.map((row) => row.id)).toEqual([
            8008, 8437, 8021, 8010,
        ]);
        expect(keystones!.withoutPage.map((row) => row.id)).toEqual([8021]);
        expect(keystones!.rows[2]).toMatchObject({
            tone: "down",
            result: "wins less",
            pageId: undefined,
        });
        expect(keystones!.rows[1]!.pageId).toBe("b");
    });

    test("a page without its own standing takes it from the keystone list", () => {
        const { pages, keystones } = view(
            twoPages({ total: 0.01, z: 0.2 }),
            decision("close", "lean", [
                key(8008, 0.7, "default"),
                key(8437, 0.2, "weaker", { page_id: "b" }),
                key(8021, 0.1, "even", { page_id: "not-sent" }),
            ]),
        );
        expect(pages[1]!.tone).toBe("down");
        expect(pages[1]!.advantage).toBeUndefined();
        expect(pages[1]!.tabNote).toBe("50% · players win less");
        // A page that is not among the tabs cannot be opened from the list.
        expect(keystones!.rows[2]!.pageId).toBeUndefined();
    });

    test("p_better never reaches the parsed answer", () => {
        const parsed = parseLolmixRuneRecommendation({
            version: 1,
            pages: twoPages(),
            ...decision("close", "lean", [
                key(8008, 0.6, "default"),
                key(8437, 0.2, "even", { p_better: 0.61 }),
            ]),
        });
        expect(JSON.stringify(parsed)).not.toContain("p_better");
    });
});

describe("the numbers behind a comparison", () => {
    const title = (draft: number, total = 0.007) =>
        lolmixAdvantageTitle({ level: 0.014, draft, total }, "Conqueror");

    test("a shift that rounds to nothing is left out", () => {
        // Zero is what the server sends while no enemy is known.
        for (const draft of [0, -0.0004, 0.0004]) {
            expect(title(draft)).toBe(
                "Compared with Conqueror: win-rate gap over all games +1.4 points, of which half counts because part of it is who plays it; together +0.7 points.",
            );
        }
        expect(title(-0.0006)).toContain(
            "shift against these enemies -0.1 points",
        );
    });

    test("a gap that rounds to nothing has no sign", () => {
        expect(title(0.002, -0.0002)).toEndWith("together 0.0 points.");
    });
});

describe("what a page is", () => {
    test("each basis has its own sentence", () => {
        const uncommon = { top_option: false };
        const { pages } = view([
            page("a", 8008, {
                ...DEFAULT_EXTRA,
                page_basis: "most_picked_per_slot",
            }),
            page("b", 8437, { page_basis: "derived" }),
            page(
                "c",
                8008,
                {
                    reason: "lolalytics_highest_win",
                    page_basis: "lolalytics_highest_win",
                },
                { primary1: uncommon, shard_flex: uncommon },
            ),
        ]);
        expect(pages[0]!.basis).toStartWith("The most-picked rune of each row");
        expect(pages[1]!.basis).toStartWith("Put together for Key 8437");
        expect(pages[2]!.basis).toBe(
            "Lolalytics' highest-win page: 2 of its 8 smaller runes are not the usual pick of the row",
        );
    });

    test("the secondary tree's share is shown only when it is known well", () => {
        const coverage = (wide: boolean) => ({
            secondary_tree_share_est: 0.48,
            low: 0.44,
            high: 0.5,
            wide,
        });
        const other = (wide: boolean) =>
            view([
                page("a", 8008, DEFAULT_EXTRA),
                page("b", 8008, {
                    reason: "alt_secondary",
                    coverage: coverage(wide),
                }),
            ]).pages[1]!;
        expect(other(false).grid.secondary.share?.text).toBe("48%");
        expect(other(false).grid.secondary.share?.title).toContain(
            "between 44% and 50%",
        );
        expect(other(false).tabNote).toBe("Other second tree · 48%");
        expect(other(false).treeShare).toBeUndefined();
        expect(other(true).grid.secondary.share).toBeUndefined();
        expect(other(true).treeShare?.share).toBe(0.43);
    });
});

test("the highest-win version keeps the share only for the same second tree", () => {
    const variantShare = (tree: number, runes: number[]) => {
        const base = page("a", 8008, {
            ...DEFAULT_EXTRA,
            coverage: {
                secondary_tree_share_est: 0.48,
                low: 0.44,
                high: 0.5,
                wide: false,
            },
        });
        const second = (id: number) => ({ rune_id: id, tree_id: tree });
        const slots = page(
            "w",
            8008,
            {},
            {
                secondary1: second(runes[0]!),
                secondary2: second(runes[1]!),
            },
        ).slots;
        const variant = {
            id: "w",
            kind: "lolalytics_highest_win",
            differs_in: ["secondary1"],
            primary_tree_id: 8000,
            secondary_tree_id: tree,
            slots,
        };
        const [shown] = view([{ ...base, variants: [variant] }]).pages;
        return shown!.variant!.grid.secondary.share?.text;
    };
    expect(variantShare(8300, [8304, 8347])).toBe("48%");
    expect(variantShare(8400, [8473, 8451])).toBeUndefined();
});

describe("rows", () => {
    const row = (shape: string, shares: [number, number][], alternates = [0]) =>
        view([
            page("a", 8008, DEFAULT_EXTRA, {
                primary3: {
                    shape,
                    top_option: true,
                    alternates,
                    options: shares.map(([id, share]) => ({
                        rune_id: id,
                        share,
                        wr: 0.512,
                    })),
                },
            }),
        ]).pages[0]!.grid.primary.rows[3]!;
    const shares = (options: { id: number; rivalShare?: string }[]) =>
        Object.fromEntries(
            options.flatMap((o) =>
                o.rivalShare ? [[o.id, o.rivalShare]] : [],
            ),
        );

    test("a divided row shows the shares of its real options", () => {
        const split = row("split", [
            [8014, 0.53],
            [8017, 0.37],
            [8299, 0.1],
        ]);
        expect(shares(split.options)).toEqual({ 8014: "53%", 8017: "37%" });
        expect(split.label).toBe(
            "Row 3. Players are mainly divided between the most common options.",
        );
        // The rare one keeps its number in the tooltip.
        expect(split.options.find((o) => o.id === 8299)?.stats).toBe(
            "10% of this tree's players · 51.2% win rate with any keystone",
        );
    });

    // The server's `split` says nothing about a third option.
    test("a divided row with three rivals does not speak of two", () => {
        const split = row("split", [
            [8014, 0.39],
            [8017, 0.32],
            [8299, 0.29],
        ]);
        expect(Object.keys(shares(split.options))).toHaveLength(3);
        expect(split.label).not.toContain("two");
    });

    test("an open row without a rival shows no lone number", () => {
        const open = row("open", [
            [8014, 0.16],
            [8017, 0.07],
        ]);
        expect(shares(open.options)).toEqual({});
        expect(open.label).toBe("Row 3");
    });

    test("the pick keeps its share when it is not one of the rivals", () => {
        const split = row("split", [
            [8017, 0.48],
            [8299, 0.38],
            [8014, 0.14],
        ]);
        expect(shares(split.options)).toEqual({
            8014: "14%",
            8017: "48%",
            8299: "38%",
        });
    });

    test("a settled or lean row shows nothing on the board", () => {
        for (const shape of ["settled", "lean"]) {
            const calm = row(
                shape,
                [
                    [8014, 0.7],
                    [8017, 0.3],
                ],
                [8017],
            );
            expect(shares(calm.options)).toEqual({});
            // The share says how common the other rune is, so the older
            // "also common" marker is not needed.
            expect(calm.options.every((o) => !o.marker)).toBe(true);
            expect(calm.label).toBe("Row 3");
        }
    });
});

describe("pick shifts", () => {
    const shift = (extra: Raw = {}) => ({
        enemy_slot: "lane",
        section: "secondary",
        row: 2,
        rune_id: 8473,
        name: "Bone Plating",
        share: 0.06,
        matchup_share: 0.11,
        n: 1500,
        text: "Players facing this enemy take Bone Plating in 11% of games",
        ...extra,
    });

    test("names the enemy and says what players do", () => {
        const { pickShifts } = view(twoPages(), { pick_shifts: [shift()] });
        expect(pickShifts).toHaveLength(1);
        expect(pickShifts![0]).toMatchObject({
            enemy: "Zed",
            name: "Bone Plating",
            place: "secondary",
            from: "6%",
            to: "11%",
        });
        expect(pickShifts![0]!.title).toBe(
            "Against Zed, 11% of players take Bone Plating in their secondary tree; in the champion's other games 6% do. This is what players do, not a sign that it wins more.",
        );
    });

    // The server counts the two trees apart, so neither share is the share of
    // all players who take the rune.
    test("a primary rune says so, and a keystone needs no place", () => {
        const { pickShifts } = view(twoPages(), {
            pick_shifts: [
                shift({ section: "primary" }),
                shift({ section: "keystone", rune_id: 8437, name: "Grasp" }),
            ],
        });
        expect(pickShifts!.map((entry) => entry.place)).toEqual([
            "primary",
            undefined,
        ]);
        expect(pickShifts![0]!.title).toContain(
            "take Bone Plating in their primary tree;",
        );
        expect(pickShifts![1]!.title).toContain("take Grasp;");
    });

    test("a shard says which row it is in", () => {
        const { pickShifts } = view(twoPages(), {
            pick_shifts: [shift({ section: "shard_defense", rune_id: 5001 })],
        });
        expect(pickShifts![0]!.place).toBe("defense shard");
        expect(pickShifts![0]!.title).toContain(" as their defense shard;");
    });

    test("a note about an enemy that is not in the answer is left out", () => {
        const { pickShifts } = view(twoPages(), {
            pick_shifts: [shift({ enemy_slot: "top" })],
        });
        expect(pickShifts).toEqual([]);
    });
});

test("no sentence uses the words the numbers cannot carry", () => {
    const result = view(
        [
            page("a", 8008, {
                ...DEFAULT_EXTRA,
                page_basis: "most_picked_per_slot",
            }),
            page("b", 8437, {
                page_basis: "derived",
                advantage: { total: 0.03, level: 0.05, standing: "stronger" },
            }),
        ],
        decision("contested", "split", [
            key(8008, 0.45, "default"),
            key(8437, 0.4, "stronger", { page_id: "b", total: 0.03 }),
            key(8021, 0.12, "weaker", { tag: "popular_weaker" }),
        ]),
    );
    // Rune names are data, not our words.
    const pages = result.pages.map((shown) => ({ ...shown, grid: undefined }));
    expect(JSON.stringify([result.keystones, pages])).not.toMatch(
        /\b(better|best|optimal|should|trap|sleeper)\b/i,
    );
});

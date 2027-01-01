/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinPath,
    LolmixWinRow,
    LolmixWinStep,
    LolmixWinTable,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import type { LolmixWinContext } from "./lolmix-win";
import { lolmixWinItems } from "./lolmix-win-items";
import {
    lolmixWinBuildNow,
    lolmixWinChooserTable,
    lolmixWinPathEntries,
    lolmixWinPathWayBack,
    lolmixWinPending,
} from "./lolmix-win-path";
import { lolmixWinSteps, lolmixWinTableOfStep } from "./lolmix-win-steps";

// Hand-made inputs without a dataset: names fall back to "Item 1".

const CTX: LolmixWinContext = {
    dataset: undefined,
    enemies: [],
    championName: "Shaco",
    floor: 2000,
    minShare: 0.01,
};

const row = (
    key: string,
    diff: number,
    extra: Partial<LolmixWinRow> = {},
): LolmixWinRow => ({
    key,
    ids: /^\d/.test(key) ? key.split("_").map(Number) : [],
    n: 9000,
    wr: 0.5 + diff,
    diff,
    share: 0.1,
    margin: 0.003,
    low_sample: false,
    low_share: false,
    marks: [],
    ...extra,
});

const table = (
    decision: LolmixWinDecision,
    rows: LolmixWinRow[],
): LolmixWinTable => ({
    decision,
    baseline: "slot",
    rows: rows.map((r) => ({ ...r, vs: [] })),
    rows_cut: 0,
    top: rows[0].key,
    pick: rows[0].key,
    pick_reason: "wins_most",
    close: [],
    pick_ties: [],
});

const step = (
    decision: LolmixWinDecision,
    view: string,
    pick: LolmixWinRow,
    extra: Partial<LolmixWinStep> = {},
): LolmixWinStep => ({
    decision,
    view,
    pick,
    close: [],
    pick_reason: "wins_most",
    ...extra,
});

const KEYSTONE = "keystone:8229";
const AFTER = "first_item:1";

// What the server sends without an item of the player's own.
const BUILD: LolmixWinBuild = {
    keystone_id: 8229,
    view: KEYSTONE,
    low_sample: false,
    low_share: false,
    steps: [
        step("summoners", KEYSTONE, row("4_14", 0.01)),
        step("starter", KEYSTONE, row("1055", 0.01)),
        step("item_1", KEYSTONE, row("1", 0.03), {
            most_picked: row("2", 0.01),
        }),
        step("boots", KEYSTONE, row("3020", 0.02)),
        step("item_2", AFTER, row("3", 0.03), { unavailable: ["1"] }),
        step("item_3", AFTER, row("4", 0.02), { unavailable: ["1", "3"] }),
    ],
};

const block = (
    builds: LolmixWinBuild[],
    path: LolmixWinPath = {},
): LolmixWinTables => ({
    version: 1,
    low_sample_games: 2000,
    item_path: path,
    views: [
        {
            key: "all",
            kind: "all",
            tables: [table("item_3", [row("4", 0.02), row("8", -0.01)])],
        },
        {
            key: KEYSTONE,
            kind: "keystone",
            keystone_id: 8229,
            tables: [
                table("item_1", [
                    row("1", 0.03),
                    row("2", 0.01),
                    row("5", -0.02, { n: 900, low_sample: true }),
                    row("6", -0.03, { marks: ["snowball"] }),
                    row("3865", -0.04, { marks: ["support_quest"] }),
                ]),
                table("boots", [
                    row("3020", 0.02),
                    row("3111", 0.01),
                    row("9999", -0.02, { marks: ["pseudo"] }),
                ]),
            ],
        },
        {
            key: AFTER,
            kind: "first_item",
            item_id: 1,
            tables: [
                table("item_2", [row("3", 0.03), row("4", 0.02), row("1", 0)]),
                table("item_3", [row("4", 0.02), row("7", 0.01), row("3", 0)]),
            ],
        },
    ],
    builds,
    pages: {
        keystones_wanted: [],
        keystones_loaded: [],
        first_items_wanted: [1],
        first_items_loaded: [1],
        failed: [],
    },
    notes: [],
});

const chooser = (path: LolmixWinPath, updating = false) => ({
    path,
    updating,
    choose: () => {},
    clear: () => {},
});

const shown = (value: LolmixWinTables, path: LolmixWinPath, updating = false) =>
    Object.fromEntries(
        lolmixWinSteps(value, value.builds[0], CTX, {
            chooser: chooser(path, updating),
        }).map((s) => [s.decision, s]),
    );

describe("a step with the player's own item", () => {
    const chosen: LolmixWinBuild = {
        ...BUILD,
        steps: BUILD.steps.map((s) =>
            s.decision === "item_3"
                ? step("item_3", AFTER, row("7", 0.01), {
                      pick_reason: "chosen",
                      chosen: true,
                      instead_of: row("4", 0.02),
                      unavailable: ["1", "3"],
                  })
                : s,
        ),
    };
    const value = block([chosen], { item_3: 7 });

    test("says so and offers what the build would take", () => {
        const { item_3: third, item_2: second } = shown(value, { item_3: 7 });
        expect(third.chosen).toBe(true);
        expect(third.reason.text).toContain("your pick");
        expect(third.others).toMatchObject([
            { key: "4", insteadOf: true, choice: 4 },
        ]);
        expect(third.others[0].title).toContain("Click to take it again");
        expect(second.chosen).toBe(false);
        expect(third.pending).toBeUndefined();
        // No page has the games with a third item, and the step says so.
        expect(third.reason.title).toContain("does not split its games");
    });

    test("names the games of the build's own item when they are others", () => {
        const first = (instead_of_view: string) => {
            const build = {
                ...BUILD,
                steps: [
                    step("item_3", "all", row("8", -0.01), {
                        pick_reason: "chosen",
                        chosen: true,
                        instead_of: row("7", 0.01),
                        instead_of_view,
                    }),
                ],
            };
            const value = block([build], { item_3: 8 });
            return shown(value, { item_3: 8 }).item_3.others[0].title;
        };
        expect(first(AFTER)).toContain(
            "what the build would take (after Item 1, all keystones)",
        );
        expect(first("all")).not.toContain("what the build would take (");
    });

    test("its table marks that row and the build's own", () => {
        const model = lolmixWinTableOfStep(
            value,
            AFTER,
            "item_3",
            chosen,
            CTX,
        )!;
        const tags = Object.fromEntries(
            model.rows.map((r) => [r.key, r.tags.map((tag) => tag.label)]),
        );
        expect(tags["7"]).toContain("your pick");
        expect(tags["4"][0]).toBe("the build's own");
        expect(model.rows.find((r) => r.picked)?.key).toBe("7");
        expect(model.note).toBeUndefined();
    });

    test("under the cutoff it is quiet, and still the pick", () => {
        const low = row("5", -0.02, { n: 900, low_sample: true });
        const build = {
            ...BUILD,
            steps: [
                step("item_1", KEYSTONE, low, {
                    pick_reason: "chosen",
                    chosen: true,
                }),
            ],
        };
        const { item_1: first } = shown(block([build], { item_1: 5 }), {
            item_1: 5,
        });
        expect([first.chosen, first.thin]).toEqual([true, true]);
    });
});

describe("rows an item kept for later", () => {
    test("leave the strip of an earlier step and say why", () => {
        const second = step("item_2", AFTER, row("4", 0.02), {
            unavailable: ["1"],
            reserved: ["3"],
            skipped: { key: "3", reason: "reserved", by: [] },
        });
        const build = { ...BUILD, steps: [second] };
        const value = block([build], { item_3: 3 });
        expect(shown(value, { item_3: 3 }).item_2.strip).toBeUndefined();
        const model = lolmixWinTableOfStep(value, AFTER, "item_2", build, CTX)!;
        expect(model.note).toContain("you chose it for later");
        expect(model.rows[0].tags[0].label).toBe("kept for later");
    });
});

describe("what can be chosen", () => {
    test("items of the item steps and boots, and nothing without a chooser", () => {
        const steps = shown(block([BUILD]), {});
        expect(steps.item_1.others[0].choice).toBe(2);
        expect(steps.summoners.pick.choice).toBeUndefined();
        expect(steps.starter.pick.choice).toBeUndefined();
        const plain = lolmixWinSteps(block([BUILD]), BUILD, CTX);
        expect(plain.every((s) => s.pick.choice === undefined)).toBe(true);
        expect(plain.every((s) => s.others.every((o) => !o.choice))).toBe(true);
    });

    test("nothing without a build, which could not follow", () => {
        const steps = lolmixWinSteps(block([]), undefined, CTX, {
            chooser: chooser({}),
        });
        expect(steps.length).toBeGreaterThan(0);
        expect(steps.every((s) => s.pick.choice === undefined)).toBe(true);
    });

    const select = (
        decision: LolmixWinDecision,
        view: string,
        build: LolmixWinBuild = BUILD,
    ) => {
        const model = lolmixWinTableOfStep(
            block([build]),
            view,
            decision,
            build,
            CTX,
        )!;
        return Object.fromEntries(
            lolmixWinChooserTable(model, build).rows.map((r) => [
                r.key,
                r.select!,
            ]),
        );
    };

    test("every row of the step's table that is an item", () => {
        const first = select("item_1", KEYSTONE);
        expect(first["2"]).toEqual({
            available: true,
            title: "Take Item 2 as first item.",
        });
        expect(first["5"].available).toBe(true);
        expect(first["6"].available).toBe(true);
        expect(first["3865"].available).toBe(false);
        expect(select("boots", KEYSTONE)["9999"].available).toBe(false);
    });

    test("not an item of an earlier step", () => {
        const third = select("item_3", AFTER);
        expect(third["3"]).toEqual({
            available: false,
            title: "Already in the build as second item.",
        });
        expect(third["7"].available).toBe(true);
        // In another view of the same decision as well.
        expect(select("item_3", "all")["8"].available).toBe(true);
    });

    test("the build's own item again, also when an earlier step has it now", () => {
        // Item 3 chosen second: the build starts with item 4, which would be
        // second without that choice.
        const build: LolmixWinBuild = {
            ...BUILD,
            steps: [
                step("item_1", KEYSTONE, row("4", 0.02)),
                step("item_2", AFTER, row("3", 0.03), {
                    chosen: true,
                    pick_reason: "chosen",
                    instead_of: row("4", 0.02),
                    unavailable: ["4"],
                }),
            ],
        };
        expect(select("item_2", AFTER, build)["4"]).toEqual({
            available: true,
            title: "Take the build's own second item again.",
        });
    });

    test("not one the game does not allow, and one kept for later moves", () => {
        const build: LolmixWinBuild = {
            ...BUILD,
            steps: [
                step("item_2", AFTER, row("3", 0.03), { unavailable: ["1"] }),
                step("item_3", AFTER, row("4", 0.02), {
                    chosen: true,
                    pick_reason: "chosen",
                }),
            ],
        };
        const second = select("item_2", AFTER, build);
        expect(second["1"].available).toBe(false);
        expect(second["1"].title).toContain("does not allow");
        expect(second["4"]).toEqual({
            available: true,
            title: "Take Item 4 as second item instead of third item.",
        });
    });
});

describe("while the build for a new item is on its way", () => {
    test("another first item shows at once and every step it moves is stale", () => {
        const steps = shown(block([BUILD]), { item_1: 2 }, true);
        expect(steps.item_1.pick.key).toBe("2");
        expect(steps.item_1.chosen).toBe(true);
        expect(steps.item_1.pending).toBe("changed");
        expect(steps.item_1.others.map((o) => [o.key, o.insteadOf])).toEqual([
            ["1", true],
        ]);
        expect(steps.summoners.pending).toBeUndefined();
        for (const name of ["starter", "boots", "item_2", "item_3"]) {
            expect(steps[name].pending).toBe("stale");
        }
    });

    test("a changed step does not say what most take", () => {
        // Taken back: the build's own item has fewer games than the most
        // picked one, which the step does not show until the answer is here.
        const own = row("1", 0.03, { n: 2500 });
        const build: LolmixWinBuild = {
            ...BUILD,
            steps: [
                step("item_1", KEYSTONE, row("5", -0.02), {
                    pick_reason: "chosen",
                    chosen: true,
                    instead_of: own,
                    most_picked: row("2", 0.01, { n: 60_000 }),
                }),
            ],
        };
        const value = block([build], { item_1: 5, item_3: 7 });
        const taken = shown(value, { item_3: 7 }, true).item_1;
        expect(taken.pick.key).toBe("1");
        expect(taken.reason.text).not.toContain("most picked");
        expect(taken.pick.title).not.toContain("most picked");
        const chosen = shown(block([BUILD]), { item_1: 2 }, true).item_1;
        expect(chosen.pick.title).not.toContain("most picked");
    });

    test("a choice the build would make too is its own once taken back", () => {
        const build: LolmixWinBuild = {
            ...BUILD,
            steps: [
                step("item_3", AFTER, row("7", 0.01), {
                    pick_reason: "chosen",
                    chosen: true,
                    most_picked: row("4", 0.02, { n: 60_000 }),
                }),
            ],
        };
        const { item_3: third } = shown(
            block([build], { item_3: 7 }),
            {},
            true,
        );
        expect(third.pick.key).toBe("7");
        expect(third.chosen).toBe(false);
        expect(third.others).toEqual([]);
    });

    test("what is open belongs to the step, also when its page changes", () => {
        const moved: LolmixWinBuild = {
            ...BUILD,
            steps: [step("item_3", KEYSTONE, row("4", 0.02))],
        };
        expect(shown(block([moved]), {}).item_3.tableId).toBe(
            shown(block([BUILD]), {}).item_3.tableId,
        );
    });

    test("another later item leaves the steps alone that it cannot move", () => {
        const steps = shown(block([BUILD]), { item_3: 7 }, true);
        expect(steps.item_3.pending).toBe("changed");
        expect(steps.item_2.pending).toBe("stale");
        expect(steps.starter.pending).toBeUndefined();
    });

    test("an item taken back shows the build's own again", () => {
        const build: LolmixWinBuild = {
            ...BUILD,
            steps: [
                step("item_1", KEYSTONE, row("2", 0.01), {
                    chosen: true,
                    pick_reason: "chosen",
                    instead_of: row("1", 0.03),
                }),
            ],
        };
        const { item_1: first } = shown(
            block([build], { item_1: 2 }),
            {},
            true,
        );
        expect(first.pick.key).toBe("1");
        expect(first.chosen).toBe(false);
        expect(first.others).toEqual([]);
    });

    test("several items taken back at once wait for the answer", () => {
        // Each would be item 1 without that one choice, which both cannot be.
        const own = { chosen: true, instead_of: row("1", 0.03) } as const;
        const build: LolmixWinBuild = {
            ...BUILD,
            steps: [
                step("item_1", KEYSTONE, row("2", 0.01), own),
                step("item_2", AFTER, row("4", 0.02), own),
            ],
        };
        const value = block([build], { item_1: 2, item_2: 4 });
        const steps = shown(value, {}, true);
        expect([steps.item_1.pick.key, steps.item_2.pick.key]).toEqual([
            "2",
            "4",
        ]);
        expect([steps.item_1.pending, steps.item_2.pending]).toEqual([
            "stale",
            "stale",
        ]);
        // One at a time is what the server answered.
        expect(shown(value, { item_1: 2 }, true).item_2.pick.key).toBe("1");
        // An item taken back beside a new one waits, the new one shows.
        const mixed = shown(value, { item_1: 5 }, true);
        expect([mixed.item_1.pick.key, mixed.item_2.pending]).toEqual([
            "5",
            "stale",
        ]);
    });

    test("an item from another table has that table's numbers", () => {
        // Nobody had item 8 third after item 1.
        const steps = shown(block([BUILD]), { item_3: 8 }, true);
        expect([steps.item_3.pick.key, steps.item_3.viewKey]).toEqual([
            "8",
            "all",
        ]);
        expect(steps.item_3.mixedText).toContain("keystones mixed");
        expect(steps.item_3.others[0].title).toContain("(after Item 1");
    });

    test("the tables and All items follow the same build as the steps", () => {
        // Item 2 first, and the second slot had item 2 to offer as well.
        const value = block([BUILD]);
        value.views[2].tables[0].rows.push({ ...row("2", 0.01), vs: [] });
        value.items = {
            enemies: 0,
            rows: ["1", "2"].map((key) => ({ ...row(key, 0.01), vs: [] })),
            rows_cut: 0,
        };
        const now = lolmixWinBuildNow(
            value,
            BUILD,
            chooser({ item_1: 2 }, true),
        )!;
        const selects = (decision: LolmixWinDecision, view: string) => {
            const model = lolmixWinTableOfStep(value, view, decision, now, CTX);
            return Object.fromEntries(
                lolmixWinChooserTable(model!, now).rows.map((r) => [
                    r.key,
                    r.select,
                ]),
            );
        };
        expect(selects("item_1", KEYSTONE)["2"]?.title).toBe("Your pick.");
        expect(selects("item_1", KEYSTONE)["1"]?.title).toBe(
            "Take the build's own first item again.",
        );
        expect(selects("item_2", AFTER)["2"]).toEqual({
            available: false,
            title: "Already in the build as first item.",
        });
        expect(
            lolmixWinItems(value, now, CTX)?.rows.map((r) => [
                r.key,
                r.inBuild,
            ]),
        ).toEqual([
            ["1", false],
            ["2", true],
        ]);
        // The second item chosen first is in both steps until the answer.
        const moved = lolmixWinBuildNow(
            value,
            { ...BUILD, steps: [BUILD.steps[2], { ...BUILD.steps[4] }] },
            chooser({ item_1: 2 }, true),
        )!;
        moved.steps[1].pick = row("2", 0.02);
        expect(
            lolmixWinItems(value, moved, CTX)?.rows[1].tags.map((t) => t.label),
        ).toEqual(["First item"]);
        // Item 1 is out of the build, so nothing says that it is in it, or
        // that the game keeps it out.
        expect(selects("item_2", AFTER)["1"]).toEqual({
            available: true,
            title: "Take Item 1 as second item.",
        });
        const second = {
            ...BUILD.steps[4],
            skipped: { key: "1", reason: "held" as const, by: [] },
        };
        const held = {
            ...BUILD,
            steps: [BUILD.steps[2], second, BUILD.steps[5]],
        };
        const after = (path: LolmixWinPath) =>
            lolmixWinBuildNow(value, held, chooser(path, true))!.steps.map(
                (s) => [s.skipped?.key, s.unavailable],
            );
        expect(after({ item_1: 2 })).toEqual([
            [undefined, undefined],
            [undefined, []],
            [undefined, ["3"]],
        ]);
        // A change further on leaves what comes before it alone.
        expect(after({ item_3: 7 })[1]).toEqual(["1", ["1"]]);
        // With the answer here it is the build itself.
        expect(lolmixWinBuildNow(value, BUILD, chooser({}))).toBe(BUILD);
    });

    test("nothing is pending when the response follows the items, or none is coming", () => {
        expect(
            lolmixWinPending(
                block([BUILD], { item_1: 1 }),
                BUILD,
                chooser({ item_1: 1 }, true),
            ).changed.size,
        ).toBe(0);
        expect(
            lolmixWinPending(block([BUILD]), BUILD, chooser({ item_1: 1 }))
                .changed.size,
        ).toBe(0);
    });
});

describe("the line of the player's items", () => {
    const entries = (
        build: LolmixWinBuild,
        path: LolmixWinPath,
        loaded = [1],
        notes: string[] = [],
    ) => {
        const value = { ...block([build], path), notes };
        value.pages.first_items_loaded = loaded;
        return lolmixWinPathEntries(
            value,
            build,
            path,
            lolmixWinPending(value, build, chooser(path)),
            CTX,
        );
    };

    test("is in play order, and empty without one", () => {
        expect(entries(BUILD, {})).toEqual([]);
        expect(
            entries(BUILD, { boots: 3111, item_1: 1, item_3: 7 }).map(
                (entry) => entry.label,
            ),
        ).toEqual(["First item", "Boots", "Third item"]);
    });

    test("says why the build does not follow an item", () => {
        const build: LolmixWinBuild = {
            ...BUILD,
            dropped_choices: [
                { decision: "item_2", id: 1, reason: "held", by: [] },
                { decision: "item_3", id: 8, reason: "excluded", by: [3] },
                { decision: "boots", id: 9, reason: "no_row", by: [] },
                { decision: "item_4", id: 3020, reason: "marked", by: [] },
            ],
        };
        const problems = Object.fromEntries(
            entries(build, {
                item_1: 1,
                item_2: 1,
                item_3: 8,
                item_4: 3020,
                boots: 9,
            }).map((entry) => [entry.decision, entry.problem]),
        );
        expect(problems.item_1).toBeUndefined();
        expect(problems.item_2).toBe("Item 1 is in the build before that.");
        expect(problems.item_3).toBe(
            "The game does not allow Item 8 beside Item 3.",
        );
        expect(problems.boots).toBe("No game here has Item 9 as boots.");
        expect(problems.item_4).toBe(
            "Item 3020 is not an item to take as fourth item.",
        );
    });

    test("says when the page of a first item did not load", () => {
        const [first] = entries(BUILD, { item_1: 2 }, []);
        expect(first.problem).toContain("did not load");
        // Only a first item has a page of its own.
        const [third] = entries(BUILD, { item_3: 7 }, []);
        expect(third.problem).toBeUndefined();
        // A support's pages are those of its quest item.
        const support = {
            ...BUILD,
            steps: [
                step("support_item", KEYSTONE, row("3876", 0.01)),
                step("item_1", "first_item:3876", row("2", 0.01)),
            ],
        };
        const notes = ["support_first_slot_is_quest_item"];
        const problem = (build: LolmixWinBuild) =>
            entries(build, { item_1: 2 }, [3876], notes)[0].problem;
        expect(problem(support)).toBeUndefined();
        // Also when the build has no step for it.
        expect(
            problem({ ...support, steps: support.steps.slice(1) }),
        ).toBeUndefined();
    });
});

describe("the way back without the line of the player's items", () => {
    test("is there after a failure and without a build, and only then", () => {
        const wayBack = (failed: boolean, builds: number | undefined) =>
            lolmixWinPathWayBack({ failed, builds })?.action;
        expect(wayBack(true, undefined)).toBe("Show the build without them");
        expect(wayBack(false, 0)).toBe("Take them back");
        expect(wayBack(false, 2)).toBeUndefined();
        // Still waiting for the first answer.
        expect(wayBack(false, undefined)).toBeUndefined();
    });
});

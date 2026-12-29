/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinRow,
    LolmixWinStep,
    LolmixWinTable,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import { LOLMIX_PREGAME_STEPS } from "./lolmix-layout";
import type { LolmixWinContext } from "./lolmix-win";
import {
    lolmixWinStepList,
    lolmixWinSteps,
    lolmixWinStepsSource,
    lolmixWinTableOfStep,
} from "./lolmix-win-steps";

// Small hand-made inputs without a dataset: names fall back to "Item 1".

const CTX: LolmixWinContext = {
    dataset: undefined,
    enemies: [],
    championName: "Shaco",
    floor: 2000,
    minShare: 0.01,
};

function row(
    key: string,
    n: number,
    diff: number,
    extra: Partial<LolmixWinRow> = {},
): LolmixWinRow {
    return {
        key,
        ids: /^\d/.test(key) ? key.split("_").map(Number) : [],
        n,
        wr: 0.5 + diff,
        diff,
        share: 0.1,
        margin: 0.003,
        low_sample: n < 2000,
        low_share: false,
        marks: [],
        ...extra,
    };
}

function table(
    decision: LolmixWinDecision,
    rows: LolmixWinRow[],
    extra: Partial<LolmixWinTable> = {},
): LolmixWinTable {
    return {
        decision,
        baseline: "slot",
        baseline_wr: 0.5,
        rows: rows.map((r) => ({ ...r, vs: [] })),
        rows_cut: 0,
        close: [],
        pick_ties: [],
        ...extra,
    };
}

const BUILD: LolmixWinBuild = {
    keystone_id: 8229,
    view: "keystone:8229",
    low_sample: false,
    low_share: false,
    steps: [
        {
            decision: "boots",
            view: "keystone:8229",
            pick: row("3158", 40000, 0.005),
            close: [row("3020", 90000, 0.003)],
            pick_reason: "tied_most_games",
        },
        {
            decision: "item_1",
            view: "keystone:8229",
            pick: row("1", 900, 0.02),
            close: [],
            pick_reason: "no_row_above_floor",
        },
        {
            decision: "item_2",
            view: "first_item:1",
            pick: row("2", 6800, 0.08, { share: 0.01 }),
            close: [],
            most_picked: row("3", 90000, -0.01, { share: 0.6 }),
            pick_reason: "wins_most",
        },
        {
            decision: "item_3",
            view: "first_item:1",
            pick: row("3", 9000, 0.01),
            close: [],
            pick_reason: "wins_most",
            skipped: { key: "2", reason: "held", by: [] },
            unavailable: ["2"],
        },
        {
            decision: "skill_order",
            view: "keystone:8229",
            pick: row("QEW", 50000, 0.01),
            close: [],
            pick_reason: "only_option",
        },
        {
            decision: "skill_start",
            view: "keystone:8229",
            pick: row("WQWEWR", 5000, 0.02),
            close: [],
            pick_reason: "wins_most",
        },
    ],
};

const BLOCK: LolmixWinTables = {
    version: 1,
    low_sample_games: 2000,
    views: [
        {
            key: "all",
            kind: "all",
            tables: [
                table("keystone", [row("8229", 9000, 0.04)], { pick: "8229" }),
                table(
                    "item_2",
                    [
                        row("2", 3000, 0.09),
                        row("4", 8000, 0.08),
                        row("3", 90000, -0.01),
                    ],
                    {
                        top: "2",
                        close: ["4"],
                        pick: "4",
                        pick_ties: ["2"],
                        pick_reason: "tied_most_games",
                        most_picked: "3",
                    },
                ),
                table("starter", [row("5", 90, 0)], {}),
                table("summoners", [row("4_14", 9000, 0.01)], {
                    pick: "4_14",
                }),
            ],
        },
        {
            key: "keystone:8229",
            kind: "keystone",
            keystone_id: 8229,
            games: 198000,
            tables: [
                table(
                    "boots",
                    [row("3158", 40000, 0.005), row("3020", 90000, 0.003)],
                    { baseline: "champion", pick: "3158" },
                ),
                table("item_2", [row("2", 4000, 0.07)], { pick: "2" }),
            ],
        },
        {
            key: "first_item:1",
            kind: "first_item",
            item_id: 1,
            tables: [
                table("item_2", [row("2", 6800, 0.08)], {
                    pick: "2",
                    pick_reason: "wins_most",
                }),
                table(
                    "item_3",
                    [
                        row("2", 9000, 0.05),
                        row("3", 9000, 0.01),
                        row("7", 90000, -0.01),
                    ],
                    { top: "2", pick: "2", pick_reason: "wins_most" },
                ),
            ],
        },
    ],
    builds: [BUILD],
    pages: {
        keystones_wanted: [],
        keystones_loaded: [],
        first_items_wanted: [],
        first_items_loaded: [],
        failed: [],
    },
    notes: [],
};

const steps = lolmixWinSteps(BLOCK, BUILD, CTX);
const step = (decision: LolmixWinDecision) =>
    steps.find((s) => s.decision === decision)!;

describe("build steps", () => {
    test("the pick has its difference, games and share", () => {
        const pick = step("item_2").pick;
        expect([pick.diff.text, pick.diff.marginText]).toEqual([
            "+8.0",
            "±0.3",
        ]);
        expect([pick.gamesText, pick.shareText]).toEqual(["6.8k", "1.0%"]);
    });

    test("the reason names a tie, and the most picked row of the table", () => {
        expect(step("item_2").reason.text).toBe("wins most");
        expect(step("item_3").reason.text).toBe("wins most · most picked");
        // The tied row has more games than the pick, and a lower difference.
        expect(step("boots").reason.text).toBe("wins most · tied");
        expect(step("boots").others).toMatchObject([
            { key: "3020", tied: true, mostPicked: true },
        ]);
    });

    test("a pick below a row the build holds says that it does not count", () => {
        expect(step("item_3").reason.title).toContain("do not count");
        expect(step("item_2").reason.title).not.toContain("do not count");
    });

    test("a step has the options of its table as a strip when there is more than one row", () => {
        // Item 2 is in the build already and no option here.
        expect(step("item_3").strip?.ticks.map((t) => t.key)).toEqual([
            "3",
            "7",
        ]);
        expect(step("item_2").strip).toBeUndefined();
    });

    test("the strip leaves out items of earlier steps, also below the top row", () => {
        const views = BLOCK.views.map((view) =>
            view.key === "first_item:1"
                ? {
                      ...view,
                      tables: [
                          table(
                              "item_3",
                              [
                                  row("3", 9000, 0.05),
                                  row("2", 9000, 0.02),
                                  row("7", 90000, -0.01),
                              ],
                              { top: "3", pick: "3" },
                          ),
                      ],
                  }
                : view,
        );
        const ticks = lolmixWinSteps({ ...BLOCK, views }, BUILD, CTX)
            .find((s) => s.decision === "item_3")!
            .strip!.ticks.map((tick) => tick.key);
        expect(ticks).toEqual(["3", "7"]);
    });

    test("the most picked row stands last when it is neither pick nor tied", () => {
        expect(step("item_2").others).toMatchObject([
            { key: "3", tied: false, mostPicked: true },
        ]);
    });

    test("the strip leaves out rows the server says are no option here", () => {
        // 8 and 9 are not allowed beside an item of the build, on either side
        // of the cutoff.
        const pick = row("3", 4000, 0.01, { share: 0.04, low_share: true });
        const rows = [
            row("8", 89000, 0.05),
            row("9", 4000, 0.04, { share: 0.04, low_share: true }),
            row("7", 3000, 0.02, { share: 0.03, low_share: true }),
            pick,
        ];
        const ticks = (unavailable: string[]) => {
            const last: LolmixWinStep = {
                ...BUILD.steps[3]!,
                pick,
                pick_reason: "no_row_above_floor",
                unavailable,
            };
            const build = {
                ...BUILD,
                steps: [...BUILD.steps.slice(0, 3), last],
            };
            const views = BLOCK.views.map((view) =>
                view.key === "first_item:1"
                    ? {
                          ...view,
                          tables: [table("item_3", rows, { top: "8" })],
                      }
                    : view,
            );
            return lolmixWinSteps({ ...BLOCK, views }, build, CTX)
                .at(-1)!
                .strip?.ticks.map((tick) => tick.key);
        };
        expect(ticks(["8", "9"])).toEqual(["7", "3"]);
        // Nothing left to compare the pick with.
        expect(ticks(["8", "9", "7"])).toBeUndefined();
    });

    test("no row above the floor is a thin pick, not a finding", () => {
        expect(step("item_1")).toMatchObject({
            thin: true,
            reason: { text: "under the cutoff · most picked" },
        });
        expect(step("item_2").thin).toBe(false);
    });

    test("steps from a first-item page say so, once per run", () => {
        expect(step("item_2").mixedText).toBe("after Item 1, all keystones");
        expect(steps.map((s) => s.mixedStart)).toEqual([
            false,
            false,
            true,
            false,
            false,
            false,
        ]);
        expect(step("boots").mixedText).toBeUndefined();
        expect(step("item_3").title).toContain("after Item 1, all keystones");
    });

    test("first levels are said to be counted apart from the skill order", () => {
        expect(step("skill_start").note).toContain("Counted apart");
        expect(step("skill_order").note).toBeUndefined();
        const only = lolmixWinSteps(
            BLOCK,
            { ...BUILD, steps: BUILD.steps.slice(-1) },
            CTX,
        );
        expect(only[0]!.note).toBeUndefined();
    });

    test("the same decision in other games is offered where it exists", () => {
        expect(step("item_2").otherViews).toEqual([
            {
                key: "keystone:8229",
                id: "keystone:8229/item_2",
                label: "Second item in Rune 8229 games",
            },
            {
                key: "all",
                id: "all/item_2",
                label: "Second item in all Shaco games, keystones mixed",
            },
        ]);
        expect(step("boots").otherViews).toEqual([]);
    });

    test("the wording makes no claim about cause", () => {
        const words = JSON.stringify(steps).toLowerCase();
        for (const banned of ["best", "optimal", "should", "because"]) {
            expect(words).not.toContain(banned);
        }
    });

    test("the source line names the games", () => {
        expect(lolmixWinStepsSource(BLOCK.views[1], CTX)).toBe(
            "Rune 8229 games",
        );
        expect(lolmixWinStepsSource(BLOCK.views[0], CTX)).toBe(
            "all Shaco games, keystones mixed",
        );
        expect(lolmixWinStepsSource(undefined, CTX)).toBeUndefined();
    });
});

describe("steps without a build", () => {
    test("each table over all games stands on its own", () => {
        // In play order. No keystone (it has its own table), no table without
        // a pick.
        const list = lolmixWinStepList(BLOCK, undefined);
        expect(list.map((s) => s.decision)).toEqual(["summoners", "item_2"]);
        expect(list[1]).toMatchObject({
            view: "all",
            pick: { key: "4" },
            close: [{ key: "2" }],
            most_picked: { key: "3" },
        });
    });

    test("a row the pick clearly beats is not tied with it", () => {
        // Both others are close to the top row of 2,100 games. The pick beats
        // the most picked one, so it is tied with the top row only.
        const spells = table(
            "summoners",
            [
                row("4_7", 2100, 0.035),
                row("4_14", 40000, 0.03),
                row("4_12", 200000, 0.014),
            ],
            {
                top: "4_7",
                close: ["4_14", "4_12"],
                pick: "4_14",
                pick_reason: "tied_most_games",
                pick_ties: ["4_7"],
                most_picked: "4_12",
            },
        );
        const block = {
            ...BLOCK,
            views: [{ ...BLOCK.views[0]!, tables: [spells] }],
        };
        expect(lolmixWinSteps(block, undefined, CTX)[0]!.others).toMatchObject([
            { key: "4_7", tied: true, mostPicked: false },
            { key: "4_12", tied: false, mostPicked: true },
        ]);
    });

    test("a pick of one step stays an option in the next", () => {
        const all = BLOCK.views[0]!;
        const pair = [row("4", 8000, 0.08), row("3", 90000, -0.01)];
        const model = lolmixWinSteps(
            {
                ...BLOCK,
                views: [
                    {
                        ...all,
                        tables: [
                            table("item_2", pair, { pick: "4" }),
                            table("item_3", pair, { pick: "4" }),
                        ],
                    },
                ],
            },
            undefined,
            CTX,
        );
        expect(model.map((s) => s.strip?.ticks.length)).toEqual([2, 2]);
    });

    test("an empty block has none", () => {
        expect(lolmixWinSteps({ ...BLOCK, views: [] }, undefined, CTX)).toEqual(
            [],
        );
    });
});

describe("the steps of champ select", () => {
    const summoners = (view: string, key: string) => ({
        decision: "summoners" as const,
        view,
        pick: row(key, 40000, 0.01),
        close: [],
        pick_reason: "wins_most" as const,
    });
    const shown = (value: LolmixWinTables, build: LolmixWinBuild | undefined) =>
        lolmixWinSteps(value, build, CTX, LOLMIX_PREGAME_STEPS).map((step) => [
            step.decision,
            step.viewKey,
            step.pick.key,
        ]);

    test("a build shows its summoners and no other step", () => {
        const build = {
            ...BUILD,
            steps: [summoners("keystone:8229", "4_14"), ...BUILD.steps],
        };
        expect(shown(BLOCK, build)).toEqual([
            ["summoners", "keystone:8229", "4_14"],
        ]);
        // In game nothing is left out.
        expect(lolmixWinSteps(BLOCK, build, CTX)).toHaveLength(
            build.steps.length,
        );
    });

    test("without a build the summoners are those over all games", () => {
        const view = {
            key: "all",
            kind: "all" as const,
            tables: [
                table("summoners", [row("4_12", 90000, 0.01)], {
                    pick: "4_12",
                    pick_reason: "only_option",
                }),
                table("item_1", [row("1", 90000, 0.01)], {
                    pick: "1",
                    pick_reason: "only_option",
                }),
            ],
        };
        expect(
            shown({ ...BLOCK, views: [view], builds: [] }, undefined),
        ).toEqual([["summoners", "all", "4_12"]]);
    });
});

describe("the table behind a step", () => {
    const tableOf = (
        viewKey: string,
        decision: LolmixWinDecision,
        build: LolmixWinBuild | undefined = BUILD,
    ) => lolmixWinTableOfStep(BLOCK, viewKey, decision, build, CTX)!;

    test("the same pick leaves the table as it is", () => {
        const model = tableOf("first_item:1", "item_2");
        expect(model.note).toBeUndefined();
        expect(model.rows[0]!.tags[0]!.label).toBe("wins most");
    });

    test("only the table behind a step says that the build takes a row", () => {
        const title = (
            viewKey: string,
            decision: LolmixWinDecision,
            build?: LolmixWinBuild,
        ) =>
            lolmixWinTableOfStep(BLOCK, viewKey, decision, build, CTX)!
                .rows.find((r) => r.picked)!
                .tags.map((tag) => tag.title)
                .join("\n");
        expect(title("first_item:1", "item_2", BUILD)).toStartWith(
            "The build takes this row. A clear gap",
        );
        expect(title("first_item:1", "item_3", BUILD)).toStartWith(
            "The build takes this row. A clear gap",
        );
        // Opened beside the build's step, and with no build at all.
        for (const build of [BUILD, undefined]) {
            expect(title("all", "item_2", build)).not.toContain("build takes");
        }
    });

    test("an item the build holds is not its pick in a later slot", () => {
        const model = tableOf("first_item:1", "item_3");
        expect(model.rows.map((r) => r.picked)).toEqual([false, true, false]);
        expect(model.rows[0]!.tags).toMatchObject([
            { kind: "tied", label: "already in the build" },
        ]);
        expect(model.rows[1]!.tags[0]).toMatchObject({
            kind: "pick",
            label: "in the build",
        });
        expect(model.note).toBe(
            "The build does not take Item 2 here: it is already in the build. It takes Item 3, the next by the same rule.",
        );
    });

    const third = (extra: Partial<LolmixWinStep>): LolmixWinBuild => ({
        ...BUILD,
        steps: BUILD.steps.map((s) =>
            s.decision === "item_3" ? { ...s, ...extra } : s,
        ),
    });

    test("an item the build cannot hold beside another names that item", () => {
        const model = tableOf(
            "first_item:1",
            "item_3",
            third({ skipped: { key: "2", reason: "excluded", by: [1] } }),
        );
        expect(model.note).toBe(
            "The build does not take Item 2 here: the game does not allow it beside Item 1. It takes Item 3, the next by the same rule.",
        );
        expect(model.rows[0]!.tags[0]!.label).toBe("not allowed here");
    });

    test("an item that is only chosen no more is not called forbidden", () => {
        for (const skipped of [
            { key: "2", reason: "chosen_again" as const, by: [] },
            undefined,
        ]) {
            const model = tableOf("first_item:1", "item_3", third({ skipped }));
            expect(model.note).toBe(
                "The build takes Item 3 here, not Item 2: the choice is made again without the items it already has or cannot add.",
            );
            expect(JSON.stringify(model)).not.toContain("does not allow it");
            expect(model.rows.map((r) => r.picked)).toEqual([
                false,
                true,
                false,
            ]);
        }
    });

    test("without the build's row in the table no row is its pick", () => {
        const model = tableOf(
            "first_item:1",
            "item_3",
            third({ pick: row("8", 2500, 0.04) }),
        );
        expect(model.rows.map((r) => r.picked)).toEqual([false, false, false]);
        expect(model.rows.flatMap((r) => r.tags.map((t) => t.kind))).toEqual([
            "tied",
        ]);
        expect(model.note).toBe(
            "The build does not take Item 2 here: it is already in the build. It takes Item 8, the next by the same rule. That row is not in this list.",
        );
    });

    test("tags and folding follow the build when every row has few games", () => {
        const block = {
            ...BLOCK,
            views: BLOCK.views.map((view) => ({
                ...view,
                tables: [
                    table(
                        "item_3",
                        [
                            row("2", 1200, 0.03),
                            row("3", 900, 0.02),
                            row("7", 500, 0.01),
                            row("9", 300, 0),
                        ],
                        {
                            pick: "2",
                            pick_reason: "no_row_above_floor",
                            most_picked: "2",
                        },
                    ),
                ],
            })),
        };
        const model = lolmixWinTableOfStep(
            block,
            "first_item:1",
            "item_3",
            third({
                pick: row("3", 900, 0.02),
                pick_reason: "no_row_above_floor",
            }),
            CTX,
        )!;
        expect(model.rows.map((r) => r.tags.map((t) => t.label))).toEqual([
            ["already in the build", "most picked", "low sample"],
            ["in the build", "low sample"],
            ["low sample"],
            ["low sample"],
        ]);
        expect(model.rows[0]!.tags[0]!.title).not.toContain("takes this row");
        // Two rows are left to fold, and a tail starts at three.
        expect(model.tailCount).toBe(0);
        expect(model.rows.some((r) => r.tail)).toBe(false);
    });

    test("a tied row the build holds does not change the pick's words", () => {
        const pair = [row("2", 5000, 0.05), row("3", 9000, 0.04)];
        const block = {
            ...BLOCK,
            views: BLOCK.views.map((view) => ({
                ...view,
                tables: [
                    table("item_3", pair, {
                        pick: "3",
                        top: "2",
                        close: ["3"],
                        pick_reason: "tied_most_games",
                    }),
                ],
            })),
        };
        const build = {
            ...BUILD,
            steps: BUILD.steps.map((step) =>
                step.decision === "item_3"
                    ? { ...step, pick: pair[1]!, close: [] }
                    : step,
            ),
        };
        const step = build.steps.find((s) => s.decision === "item_3")!;
        const model = lolmixWinTableOfStep(
            block,
            step.view,
            "item_3",
            build,
            CTX,
        )!;
        const labels = model.rows.map((r) => r.tags.map((t) => t.label));
        expect(labels[0]![0]).toBe("already in the build");
        expect(labels[1]![0]).toStartWith("wins most");
    });

    test("other views and a missing table are left alone", () => {
        expect(tableOf("all", "item_2").note).toBeUndefined();
        expect(
            lolmixWinTableOfStep(BLOCK, "all", "boots", BUILD, CTX),
        ).toBeUndefined();
    });
});

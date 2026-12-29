/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { LolmixWarning } from "../../api/lolmix-api";
import type { LolmixWinTables } from "../../api/lolmix-win-tables";
import type { LolmixWinContext } from "./lolmix-win";
import { lolmixWinBandWarnings, lolmixWinNotes } from "./lolmix-win-notes";

const CTX: LolmixWinContext = {
    dataset: undefined,
    enemies: [],
    championName: "Shaco",
    floor: 2000,
    minShare: 0.01,
};
const ENEMY = { slot: "top", champion_id: 122 };

const BUILD = {
    keystone_id: 8229,
    view: "keystone:8229",
    low_sample: false,
    low_share: false,
    steps: [],
};

function block(
    extra: Partial<LolmixWinTables> = {},
    failed: LolmixWinTables["pages"]["failed"] = [],
): LolmixWinTables {
    return {
        version: 1,
        views: [],
        builds: [BUILD],
        pages: {
            keystones_wanted: [],
            keystones_loaded: [],
            first_items_wanted: [],
            first_items_loaded: [],
            failed,
        },
        notes: [],
        ...extra,
    };
}

const texts = (
    value: LolmixWinTables,
    warnings: LolmixWarning[] = [],
    enemies = [ENEMY],
) => lolmixWinNotes({ warnings, enemies }, value, CTX).map((n) => n.text);

const warning = (slot: string, message: string): LolmixWarning => ({
    slot,
    error_type: "TimeoutError",
    message,
});

describe("win-rate notes", () => {
    test("nothing to say, no lines", () => {
        expect(texts(block())).toEqual([]);
        expect(
            texts(
                block({
                    notes: [
                        "support_first_slot_is_quest_item",
                        "tables_list_the_most_played_rows",
                        "a_code_from_a_newer_server",
                    ],
                }),
            ),
        ).toEqual([]);
    });

    test("a failed page: which, why, and what is still shown", () => {
        const value = block({}, [
            { kind: "keystone", id: 8369, reason: "not_loaded" },
            { kind: "first_item", id: 2503, reason: "not_loaded" },
        ]);
        expect(texts(value, [warning("keystone", "timed out")])).toEqual([
            "The page of Rune 8369 games could not be used (timed out). No build for it; the keystone table is not affected.",
            "The page of Item 2503 games could not be used. After it, later items are from the keystone's own games.",
        ]);
    });

    test("pages that failed for different reasons do not share one", () => {
        const value = block({}, [
            { kind: "keystone", id: 8369, reason: "not_loaded" },
            { kind: "keystone", id: 8229, reason: "not_loaded" },
        ]);
        const about = (enemy_name: string, message: string) => ({
            ...warning("keystone", message),
            enemy_name,
        });
        const note = (...warnings: LolmixWarning[]) =>
            lolmixWinNotes({ warnings, enemies: [] }, value, CTX)[0]!;

        const mixed = note(
            about("First Strike", "timed out"),
            about("Arcane Comet", "HTTP 404"),
        );
        expect(mixed.text).toBe(
            "The pages of Rune 8369, Rune 8229 games could not be used (not all for the same reason). No build for them; the keystone table is not affected.",
        );
        expect(mixed.title).toBe(
            "First Strike: timed out\nArcane Comet: HTTP 404",
        );
        // The second page came and was not usable: there is no warning for it.
        const one = note(about("First Strike", "timed out"));
        expect(one.text).toContain("(not all for the same reason)");
        expect(one.title).toBe("First Strike: timed out");

        const both = note(
            about("First Strike", "timed out"),
            about("Arcane Comet", "timed out"),
        );
        expect(both.text).toContain("(timed out)");
        expect(both.title).toBe("timed out");
    });

    test("a long reason is cut in the line and whole in the title", () => {
        const long = "x".repeat(200);
        const [note] = lolmixWinNotes(
            { warnings: [warning("keystone", long)], enemies: [] },
            block({}, [{ kind: "keystone", id: 8369 }]),
            CTX,
        );
        expect(note!.text).toContain("x…)");
        expect(note!.text).not.toContain(long);
        expect(note!.title).toBe(long);
    });

    test("no keystone page at all is said once", () => {
        const none = { builds: [], notes: ["no_keystone_pages"] };
        expect(texts(block(none))).toHaveLength(1);
        const failed = texts(block(none, [{ kind: "keystone", id: 8229 }]));
        expect(failed).toHaveLength(1);
        expect(failed[0]).toContain("there is no build");
    });

    test("missing matchup pages matter only once an enemy is known", () => {
        const value = block({ notes: ["no_matchup_pages"] });
        expect(texts(value)).toHaveLength(1);
        expect(texts(value, [], [])).toEqual([]);
    });

    test("differing games name the page and both counts", () => {
        const view = (id: number, games: number) => ({
            key: `keystone:${id}`,
            kind: "keystone" as const,
            keystone_id: id,
            games,
            tables: [],
        });
        const row = (id: number, n: number) => ({
            key: String(id),
            ids: [id],
            n,
            wr: 0.5,
            diff: 0,
            low_sample: false,
            low_share: false,
            marks: [],
            vs: [],
        });
        const [text] = texts(
            block({
                notes: ["keystone_page_games_differ_from_overall_row"],
                views: [
                    {
                        key: "all",
                        kind: "all",
                        tables: [
                            {
                                decision: "keystone",
                                rows: [row(8005, 164000), row(8008, 100000)],
                                rows_cut: 0,
                                close: [],
                                pick_ties: [],
                            },
                        ],
                    },
                    view(8005, 195000),
                    view(8008, 101000),
                ],
            }),
        );
        expect(text).toContain("(Rune 8005 195k against 164k)");
    });

    test("champ select leaves out what is only about first items", () => {
        const value = block(
            {
                notes: [
                    "keystone_page_games_differ_from_overall_row",
                    "first_item_page_games_differ_from_overall_row",
                ],
            },
            [
                { kind: "keystone", id: 8112, reason: "not_loaded" },
                { kind: "first_item", id: 3100, reason: "not_loaded" },
            ],
        );
        const keys = (pregame: boolean) =>
            lolmixWinNotes(
                { warnings: [], enemies: [ENEMY] },
                value,
                CTX,
                pregame,
            ).map((note) => note.key);
        expect(keys(false)).toEqual([
            "failed/keystone",
            "failed/first_item",
            "differ/keystone",
            "differ/first_item",
        ]);
        expect(keys(true)).toEqual(["failed/keystone", "differ/keystone"]);
    });

    test("the band keeps the warnings that are not about filter pages", () => {
        const enemy = warning("top", "blocked");
        expect(
            lolmixWinBandWarnings([
                enemy,
                warning("keystone", "x"),
                warning("first_item", "x"),
            ]),
        ).toEqual([enemy]);
    });
});

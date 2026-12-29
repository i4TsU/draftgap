/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type {
    LolmixWinMatchup,
    LolmixWinTableRow,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import type { LolmixWinContext } from "./lolmix-win";
import {
    LOLMIX_WIN_LOBBY_ROWS,
    lolmixWinLobbySection,
} from "./lolmix-win-lobby";

const CTX: LolmixWinContext = {
    dataset: undefined,
    enemies: [
        { slot: "top", champion_id: 122, champion_name: "Darius" },
        { slot: "support", champion_id: 99, champion_name: "Lux" },
    ],
    championName: "Shaco",
    floor: 2000,
    minShare: 0.01,
};

function vs(
    slot: string,
    shift: number,
    extra: Partial<LolmixWinMatchup> = {},
): LolmixWinMatchup {
    return {
        slot,
        n: 9000,
        shift,
        margin: 0.005,
        low_sample: false,
        notable: true,
        ...extra,
    };
}

function row(
    key: string,
    extra: Partial<LolmixWinTableRow> = {},
): LolmixWinTableRow {
    return {
        key,
        ids: [Number(key)],
        n: 50000,
        wr: 0.5,
        diff: 0,
        low_sample: false,
        low_share: false,
        marks: [],
        vs: [],
        ...extra,
    };
}

function block(rows: LolmixWinTableRow[]): LolmixWinTables {
    return {
        version: 1,
        views: [
            {
                key: "all",
                kind: "all",
                tables: [
                    {
                        decision: "boots",
                        rows,
                        rows_cut: 0,
                        close: [],
                        pick_ties: [],
                    },
                ],
            },
        ],
        builds: [],
        pages: {
            keystones_wanted: [],
            keystones_loaded: [],
            first_items_wanted: [],
            first_items_loaded: [],
            failed: [],
        },
        notes: [],
    };
}

const section = (rows: LolmixWinTableRow[]) =>
    lolmixWinLobbySection(block(rows), undefined, CTX);

describe("against this lobby", () => {
    test("nothing notable, no section", () => {
        expect(section([])).toBeUndefined();
        expect(
            section([row("1", { vs: [vs("top", 0.004, { notable: false })] })]),
        ).toBeUndefined();
    });

    test("low-sample, flat and marked entries are not listed", () => {
        expect(
            section([
                row("1", { vs: [vs("top", 0.09, { low_sample: true })] }),
                row("2", { vs: [vs("top", 0.0004, { margin: 0.0002 })] }),
                row("3", { vs: [vs("top", 0.02)], marks: ["pseudo"] }),
                row("4", { vs: [vs("top", 0.02)], low_sample: true }),
                row("5", { vs: [vs("top", 0.02)], low_share: true }),
            ]),
        ).toBeUndefined();
    });

    test("a shift has its enemy, points, margin and games", () => {
        const model = section([row("1", { vs: [vs("support", -0.012)] })])!;
        expect(model.groups).toHaveLength(1);
        expect(model.groups[0]!.label).toBe("Boots");
        const shift = model.groups[0]!.rows[0]!.shifts[0]!;
        expect(shift.label).toBe("vs Lux");
        expect(shift.number.text).toBe("−1.2");
        expect(shift.number.marginText).toBe("±0.5");
        expect(shift.gamesText).toBe("9.0k");
        expect(model.sourceText).toContain("all Shaco games, keystones mixed");
    });

    test("the average stands first with the range of its games", () => {
        const lobby = { shift: 0.01, margin: 0.004, enemies: 2, notable: true };
        const model = section([
            row("1", {
                vs: [vs("top", 0.02), vs("support", 0.03, { n: 3000 })],
                lobby,
            }),
        ])!;
        expect(
            model.groups[0]!.rows[0]!.shifts.map((s) => [s.label, s.gamesText]),
        ).toEqual([
            ["average", "3.0k–9.0k each"],
            ["vs Lux", "3.0k"],
            ["vs Darius", "9.0k"],
        ]);
    });

    test("an average over fewer enemies says so; one of low samples only is out", () => {
        const lobby = { shift: 0.02, margin: 0.01, enemies: 1, notable: true };
        const quiet = { notable: false };
        expect(
            section([row("1", { vs: [vs("top", 0.02, quiet)], lobby })])!
                .groups[0]!.rows[0]!.shifts[0]!.label,
        ).toBe("average of 1");
        expect(
            section([
                row("1", {
                    vs: [vs("top", 0.02, { ...quiet, low_sample: true })],
                    lobby,
                }),
            ]),
        ).toBeUndefined();
    });

    test("the build's option first, then the largest shifts, whatever their margin", () => {
        const rows = [
            row("1", { vs: [vs("top", 0.03, { margin: 0.029 })] }),
            row("2", { vs: [vs("top", 0.02)] }),
            row("3", { vs: [vs("top", 0.006)] }),
        ];
        const model = lolmixWinLobbySection(
            block(rows),
            {
                keystone_id: 8229,
                view: "keystone:8229",
                low_sample: false,
                low_share: false,
                steps: [
                    { decision: "boots", view: "x", pick: rows[2]!, close: [] },
                ],
            },
            CTX,
        )!;
        expect(model.groups[0]!.rows.map((r) => r.key)).toEqual([
            "3",
            "1",
            "2",
        ]);
        expect(model.groups[0]!.rows.map((r) => r.inBuild)).toEqual([
            true,
            false,
            false,
        ]);
        expect(model.hasBuildRows).toBe(true);
        expect(model.moreCount).toBe(0);
    });

    test("with a list of decisions only those are reported", () => {
        const tables = block([row("3158", { vs: [vs("top", 0.02)] })]);
        tables.views[0]!.tables.push({
            decision: "summoners",
            rows: [row("4_14", { ids: [4, 14], vs: [vs("support", -0.02)] })],
            rows_cut: 0,
            close: [],
            pick_ties: [],
        });
        const groups = (decisions?: readonly ("summoners" | "keystone")[]) =>
            lolmixWinLobbySection(
                tables,
                undefined,
                CTX,
                decisions,
            )?.groups.map((group) => group.decision);
        expect(groups()).toEqual(["boots", "summoners"]);
        expect(groups(["keystone", "summoners"])).toEqual(["summoners"]);
        // Nothing left to report: no section.
        expect(groups(["keystone"])).toBeUndefined();
    });

    test("only the largest shifts come first, the build's among them", () => {
        const rows = Array.from({ length: LOLMIX_WIN_LOBBY_ROWS + 3 }, (_, i) =>
            row(String(i + 1), { vs: [vs("top", 0.05 - i * 0.003)] }),
        );
        const own = row("90", { vs: [vs("top", 0.006)] });
        const tiny = row("91", {
            vs: [vs("top", 0.004, { margin: 0.001 })],
        });
        const picks = [own, tiny].map((pick) => ({
            decision: "boots" as const,
            view: "x",
            pick,
            close: [],
        }));
        const model = lolmixWinLobbySection(
            block([...rows, own, tiny]),
            {
                keystone_id: 8229,
                view: "keystone:8229",
                low_sample: false,
                low_share: false,
                steps: picks,
            },
            CTX,
        )!;
        const first = model.groups[0]!.rows.filter((r) => r.first);
        expect(first).toHaveLength(LOLMIX_WIN_LOBBY_ROWS);
        // A shift of half a point counts for the build, a smaller one does not
        // push a larger one out.
        expect(first.map((r) => r.key)).toContain("90");
        expect(first.map((r) => r.key)).not.toContain("91");
        expect(model.moreCount).toBe(5);
    });
});

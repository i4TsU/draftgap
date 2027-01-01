/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type {
    LolmixWinBuild,
    LolmixWinItemRow,
    LolmixWinItems,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import type { LolmixWinContext } from "./lolmix-win";
import { lolmixWinItems } from "./lolmix-win-items";

const CTX: LolmixWinContext = {
    dataset: undefined,
    enemies: [
        {
            slot: "lane",
            champion_id: 238,
            champion_name: "Zed",
        } as LolmixWinContext["enemies"][number],
    ],
    championName: "Shaco",
    floor: 2000,
    minShare: 0.01,
};

const row = (
    id: number,
    lobbyDiff: number | undefined,
    diff: number,
    extra: Partial<LolmixWinItemRow> = {},
): LolmixWinItemRow => ({
    key: String(id),
    ids: [id],
    n: 40_000,
    wr: 0.5 + diff,
    diff,
    share: 0.2,
    margin: 0.004,
    low_sample: false,
    low_share: false,
    marks: [],
    lobby_n: lobbyDiff === undefined ? undefined : 9000,
    lobby_wr: lobbyDiff === undefined ? undefined : 0.5 + lobbyDiff,
    lobby_diff: lobbyDiff,
    lobby_margin: lobbyDiff === undefined ? undefined : 0.01,
    lobby_low_sample: lobbyDiff === undefined ? undefined : false,
    vs: [],
    ...extra,
});

const block = (rows: LolmixWinItemRow[], extra: Partial<LolmixWinItems> = {}) =>
    ({
        version: 1,
        views: [],
        builds: [],
        items: { games: 200_000, enemies: 2, rows, rows_cut: 0, ...extra },
    }) as unknown as LolmixWinTables;

const model = (
    rows: LolmixWinItemRow[],
    extra: Partial<LolmixWinItems> = {},
    build?: LolmixWinBuild,
) => lolmixWinItems(block(rows, extra), build, CTX)!;

describe("the table of all items", () => {
    test("has the lobby's number first and the one over all games beside it", () => {
        const items = model([row(1, 0.021, 0.012), row(2, -0.02, 0.001)]);
        expect(items.hasLobby).toBe(true);
        expect(items.mainLabel).toBe("Lobby");
        expect(items.rows.map((item) => item.key)).toEqual(["1", "2"]);
        const [first, second] = items.rows;
        expect(first.lobby?.text).toBe("+2.1");
        expect(first.all.text).toBe("+1.2");
        expect([first.lobbyGamesText, first.gamesText]).toEqual([
            "9.0k",
            "40k",
        ]);
        expect(first.shareText).toBe("20%");
        expect(first.title).toContain("Against this lobby: +2.10 ±1.00");
        expect(second.axis!.at).toBeLessThan(items.axis.zero);
        expect(items.note).toContain("chance");
    });

    test("without an enemy it is over all games", () => {
        const items = model([row(1, undefined, 0.012)], { enemies: 0 });
        expect(items.hasLobby).toBe(false);
        expect(items.mainLabel).toBe("Diff");
        expect(items.rows[0].lobby).toBeUndefined();
        expect(items.rows[0].dim).toBe(false);
        expect(items.rows[0].axis).toBeDefined();
        expect(items.note).toBeUndefined();
    });

    test("few games against the lobby fade a row and fold nothing", () => {
        const low = { lobby_n: 500, lobby_low_sample: true };
        const items = model([
            row(1, 0.05, 0.01, low),
            row(2, 0.04, 0.01, low),
            row(3, 0.03, 0.01, low),
            row(4, undefined, 0.01),
        ]);
        expect(items.tailCount).toBe(0);
        expect(items.rows.every((item) => item.dim)).toBe(true);
        expect(items.rows[0].tags.map((tag) => tag.label)).toEqual([
            "low sample",
        ]);
    });

    test("rows under a cutoff fold, unless the build takes one or all are", () => {
        const rare = { low_share: true, share: 0.004 };
        const rows = [
            row(1, 0.05, 0.01),
            row(2, 0.04, 0.01, rare),
            row(3, 0.03, 0.01, rare),
            row(4, 0.02, 0.01, rare),
            row(5, 0.01, 0.01, rare),
        ];
        const build = {
            steps: [{ decision: "item_2", pick: { key: "3" } }],
        } as unknown as LolmixWinBuild;
        const items = model(rows, { rows_cut: 1 }, build);
        expect(
            items.rows.filter((item) => item.tail).map((i) => i.key),
        ).toEqual(["2", "4", "5"]);
        expect(items.tailLabel).toBe(
            "3 more with under 2,000 games or a 1% pick rate",
        );
        expect(items.cutText).toBe("1 rarely bought item is not listed");
        const taken = items.rows.find((item) => item.key === "3")!;
        expect(taken.inBuild).toBe(true);
        expect(taken.tags.map((tag) => tag.label)).toEqual([
            "Second item",
            "under 1%",
        ]);
        expect(model(rows.slice(1)).tailCount).toBe(0);
    });

    test("an item bought when ahead says so", () => {
        const items = model([row(3041, 0.09, 0.08, { marks: ["snowball"] })]);
        expect(items.rows[0].dim).toBe(true);
        expect(items.rows[0].tags.map((tag) => tag.label)).toEqual([
            "bought when ahead",
        ]);
    });

    test("a row has the item against each enemy, and who moves it", () => {
        const vs = [
            {
                slot: "lane",
                champion_id: 238,
                n: 4000,
                diff: 0.03,
                shift: 0.02,
                margin: 0.01,
                low_sample: false,
                notable: true,
            },
            {
                slot: "top",
                champion_id: 122,
                n: 1000,
                diff: 0.01,
                shift: -0.004,
                margin: 0.02,
                low_sample: true,
                notable: false,
            },
        ];
        const [first] = model([row(1, 0.02, 0.01, { vs })]).rows;
        expect(
            first.enemies.map((entry) => [
                entry.enemy,
                entry.diff?.text,
                entry.moved,
            ]),
        ).toEqual([
            ["Zed", "+3.0", "up"],
            [expect.any(String), "+1.0", undefined],
        ]);
        expect(first.enemies[0].title).toContain("outside its margin");
    });

    test("a block without the table has none", () => {
        expect(
            lolmixWinItems(
                { ...block([]), items: undefined } as LolmixWinTables,
                undefined,
                CTX,
            ),
        ).toBeUndefined();
    });
});

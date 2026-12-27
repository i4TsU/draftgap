/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import {
    parseLolmixResponse,
    type LolmixResponseEnemy,
} from "../../api/lolmix-api";
import { parseLolmixMatchupOutlook } from "../../api/lolmix-matchup-outlook";
import { lolmixEnemyChip } from "./lolmix-matchup";

const zed: LolmixResponseEnemy = {
    champion_id: 238,
    champion_name: "Zed",
    lane: "middle",
    slot: "lane",
};

const outlook = (changes: Record<string, unknown>) =>
    parseLolmixMatchupOutlook({
        base_wr: 0.5,
        base_n: 100000,
        enemies: [
            {
                slot: "lane",
                champion_id: 238,
                wr: 0.482,
                n: 12345,
                delta: -0.021,
                shrunk_delta: -0.018,
                sd: 0.004,
                standing: "lower",
                ...changes,
            },
        ],
    });
const chip = (changes: Record<string, unknown>) =>
    lolmixEnemyChip(
        { champion_name: "Ahri", matchup_outlook: outlook(changes) },
        zed,
    );

describe("the enemy chip", () => {
    test("shows a signed number for a clear standing", () => {
        expect(chip({}).standing).toEqual({
            direction: "lower",
            text: "−1.8",
        });
        expect(chip({}).title).toContain("Ahri wins 48.2% vs Zed");
        expect(chip({}).title).toContain("1.8 points lower");
        expect(
            chip({ standing: "higher", shrunk_delta: 0.021 }).standing?.text,
        ).toBe("+2.1");
    });

    test("shows no number when even or when games are few", () => {
        expect(chip({ standing: "even" }).standing).toBeUndefined();
        const few = chip({ standing: "too_few_games" });
        expect(few.standing).toBeUndefined();
        expect(few.title).toContain("too few games");
    });

    test("shows no number for a difference that rounds to nothing", () => {
        expect(chip({ shrunk_delta: -0.0002 }).standing).toBeUndefined();
        expect(chip({ shrunk_delta: -0.0002 }).title).toContain(
            "no clear difference",
        );
    });

    test("renders as before without the block", () => {
        expect(lolmixEnemyChip({ champion_name: "Ahri" }, zed)).toEqual({
            standing: undefined,
            title: undefined,
        });
    });

    test("ignores an entry for another slot", () => {
        expect(chip({ slot: "top" }).title).toBeUndefined();
    });

    test("ignores an entry for another champion in the slot", () => {
        expect(chip({ champion_id: 1 }).title).toBeUndefined();
    });
});

describe("parseLolmixMatchupOutlook", () => {
    test("drops null, malformed blocks and unknown standings", () => {
        expect(parseLolmixMatchupOutlook(null)).toBeUndefined();
        expect(parseLolmixMatchupOutlook({ enemies: {} })).toBeUndefined();
        expect(outlook({ standing: "great" })).toBeUndefined();
        expect(outlook({ shrunk_delta: "x" })).toBeUndefined();
    });

    test("is part of a parsed response only when the server sends it", () => {
        const response = {
            schema_version: 1,
            champion_id: 103,
            champion_name: "Ahri",
            lane: "middle",
            patch: "30",
            tier: "all",
            queue: 420,
            region: "all",
            top_n: 8,
            sections_requested: null,
            sections_returned: [],
            enemies: [zed],
            warnings: [],
            sections: [],
        };
        const parsed = parseLolmixResponse({
            ...response,
            matchup_outlook: {
                enemies: [
                    {
                        slot: "lane",
                        shrunk_delta: 0.012,
                        standing: "higher",
                    },
                ],
            },
        });
        expect(lolmixEnemyChip(parsed!, zed).standing?.text).toBe("+1.2");
        expect(parseLolmixResponse(response)).not.toHaveProperty(
            "matchup_outlook",
        );
        expect(
            parseLolmixResponse({ ...response, matchup_outlook: null }),
        ).not.toHaveProperty("matchup_outlook");
    });
});

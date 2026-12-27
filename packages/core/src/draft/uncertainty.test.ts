import { describe, expect, test } from "bun:test";
import {
    CHAMPION_DRIFT_SD,
    CHAMPION_SPREAD_SD,
    MEASURED_RISK_LEVEL,
    RATING_PER_LOGIT,
    championTermVariance,
    pairTermVariance,
} from "./uncertainty";
import { ROLE_PAIR_PRIOR_REFERENCE_GAMES } from "./role-pair-priors";
import { priorGamesByRiskLevel } from "../risk/risk-level";

describe("pairTermVariance", () => {
    const term = {
        games: 1200,
        maxViewGames: 1200,
        priorGames: 800,
        measuredPriorGames: 800,
        expectedWinrate: 0.5,
    };

    test("is the posterior variance when the prior used is the measured one", () => {
        for (const games of [0, 50, 1200, 80_000]) {
            expect(
                pairTermVariance({ ...term, games, maxViewGames: games }),
            ).toBeCloseTo((2 * RATING_PER_LOGIT) ** 2 / (games + 800), 9);
        }
    });

    test("an empty pair has the prior's variance", () => {
        expect(
            pairTermVariance({ ...term, games: 0, maxViewGames: 0 }),
        ).toBeCloseTo((2 * RATING_PER_LOGIT) ** 2 / 800, 9);
    });

    test("a lighter prior than the measured one keeps more noise, a heavier one removes more signal", () => {
        const measured = pairTermVariance(term);
        // Away from the measured prior the estimate is no longer the best
        // one, in either direction.
        expect(pairTermVariance({ ...term, priorGames: 200 })).toBeGreaterThan(
            measured,
        );
        expect(pairTermVariance({ ...term, priorGames: 3200 })).toBeGreaterThan(
            measured,
        );

        // Hand calculation at a quarter of the measured prior.
        const kept = 1200 / 1400;
        expect(pairTermVariance({ ...term, priorGames: 200 })).toBeCloseTo(
            (2 * RATING_PER_LOGIT) ** 2 *
                (kept ** 2 / 1200 + (1 - kept) ** 2 / 800),
            9,
        );
    });

    test("uses the larger view for the sampling part and widens away from 50%", () => {
        const averaged = pairTermVariance({
            ...term,
            games: 900,
            maxViewGames: 1200,
        });
        expect(averaged).toBeLessThan(
            pairTermVariance({ ...term, games: 900, maxViewGames: 900 }),
        );
        expect(
            pairTermVariance({ ...term, expectedWinrate: 0.6 }),
        ).toBeGreaterThan(pairTermVariance(term));
    });
});

describe("championTermVariance", () => {
    const scale = (4 * RATING_PER_LOGIT) ** 2;

    test("with no rest of the window it is the sampling variance of the current patch", () => {
        expect(
            championTermVariance({
                currentGames: 10_000,
                fullGames: 10_000,
                priorGames: 1000,
            }),
        ).toBeCloseTo((scale * 0.25) / 10_000, 9);
    });

    test("with no current-patch games it is the rest of the window plus drift", () => {
        expect(
            championTermVariance({
                currentGames: 0,
                fullGames: 20_000,
                priorGames: 1000,
            }),
        ).toBeCloseTo(scale * (0.25 / 20_000 + CHAMPION_DRIFT_SD ** 2), 9);
    });

    test("in between it weighs the two by how the estimate weighs them", () => {
        const currentGames = 4000;
        const fullGames = 10_000;
        const priorGames = 1000;
        // (wins_c + K * rate_30) / (n_c + K), with rate_30 holding 40% of
        // current-patch games.
        const weight = (currentGames + priorGames * 0.4) / 5000;
        expect(
            championTermVariance({ currentGames, fullGames, priorGames }),
        ).toBeCloseTo(
            scale *
                ((weight ** 2 * 0.25) / 4000 +
                    (1 - weight) ** 2 * (0.25 / 6000 + CHAMPION_DRIFT_SD ** 2)),
            9,
        );
    });

    test("a champion without games falls back to the spread between champions", () => {
        expect(
            championTermVariance({
                currentGames: 0,
                fullGames: 0,
                priorGames: 1000,
            }),
        ).toBeCloseTo(scale * CHAMPION_SPREAD_SD ** 2, 9);
    });
});

test("the measured risk level is the one the role-pair tables are stated at", () => {
    expect(priorGamesByRiskLevel[MEASURED_RISK_LEVEL]).toBe(
        ROLE_PAIR_PRIOR_REFERENCE_GAMES,
    );
});

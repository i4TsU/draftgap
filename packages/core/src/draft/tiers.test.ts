import { describe, expect, test } from "bun:test";
import { seeded } from "./testing/synthetic-dataset";
import { effectiveCount, normalCdf, normalPdf, probabilityBest } from "./tiers";

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

describe("normalCdf", () => {
    test("matches known values and is never negative", () => {
        expect(normalCdf(0)).toBeCloseTo(0.5, 7);
        expect(normalCdf(1)).toBeCloseTo(0.8413447, 6);
        expect(normalCdf(-1.959964)).toBeCloseTo(0.025, 6);
        expect(normalCdf(-40)).toBe(0);
        expect(normalCdf(40)).toBe(1);
        expect(normalPdf(0)).toBeCloseTo(0.3989423, 7);
    });
});

describe("probabilityBest", () => {
    test("empty and single lists", () => {
        expect(probabilityBest([], [])).toEqual([]);
        expect(probabilityBest([3], [2])).toEqual([1]);
    });

    test("two candidates: the closed form", () => {
        for (const [a, b, sa, sb] of [
            [0, 0, 1, 1],
            [5, 0, 3, 4],
            [10, 2, 2, 9],
            [1, 0, 0.3, 14],
            [-4, 6, 7, 1],
        ] as const) {
            const [pa, pb] = probabilityBest([a, b], [sa, sb]);
            const expected = normalCdf((a - b) / Math.hypot(sa, sb));
            expect(pa!).toBeCloseTo(expected, 4);
            expect(pb!).toBeCloseTo(1 - expected, 4);
        }
    });

    test("equal candidates share equally", () => {
        for (const count of [2, 3, 7, 40]) {
            const result = probabilityBest(
                Array(count).fill(12),
                Array(count).fill(5),
            );
            for (const p of result) expect(p).toBeCloseTo(1 / count, 6);
        }
    });

    test("sums to 1 and matches a seeded simulation on mixed lists", () => {
        const random = seeded(7);
        for (const count of [5, 15, 90]) {
            const estimates = Array.from(
                { length: count },
                () => random.normal() * 15,
            );
            const sds = Array.from(
                { length: count },
                () => 2.5 + random.uniform() * 18,
            );
            const result = probabilityBest(estimates, sds);
            expect(sum(result)).toBeCloseTo(1, 9);

            const draws = 200_000;
            const wins = estimates.map(() => 0);
            for (let draw = 0; draw < draws; draw++) {
                let best = 0;
                let bestValue = -Infinity;
                for (let i = 0; i < count; i++) {
                    const value = estimates[i]! + sds[i]! * random.normal();
                    if (value > bestValue) {
                        bestValue = value;
                        best = i;
                    }
                }
                wins[best]!++;
            }
            for (let i = 0; i < count; i++) {
                // Four standard errors of the simulated share, plus the
                // quadrature's own tolerance.
                const p = result[i]!;
                const tolerance = 4 * Math.sqrt((p * (1 - p)) / draws) + 0.0005;
                expect(Math.abs(wins[i]! / draws - p)).toBeLessThan(tolerance);
            }
        }
    });

    test("a far lower estimate still counts against an uncertain leader", () => {
        // The leader's own error, not the trailing candidate's, is what
        // gives the trailing one its chance.
        const [leader, trailing] = probabilityBest([10, 0], [20, 2]);
        expect(trailing!).toBeCloseTo(normalCdf(-10 / Math.hypot(20, 2)), 4);
        expect(leader! + trailing!).toBeCloseTo(1, 9);
    });

    test("a very narrow error next to wide ones", () => {
        const [narrow, wide] = probabilityBest([0, 1], [0.001, 30]);
        expect(wide!).toBeCloseTo(normalCdf(1 / 30), 3);
        expect(narrow! + wide!).toBeCloseTo(1, 9);
    });

    test("no error at all: the highest estimate, ties shared", () => {
        expect(probabilityBest([1, 3, 2], [0, 0, 0])).toEqual([0, 1, 0]);
        expect(probabilityBest([3, 3, 2], [0, 0, 0])).toEqual([0.5, 0.5, 0]);
    });

    test("candidates out of reach get nothing and do not disturb the rest", () => {
        const near = probabilityBest([10, 8], [3, 3]);
        const withFar = probabilityBest([10, 8, -200], [3, 3, 3]);
        expect(withFar[2]).toBe(0);
        expect(withFar[0]!).toBeCloseTo(near[0]!, 9);
    });

    test("does not depend on the order of the list", () => {
        const estimates = [4, 9, 1, 7, 7.5];
        const sds = [3, 6, 2, 9, 4];
        const forward = probabilityBest(estimates, sds);
        const backward = probabilityBest(
            [...estimates].reverse(),
            [...sds].reverse(),
        ).reverse();
        forward.forEach((p, i) => expect(p).toBeCloseTo(backward[i]!, 12));
    });
});

describe("effectiveCount", () => {
    test("1 for a single holder, n for n equal holders", () => {
        expect(effectiveCount([1, 0, 0])).toBeCloseTo(1, 12);
        expect(effectiveCount([0.25, 0.25, 0.25, 0.25])).toBeCloseTo(4, 12);
        expect(effectiveCount([0.5, 0.5, 0])).toBeCloseTo(2, 12);
    });
});

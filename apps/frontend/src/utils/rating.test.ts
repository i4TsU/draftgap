import { describe, expect, test } from "bun:test";
import { winrateToRating } from "@draftgap/core/src/rating/ratings";
import { getAlliesRatingClass, getOthersRatingClass } from "./rating";

const at = (classOf: (rating: number) => string, winrates: number[]) =>
    winrates.map((winrate) => classOf(winrateToRating(winrate)));

describe("getOthersRatingClass", () => {
    test("colours small differences and leaves even values white", () => {
        expect(
            at(getOthersRatingClass, [0.493, 0.497, 0.5, 0.503, 0.507]),
        ).toEqual([
            "text-winrate-shiggo",
            "text-winrate-meh",
            "text-winrate-okay",
            "text-winrate-good",
            "text-winrate-great",
        ]);
        expect(getOthersRatingClass(NaN)).toBe("text-winrate-okay");
    });
});

describe("getAlliesRatingClass", () => {
    test("has one hue that only gets lighter with a better value", () => {
        const opacities = at(
            getAlliesRatingClass,
            [0.492, 0.496, 0.5, 0.504, 0.508],
        ).map((name) => {
            expect(name).toStartWith("text-neutral-300/");
            return Number(name.split("/")[1]);
        });
        expect(opacities).toEqual([...opacities].sort((a, b) => a - b));
        expect(new Set(opacities).size).toBe(5);
    });
});

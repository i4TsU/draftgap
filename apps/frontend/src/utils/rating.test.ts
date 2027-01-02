import { describe, expect, test } from "bun:test";
import { winrateToRating } from "@draftgap/core/src/rating/ratings";
import { getSideRatingClass } from "./rating";

describe("getSideRatingClass", () => {
    const classAt = (winrate: number) =>
        getSideRatingClass(winrateToRating(winrate));

    test("values close to even are grey", () => {
        for (const winrate of [0.4975, 0.5, 0.5025]) {
            expect(classAt(winrate)).toBe("text-neutral-500");
        }
        expect(getSideRatingClass(NaN)).toBe("text-neutral-500");
    });

    test("small differences are tinted, larger ones stronger", () => {
        expect(classAt(0.49)).toBe("text-winrate-shiggo/65");
        expect(classAt(0.495)).toBe("text-winrate-meh/55");
        expect(classAt(0.505)).toBe("text-winrate-good/55");
        expect(classAt(0.51)).toBe("text-winrate-good/85");
    });
});

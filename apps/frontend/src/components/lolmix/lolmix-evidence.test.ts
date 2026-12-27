/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import {
    LOLMIX_CONTRAST_TEXT,
    LOLMIX_SHAPE_TEXT,
    lolmixShapeTag,
    parseLolmixContrast,
    parseLolmixShape,
} from "./lolmix-evidence";

describe("shape", () => {
    test("only the four server words are accepted", () => {
        for (const shape of ["settled", "lean", "split", "open"]) {
            expect(parseLolmixShape(shape)).toBe(shape as never);
        }
        for (const other of ["clear", "toss-up", "", null, undefined, 3]) {
            expect(parseLolmixShape(other)).toBeNull();
        }
    });

    test("a tag is shown only where the pick is a real choice", () => {
        expect(lolmixShapeTag("split")).toBe(LOLMIX_SHAPE_TEXT.split);
        expect(lolmixShapeTag("open")).toBe(LOLMIX_SHAPE_TEXT.open);
        expect(lolmixShapeTag("settled")).toBeNull();
        expect(lolmixShapeTag("lean")).toBeNull();
        expect(lolmixShapeTag(null)).toBeNull();
        expect(lolmixShapeTag(undefined)).toBeNull();
    });
});

describe("contrast", () => {
    test("only the two server tags are accepted", () => {
        expect(parseLolmixContrast("less_played_stronger")).toBe(
            "less_played_stronger",
        );
        expect(parseLolmixContrast("popular_weaker")).toBe("popular_weaker");
        expect(parseLolmixContrast("better")).toBeNull();
        expect(parseLolmixContrast(null)).toBeNull();
    });

    test("the wording describes results and names no cause", () => {
        const text = [
            ...Object.values(LOLMIX_SHAPE_TEXT),
            ...Object.values(LOLMIX_CONTRAST_TEXT),
        ]
            .flatMap((entry) => [entry.label, entry.title])
            .join(" ")
            .toLowerCase();
        for (const word of ["best", "better", "because", "should", "optimal"]) {
            expect(text).not.toContain(word);
        }
    });
});

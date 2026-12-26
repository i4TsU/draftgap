/// <reference types="bun" />
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import {
    RANK_OFFSETS_FIT_VERSION,
    fitRankOffsets,
} from "@draftgap/core/src/draft/rank-offsets";
import { syntheticField } from "@draftgap/core/src/draft/testing/synthetic-dataset";
import { getStats } from "@draftgap/core/src/draft/utils";
import { defaultChampionRoleData } from "@draftgap/core/src/models/dataset/ChampionRoleData";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import {
    PREPARED_VERSION,
    datasetUrl,
    deleteOldDatasetCache,
    loadDataset,
    withTimeLimit,
    type DatasetEnvironment,
    type DatasetName,
    type SavedDataset,
} from "./load-dataset";

const NAME = "30-days";
const MONDAY = "Mon, 21 Dec 2026 20:46:56 GMT";
const TUESDAY = "Tue, 22 Dec 2026 20:46:56 GMT";

function publishedDataset(version: string) {
    const champion = (key: string, opponent: string) => {
        const top = defaultChampionRoleData();
        top.matchup[0][opponent] = {
            championKey: opponent,
            games: 100,
            wins: 51.5,
        };
        return {
            id: key,
            key,
            name: key,
            i18n: {},
            statsByRole: {
                0: top,
                1: defaultChampionRoleData(),
                2: defaultChampionRoleData(),
                3: defaultChampionRoleData(),
                4: defaultChampionRoleData(),
            },
        };
    };
    return {
        version,
        date: "",
        championData: { "1": champion("1", "2"), "2": champion("2", "1") },
        itemData: {},
        runeData: {},
        runePathData: {},
        statShardData: {},
        summonerSpellData: {},
    } satisfies Dataset;
}

function savedDataset(
    version: string,
    overrides: Partial<SavedDataset> = {},
): SavedDataset {
    return {
        preparedVersion: PREPARED_VERSION,
        rankOffsetsFit: RANK_OFFSETS_FIT_VERSION,
        url: datasetUrl(NAME),
        lastModified: MONDAY,
        dataset: publishedDataset(version),
        ...overrides,
    };
}

function setup({
    saved,
    responses,
    name = NAME,
}: {
    saved?: SavedDataset;
    responses: (() => Response)[];
    name?: DatasetName;
}) {
    const state = {
        saved,
        saves: 0,
        parses: 0,
        requests: [] as string[],
        waits: [] as number[],
        shown: [] as Dataset[],
    };
    const environment = {
        store: {
            get: async () => state.saved,
            set: async (_name: DatasetName, value: SavedDataset) => {
                state.saves++;
                // Like IndexedDB: a copy, made before the caller goes on.
                state.saved = structuredClone(value);
            },
        },
        fetch: async (url: string) => {
            state.requests.push(url);
            const response = responses[state.requests.length - 1]!();
            const body = response.body;
            if (body) {
                const pipeThrough = body.pipeThrough.bind(body);
                body.pipeThrough = (...args) => {
                    state.parses++;
                    return pipeThrough(...args);
                };
            }
            return response;
        },
        wait: async (ms: number) => {
            state.waits.push(ms);
        },
    } satisfies DatasetEnvironment;
    const load = (showSaved = true) =>
        loadDataset({ name, showSaved }, environment, (dataset) => {
            state.shown.push(dataset);
        });
    return { state, environment, load };
}

const file = (version: string, lastModified?: string) => () =>
    new Response(JSON.stringify(publishedDataset(version)), {
        headers: lastModified ? { "last-modified": lastModified } : {},
    });
// A dataset with enough games and matchup cells for the rank-offset fit.
const fieldFile = (lastModified: string) => () =>
    new Response(JSON.stringify(syntheticField(7)), {
        headers: { "last-modified": lastModified },
    });
const offline = () => {
    throw new TypeError("Failed to fetch");
};
const serverError = () => new Response("", { status: 503 });

describe("loadDataset", () => {
    let error: ReturnType<typeof spyOn>;
    beforeEach(() => {
        error = spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => {
        error.mockRestore();
    });

    test("a first load downloads, packs, saves and shows the dataset", async () => {
        const { state, load } = setup({ responses: [file("new", MONDAY)] });

        expect(await load()).toBe(true);

        expect(state.requests).toEqual([datasetUrl(NAME)]);
        expect(state.shown.map((d) => d.version)).toEqual(["new"]);
        expect(state.saved).toMatchObject({
            preparedVersion: PREPARED_VERSION,
            rankOffsetsFit: RANK_OFFSETS_FIT_VERSION,
            url: datasetUrl(NAME),
            lastModified: MONDAY,
        });
        for (const dataset of [state.shown[0]!, state.saved!.dataset]) {
            expect(dataset.pairs).toBeDefined();
            expect(getStats(dataset, "1", 0, "matchup", 0, "2")).toEqual({
                games: 100,
                wins: 51.5,
            });
        }
    });

    test("the 30-days dataset is shown and saved with its rank offsets", async () => {
        const { state, load } = setup({ responses: [fieldFile(MONDAY)] });

        expect(await load()).toBe(true);

        // Fitted on the published form, before the pairs are packed.
        const expected = fitRankOffsets(syntheticField(7));
        expect(expected).toBeDefined();
        expect(state.shown).toHaveLength(1);
        for (const dataset of [state.shown[0]!, state.saved!.dataset]) {
            expect(dataset.pairs).toBeDefined();
            expect(dataset.rankOffsets).toEqual(expected);
        }

        // The saved copy brings them back without a download or a new fit.
        const second = setup({
            saved: state.saved,
            responses: [fieldFile(MONDAY)],
        });
        expect(await second.load()).toBe(true);
        expect(second.state.parses).toBe(0);
        expect(second.state.shown[0]!.rankOffsets).toEqual(expected);
    });

    test("the current-patch dataset gets no rank offsets", async () => {
        const { state, load } = setup({
            name: "current-patch",
            responses: [fieldFile(MONDAY)],
        });

        expect(await load()).toBe(true);
        expect(state.shown).toHaveLength(1);
        expect(state.shown[0]!.rankOffsets).toBeUndefined();
        expect(state.saved!.dataset.rankOffsets).toBeUndefined();
    });

    test("a dataset the fit finds nothing in is loaded without offsets", async () => {
        const { state, load } = setup({ responses: [file("new", MONDAY)] });

        expect(await load()).toBe(true);
        expect(state.shown[0]!.rankOffsets).toBeUndefined();
        expect(state.shown[0]!.pairs).toBeDefined();
    });

    test("an unchanged Last-Modified does not parse the file again", async () => {
        const { state, load } = setup({ responses: [file("a", MONDAY)] });
        await load();
        expect(state.parses).toBe(1);

        const second = setup({
            saved: state.saved,
            responses: [file("a", MONDAY)],
        });
        expect(await second.load()).toBe(true);
        expect(second.state.requests).toHaveLength(1);
        expect(second.state.parses).toBe(0);
        expect(second.state.saves).toBe(0);
        expect(second.state.shown).toHaveLength(1);
        expect(second.state.shown[0]!.pairs).toBeDefined();
    });

    test("a changed file replaces the saved copy that was shown first", async () => {
        const { state, load } = setup({
            saved: savedDataset("old"),
            responses: [file("new", TUESDAY)],
        });

        expect(await load()).toBe(true);

        expect(state.shown.map((d) => d.version)).toEqual(["old", "new"]);
        expect(state.saved!.dataset.version).toBe("new");
        expect(state.saved!.lastModified).toBe(TUESDAY);
    });

    test("a server without Last-Modified always gets a full load", async () => {
        const { state, load } = setup({
            saved: savedDataset("old", { lastModified: null }),
            responses: [file("new")],
        });

        expect(await load()).toBe(true);
        expect(state.shown.map((d) => d.version)).toEqual(["old", "new"]);
    });

    test("a check for changes does not show the saved copy again", async () => {
        const { state, load } = setup({
            saved: savedDataset("old"),
            responses: [file("old", MONDAY)],
        });

        expect(await load(false)).toBe(true);
        expect(state.shown).toEqual([]);
        expect(state.parses).toBe(0);
    });

    test("a failed download with a saved copy keeps the copy", async () => {
        const { state, load } = setup({
            saved: savedDataset("old"),
            responses: [offline, serverError, offline, serverError],
        });

        expect(await load()).toBe(false);

        expect(state.shown.map((d) => d.version)).toEqual(["old"]);
        expect(state.saved!.dataset.version).toBe("old");
        expect(state.saves).toBe(0);
    });

    test("a failed download without a saved copy reports the failure", async () => {
        const { state, load } = setup({
            responses: [offline, offline, offline, serverError],
        });

        expect(await load()).toBe(false);
        expect(state.shown).toEqual([]);
        expect(state.waits).toEqual([1000, 2000, 4000]);
    });

    test("a download that works on a later try is used", async () => {
        const { state, load } = setup({
            responses: [offline, () => new Response("{"), file("new", MONDAY)],
        });

        expect(await load()).toBe(true);
        expect(state.shown.map((d) => d.version)).toEqual(["new"]);
    });

    describe("a download that receives nothing", () => {
        // Like fetch: the signal ends the request, and the body that is being
        // read. `silences` are the waits before each part of the file.
        const respondSlowly =
            (silences: (number | "never")[]) => (signal: AbortSignal) => {
                const text = JSON.stringify(publishedDataset("slow"));
                const size = Math.ceil(text.length / silences.length);
                const parts = silences.map((silence, i) => ({
                    silence,
                    bytes: new TextEncoder().encode(
                        text.slice(i * size, (i + 1) * size),
                    ),
                }));
                return new Response(
                    new ReadableStream({
                        start: (stream) =>
                            signal.addEventListener("abort", () =>
                                stream.error(signal.reason),
                            ),
                        pull: async (stream) => {
                            const part = parts.shift();
                            if (!part) return stream.close();
                            if (part.silence === "never")
                                return new Promise(() => {});
                            await Bun.sleep(part.silence);
                            if (!signal.aborted) stream.enqueue(part.bytes);
                        },
                    }),
                );
            };
        const neverAnswers = (signal: AbortSignal) =>
            new Promise<Response>((_, reject) =>
                signal.addEventListener("abort", () => reject(signal.reason)),
            );

        function setupStalling(
            answers: ((signal: AbortSignal) => Response | Promise<Response>)[],
            stallMs: number,
            saved?: SavedDataset,
        ) {
            const { state, environment, load } = setup({
                saved,
                responses: [],
            });
            const reasons: string[] = [];
            Object.assign(environment, {
                stallMs,
                fetch: async (url: string, signal: AbortSignal) => {
                    state.requests.push(url);
                    signal.addEventListener("abort", () =>
                        reasons.push(signal.reason.message),
                    );
                    return answers[state.requests.length - 1]!(signal);
                },
            });
            return { state, load, reasons };
        }
        const givenUp = (ms: number) =>
            `Received nothing from ${datasetUrl(NAME)} for ${ms} ms`;

        test("is given up and tried again", async () => {
            const { state, load, reasons } = setupStalling(
                [neverAnswers, respondSlowly([0, "never"]), file("new")],
                10,
            );

            expect(await load()).toBe(true);
            expect(reasons).toEqual([givenUp(10), givenUp(10)]);
            expect(state.waits).toEqual([1000, 2000]);
            expect(state.shown.map((d) => d.version)).toEqual(["new"]);
        });

        test("is reported as failed after the last try", async () => {
            const { state, load, reasons } = setupStalling(
                Array(4).fill(neverAnswers),
                5,
                savedDataset("old"),
            );

            expect(await load()).toBe(false);
            expect(reasons).toEqual(Array(4).fill(givenUp(5)));
            expect(state.shown.map((d) => d.version)).toEqual(["old"]);
        });

        test("is told from one that is only slow", async () => {
            const { state, load, reasons } = setupStalling(
                [respondSlowly(Array(8).fill(20))],
                100,
            );

            expect(await load()).toBe(true);
            expect(reasons).toEqual([]);
            expect(state.requests).toHaveLength(1);
            expect(state.shown.map((d) => d.version)).toEqual(["slow"]);
        });
    });

    test("copies prepared in another way or from another URL are not used", async () => {
        for (const overrides of [
            { preparedVersion: PREPARED_VERSION - 1 },
            { rankOffsetsFit: RANK_OFFSETS_FIT_VERSION - 1 },
            { url: "https://example.com/datasets/v4/30-days.json" },
        ]) {
            const { state, load } = setup({
                saved: savedDataset("old", overrides),
                responses: [file("new", MONDAY)],
            });

            expect(await load()).toBe(true);
            expect(state.shown.map((d) => d.version)).toEqual(["new"]);
            expect(state.saved!.dataset.version).toBe("new");
        }
    });

    test("an unusable store does not stop the load", async () => {
        const { state, environment, load } = setup({
            responses: [file("new", MONDAY)],
        });
        environment.store.get = async () => {
            throw new Error("blocked");
        };
        environment.store.set = async () => {
            throw new Error("quota exceeded");
        };

        expect(await load()).toBe(true);
        expect(state.shown.map((d) => d.version)).toEqual(["new"]);
    });
});

// It runs before the app is rendered, so a throw here means a blank page.
test("deleting the old cache does not fail without IndexedDB", async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");
    try {
        for (const indexedDB of [
            undefined,
            {
                open: () => {
                    throw new Error("access denied");
                },
            },
        ]) {
            Object.defineProperty(globalThis, "indexedDB", {
                value: indexedDB,
                configurable: true,
            });
            expect(await deleteOldDatasetCache()).toBeUndefined();
        }
    } finally {
        if (original) Object.defineProperty(globalThis, "indexedDB", original);
        else delete (globalThis as { indexedDB?: unknown }).indexedDB;
    }
});

describe("withTimeLimit", () => {
    test("passes on what the promise does in time", async () => {
        expect(await withTimeLimit(Promise.resolve("saved"), 1000)).toBe(
            "saved",
        );
        await expect(
            withTimeLimit(Promise.reject(new Error("quota exceeded")), 1000),
        ).rejects.toThrow("quota exceeded");
    });

    test("rejects when the promise never settles", async () => {
        await expect(withTimeLimit(new Promise(() => {}), 5)).rejects.toThrow(
            "No answer within 5 ms",
        );
    });
});

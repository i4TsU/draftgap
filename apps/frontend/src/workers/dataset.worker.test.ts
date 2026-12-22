/// <reference types="bun" />
import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { defaultChampionRoleData } from "@draftgap/core/src/models/dataset/ChampionRoleData";
import type { DatasetWorkerMessage } from "./dataset.worker";
import type { DatasetLoadRequest } from "./load-dataset";

// Runs the worker module on this thread, with the globals it uses replaced.
// There is no IndexedDB here, so this also covers a browser without it.
type WorkerGlobals = {
    onmessage: ((event: { data: DatasetLoadRequest }) => Promise<void>) | null;
    postMessage: (message: DatasetWorkerMessage, transfer: unknown[]) => void;
    fetch: (url: string) => Promise<Response>;
};
const globals = globalThis as unknown as WorkerGlobals;
const original = { postMessage: globals.postMessage, fetch: globals.fetch };

let posted: { message: DatasetWorkerMessage; transfer: unknown[] }[];
let error: ReturnType<typeof spyOn>;

beforeEach(() => {
    posted = [];
    globals.postMessage = (message, transfer) => {
        posted.push({ message, transfer });
    };
    error = spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
    Object.assign(globals, original, { onmessage: null });
    error.mockRestore();
});

async function runWorker(file: unknown) {
    globals.fetch = async () => new Response(JSON.stringify(file));
    // The query makes each test run the module again.
    await import(`./dataset.worker.ts?run=${Math.random()}`);
    await globals.onmessage!({ data: { name: "30-days", showSaved: true } });
    return posted.map(({ message }) => message.type);
}

test("the pair table is transferred, not copied", async () => {
    const top = defaultChampionRoleData();
    top.matchup[0]["2"] = { championKey: "2", games: 100, wins: 51.5 };
    const championData = { "1": { key: "1", statsByRole: { 0: top } } };

    expect(await runWorker({ championData })).toEqual([
        "started",
        "dataset",
        "done",
    ]);
    const { message, transfer } = posted[1]!;
    if (message.type !== "dataset") throw new Error("not a dataset");
    const { games, wins } = message.dataset.pairs!;
    expect(transfer).toEqual([games.buffer, wins.buffer]);
    expect(transfer[0]).toBe(games.buffer);
    expect(posted[2]!.message).toEqual({ type: "done", succeeded: true });
});

test("a file that is no dataset is reported, not left unanswered", async () => {
    expect(await runWorker({})).toEqual(["started", "broken"]);
});

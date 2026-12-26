/// <reference types="bun" />
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type { DatasetWorkerMessage } from "./dataset.worker";
import type { DatasetLoadRequest } from "./load-dataset";
import { createLoadRunner, startDatasetLoad } from "./start-dataset-load";

const request: DatasetLoadRequest = { name: "30-days", showSaved: true };
const dataset = (version: string) => ({ version }) as Dataset;

class FakeWorker {
    onmessage: Worker["onmessage"] = null;
    onmessageerror: Worker["onmessageerror"] = null;
    onerror: Worker["onerror"] = null;
    requests: DatasetLoadRequest[] = [];
    terminated = false;

    postMessage(request: DatasetLoadRequest) {
        this.requests.push(request);
    }
    terminate() {
        this.terminated = true;
    }
    send(data: DatasetWorkerMessage) {
        this.onmessage!.call(
            this as unknown as Worker,
            new MessageEvent("message", { data }),
        );
    }
    fail(message = "") {
        this.onerror!.call(
            this as unknown as Worker,
            {
                message,
            } as ErrorEvent,
        );
    }
}

function start({
    createWorker,
    hereSucceeds = true,
    startTimeoutMs,
}: {
    createWorker?: () => FakeWorker;
    hereSucceeds?: boolean | Error;
    startTimeoutMs?: number;
} = {}) {
    const worker = new FakeWorker();
    const shown: string[] = [];
    const done: boolean[] = [];
    const loadedHere: DatasetLoadRequest[] = [];
    let onAllDone = () => {};
    const finished = new Promise<void>((resolve) => (onAllDone = resolve));
    const stop = startDatasetLoad(request, {
        createWorker: createWorker ?? (() => worker),
        loadHere: async (request, onDataset) => {
            loadedHere.push(request);
            if (hereSucceeds instanceof Error) throw hereSucceeds;
            if (hereSucceeds) onDataset(dataset("here"));
            return hereSucceeds;
        },
        onDataset: ({ version }) => shown.push(version),
        onDone: (succeeded) => {
            done.push(succeeded);
            onAllDone();
        },
        startTimeoutMs,
    });
    return { worker, shown, done, loadedHere, finished, stop };
}

describe("startDatasetLoad", () => {
    let warn: ReturnType<typeof spyOn>;
    let error: ReturnType<typeof spyOn>;
    beforeEach(() => {
        warn = spyOn(console, "warn").mockImplementation(() => {});
        error = spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => {
        warn.mockRestore();
        error.mockRestore();
    });

    test("a working worker does all the work", () => {
        const { worker, shown, done, loadedHere } = start();

        expect(worker.requests).toEqual([request]);
        worker.send({ type: "started" });
        worker.send({ type: "dataset", dataset: dataset("saved") });
        worker.send({ type: "dataset", dataset: dataset("new") });
        worker.send({ type: "done", succeeded: true });

        expect(shown).toEqual(["saved", "new"]);
        expect(done).toEqual([true]);
        expect(worker.terminated).toBe(true);
        expect(loadedHere).toEqual([]);
    });

    test("a failed download in the worker is not tried again here", () => {
        const { worker, done, loadedHere } = start();

        worker.send({ type: "started" });
        worker.send({ type: "done", succeeded: false });

        expect(done).toEqual([false]);
        expect(loadedHere).toEqual([]);
    });

    test("loads here when a worker cannot be constructed", async () => {
        const { shown, done, loadedHere, finished } = start({
            createWorker: () => {
                throw new TypeError("module workers are not supported");
            },
        });
        await finished;

        expect(loadedHere).toEqual([request]);
        expect(shown).toEqual(["here"]);
        expect(done).toEqual([true]);
    });

    test("loads here, once, when the worker script fails", async () => {
        const { worker, shown, done, loadedHere, finished } = start();
        worker.fail();
        worker.fail("again");
        await finished;

        expect(worker.terminated).toBe(true);
        expect(loadedHere).toEqual([request]);
        expect(shown).toEqual(["here"]);
        expect(done).toEqual([true]);
    });

    test("loads here when the worker never starts", async () => {
        const { worker, shown, loadedHere, finished } = start({
            startTimeoutMs: 5,
        });
        await finished;

        expect(worker.terminated).toBe(true);
        expect(loadedHere).toHaveLength(1);
        expect(shown).toEqual(["here"]);
    });

    test("a slow worker that has started is left alone", async () => {
        const { worker, loadedHere } = start({ startTimeoutMs: 5 });
        worker.send({ type: "started" });
        await Bun.sleep(20);

        expect(worker.terminated).toBe(false);
        expect(loadedHere).toEqual([]);
    });

    test("the saved copy is not shown twice when the worker breaks later", async () => {
        const { worker, shown, loadedHere, finished } = start();
        worker.send({ type: "started" });
        worker.send({ type: "dataset", dataset: dataset("saved") });
        worker.send({ type: "broken", reason: "out of memory" });
        await finished;

        expect(loadedHere).toEqual([{ ...request, showSaved: false }]);
        expect(shown).toEqual(["saved", "here"]);
    });

    test("reports a failure when loading here fails too", async () => {
        for (const hereSucceeds of [false, new Error("broken")]) {
            const { worker, done, finished } = start({ hereSucceeds });
            worker.fail("no workers");
            await finished;
            expect(done).toEqual([false]);
        }
    });

    test("a stopped load reports nothing more", async () => {
        const { worker, shown, done, stop } = start();
        worker.send({ type: "started" });
        stop();
        worker.send({ type: "dataset", dataset: dataset("late") });
        worker.fail("late");
        await Bun.sleep(1);

        expect(worker.terminated).toBe(true);
        expect(shown).toEqual([]);
        expect(done).toEqual([]);
    });
});

describe("createLoadRunner", () => {
    function run() {
        const loads: {
            done: (succeeded: boolean) => void;
            stopped: boolean;
        }[] = [];
        const results: boolean[] = [];
        const runner = createLoadRunner(
            (done) => {
                const load = { done, stopped: false };
                loads.push(load);
                return () => {
                    load.stopped = true;
                };
            },
            (succeeded) => results.push(succeeded),
        );
        return { loads, results, ...runner };
    }

    test("runs one load at a time", () => {
        const { loads, results, request } = run();
        request();
        request();
        expect(loads).toHaveLength(1);

        loads[0]!.done(true);
        expect(results).toEqual([true]);

        // The network returns after the load: check the server again.
        request();
        expect(loads).toHaveLength(2);
    });

    test("a network that returned during a failed load gets one more load", () => {
        const { loads, results, request } = run();
        request();
        request();
        request();

        loads[0]!.done(false);
        expect(loads).toHaveLength(2);
        // Still loading, so the app shows no error in between.
        expect(results).toEqual([]);

        loads[1]!.done(false);
        expect(loads).toHaveLength(2);
        expect(results).toEqual([false]);
    });

    test("a load that worked is not repeated", () => {
        const { loads, results, request } = run();
        request();
        request();
        loads[0]!.done(true);

        expect(loads).toHaveLength(1);
        expect(results).toEqual([true]);
        request();
        loads[1]!.done(false);
        expect(loads).toHaveLength(2);
    });

    test("stops the load that is running", () => {
        const { loads, request, stop } = run();
        request();
        loads[0]!.done(false);
        request();
        stop();
        expect(loads.map(({ stopped }) => stopped)).toEqual([false, true]);
    });
});

import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type { DatasetWorkerMessage } from "./dataset.worker";
import type { DatasetLoadRequest } from "./load-dataset";

type DatasetWorker = Pick<
    Worker,
    "onmessage" | "onmessageerror" | "onerror" | "postMessage" | "terminate"
>;

type Options = {
    createWorker: () => DatasetWorker;
    /** Loads on the calling thread; resolves to whether the download worked. */
    loadHere: (
        request: DatasetLoadRequest,
        onDataset: (dataset: Dataset) => void,
    ) => Promise<boolean>;
    onDataset: (dataset: Dataset) => void;
    onDone: (succeeded: boolean) => void;
    startTimeoutMs?: number;
};

const WORKER_START_TIMEOUT_MS = 10_000;

/**
 * Loads a dataset in a worker, or on the calling thread when the worker cannot
 * be created, does not start, or breaks. That blocks the page for a few seconds,
 * but the app still works. Returns a function that stops the load.
 */
export function startDatasetLoad(
    request: DatasetLoadRequest,
    {
        createWorker,
        loadHere,
        onDataset,
        onDone,
        startTimeoutMs = WORKER_START_TIMEOUT_MS,
    }: Options,
) {
    let worker: DatasetWorker | undefined;
    let startTimer: ReturnType<typeof setTimeout> | undefined;
    let usesWorker = true;
    let stopped = false;
    let hasDataset = false;

    const closeWorker = () => {
        usesWorker = false;
        clearTimeout(startTimer);
        worker?.terminate();
    };
    const deliver = (dataset: Dataset) => {
        if (stopped) return;
        hasDataset = true;
        onDataset(dataset);
    };
    const finish = (succeeded: boolean) => {
        if (stopped) return;
        stopped = true;
        onDone(succeeded);
    };
    const fallBack = (reason: unknown) => {
        if (!usesWorker) return;
        closeWorker();
        console.warn(
            `Loading dataset ${request.name} without a worker`,
            reason,
        );
        loadHere(
            { ...request, showSaved: request.showSaved && !hasDataset },
            deliver,
        ).then(finish, (error) => {
            console.error(`Could not load dataset ${request.name}`, error);
            finish(false);
        });
    };

    try {
        worker = createWorker();
        worker.onmessage = (event: MessageEvent<DatasetWorkerMessage>) => {
            if (!usesWorker) return;
            clearTimeout(startTimer);
            const message = event.data;
            if (message.type === "dataset") {
                deliver(message.dataset);
            } else if (message.type === "broken") {
                fallBack(message.reason);
            } else if (message.type === "done") {
                closeWorker();
                finish(message.succeeded);
            }
        };
        // Has no message when the worker script itself could not be loaded.
        worker.onerror = (event) =>
            fallBack(event.message || "the worker failed to load");
        worker.onmessageerror = () => fallBack("unreadable worker message");
        startTimer = setTimeout(
            () => fallBack("the worker did not start"),
            startTimeoutMs,
        );
        worker.postMessage(request);
    } catch (error) {
        fallBack(error);
    }

    return () => {
        stopped = true;
        closeWorker();
    };
}

/**
 * Keeps one load running at a time. Call `request` for a load now, and again
 * when the network connection returns. A request that comes during a load is
 * remembered: that load may have used up its tries while there was no network
 * yet, so if it fails, one more follows. `start` gets a function to call when
 * its load is done, and returns one that stops it.
 */
export function createLoadRunner(
    start: (onDone: (succeeded: boolean) => void) => () => void,
    onDone: (succeeded: boolean) => void,
) {
    let stopLoad: (() => void) | undefined;
    let requestedAgain = false;

    const request = () => {
        if (stopLoad) {
            requestedAgain = true;
            return;
        }
        requestedAgain = false;
        stopLoad = start((succeeded) => {
            stopLoad = undefined;
            if (!succeeded && requestedAgain) request();
            else onDone(succeeded);
        });
    };

    return { request, stop: () => stopLoad?.() };
}

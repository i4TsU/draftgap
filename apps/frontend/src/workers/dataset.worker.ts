/// <reference lib="webworker" />
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import {
    browserDatasetEnvironment,
    loadDataset,
    type DatasetLoadRequest,
} from "./load-dataset";

export type DatasetWorkerMessage =
    | { type: "started" }
    | { type: "dataset"; dataset: Dataset }
    | { type: "done"; succeeded: boolean }
    // Something other than the download went wrong.
    | { type: "broken"; reason: string };

const scope = self as unknown as DedicatedWorkerGlobalScope;

function post(message: DatasetWorkerMessage, transfer: Transferable[] = []) {
    scope.postMessage(message, transfer);
}

scope.onmessage = async (event: MessageEvent<DatasetLoadRequest>) => {
    post({ type: "started" });
    try {
        const succeeded = await loadDataset(
            event.data,
            browserDatasetEnvironment(),
            (dataset) => {
                const { pairs } = dataset;
                post(
                    { type: "dataset", dataset },
                    pairs ? [pairs.games.buffer, pairs.wins.buffer] : [],
                );
            },
        );
        post({ type: "done", succeeded });
    } catch (error) {
        // An error in an async handler does not reach worker.onerror.
        post({ type: "broken", reason: String(error) });
    }
};

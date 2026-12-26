import {
    DATASET_VERSION,
    type Dataset,
} from "@draftgap/core/src/models/dataset/Dataset";
import { packPairStats } from "@draftgap/core/src/models/dataset/PackedPairStats";
import {
    RANK_OFFSETS_FIT_VERSION,
    fitRankOffsets,
    withRankOffsets,
} from "@draftgap/core/src/draft/rank-offsets";
import { createStore, del, get, set } from "idb-keyval";

export type DatasetName = "30-days" | "current-patch";

export type DatasetLoadRequest = {
    name: DatasetName;
    /** Send the saved copy first. False when the app already has a dataset. */
    showSaved: boolean;
};

export type SavedDataset = {
    preparedVersion: number;
    /** RANK_OFFSETS_FIT_VERSION of the fit the copy was prepared with. */
    rankOffsetsFit: number;
    url: string;
    lastModified: string | null;
    dataset: Dataset;
};

export type DatasetEnvironment = {
    store: {
        get: (name: DatasetName) => Promise<SavedDataset | undefined>;
        set: (name: DatasetName, saved: SavedDataset) => Promise<void>;
    };
    fetch: (url: string, signal: AbortSignal) => Promise<Response>;
    wait: (ms: number) => Promise<void>;
    stallMs?: number;
};

/**
 * Increase this when the preparation in `loadDataset` changes. Saved copies are
 * stored prepared, and an unchanged file on the server is not prepared again,
 * so without it the app would keep using copies made the old way.
 */
export const PREPARED_VERSION = 2;

// Same as the defaults of the query library, which used to load the datasets.
const MAX_RETRIES = 3;
const retryDelay = (retry: number) => 1000 * 2 ** retry;

// Far longer than a read or save takes (well under a second), so it only ends
// those that never answer.
const STORE_TIMEOUT_MS = 10_000;

// How long a download may go without receiving anything. It limits the silence,
// not the whole download, which may take minutes on a slow connection.
const DOWNLOAD_STALL_MS = 15_000;

export const datasetUrl = (name: DatasetName) =>
    `https://bucket.draftgap.com/datasets/v${DATASET_VERSION}/${name}.json`;

/** Returns undefined when the file still is the one from `savedLastModified`. */
async function download(
    url: string,
    savedLastModified: string | null | undefined,
    environment: DatasetEnvironment,
) {
    const { stallMs = DOWNLOAD_STALL_MS } = environment;
    const controller = new AbortController();
    let stallTimer: ReturnType<typeof setTimeout> | undefined;
    const received = () => {
        clearTimeout(stallTimer);
        stallTimer = setTimeout(
            () =>
                controller.abort(
                    new Error(`Received nothing from ${url} for ${stallMs} ms`),
                ),
            stallMs,
        );
    };

    received();
    try {
        const response = await environment.fetch(url, controller.signal);
        if (!response.ok) {
            throw new Error(`Failed to fetch ${url}: ${response.status}`);
        }
        const lastModified = response.headers.get("last-modified");
        if (lastModified !== null && lastModified === savedLastModified) {
            await response.body?.cancel();
            return undefined;
        }
        received();
        const body = response.body!.pipeThrough(
            new TransformStream<Uint8Array, Uint8Array>({
                transform(chunk, stream) {
                    received();
                    stream.enqueue(chunk);
                },
            }),
        );
        const dataset = (await new Response(body).json()) as Dataset;
        return { lastModified, dataset };
    } finally {
        clearTimeout(stallTimer);
    }
}

/**
 * Passes the saved copy of a dataset to `onDataset`, then downloads the file and
 * passes that on too, unless it did not change since the copy was saved.
 *
 * This runs in dataset.worker.ts, or on the main thread when the worker does not
 * work. `onDataset` may transfer the buffers of the dataset it is given.
 * Resolves to false when the download failed; a saved copy stays in use then.
 */
export async function loadDataset(
    { name, showSaved }: DatasetLoadRequest,
    environment: DatasetEnvironment,
    onDataset: (dataset: Dataset) => void,
) {
    const url = datasetUrl(name);
    const found = await environment.store.get(name).catch((error) => {
        console.error(`Could not read the saved dataset ${name}`, error);
        return undefined;
    });
    // A copy prepared by another version of the rank-offset fit is prepared
    // again, like one prepared the old way.
    const saved =
        found?.url === url &&
        found.preparedVersion === PREPARED_VERSION &&
        found.rankOffsetsFit === RANK_OFFSETS_FIT_VERSION
            ? found
            : undefined;
    const savedLastModified = saved?.lastModified;
    if (saved && showSaved) onDataset(saved.dataset);

    let downloaded: Awaited<ReturnType<typeof download>>;
    for (let retry = 0; ; retry++) {
        try {
            downloaded = await download(url, savedLastModified, environment);
            break;
        } catch (error) {
            if (retry === MAX_RETRIES) {
                console.error(`Could not load dataset ${name}`, error);
                return false;
            }
            await environment.wait(retryDelay(retry));
        }
    }
    if (!downloaded) return true;

    // This is the only place where a dataset is prepared for the app. Values
    // derived from a whole dataset belong here, before packing: compute them
    // with a pure function from packages/core that returns plain data, attach
    // the result to the dataset, and increase PREPARED_VERSION.
    //
    // The draft analysis reads matchups from the 30-days dataset and corrects
    // them with its rank offsets (rank-offsets.ts). They are fitted here, so
    // that the dataset never reaches the app without them and a suggestion
    // list is not shown uncorrected first. The fit finds nothing to fit on the
    // current-patch dataset, which has no matchup tables, and is skipped there.
    const offsets =
        name === "30-days" ? fitRankOffsets(downloaded.dataset) : undefined;
    const dataset = packPairStats(withRankOffsets(downloaded.dataset, offsets));

    // Save first: afterwards the buffers may belong to another thread.
    await environment.store
        .set(name, {
            preparedVersion: PREPARED_VERSION,
            rankOffsetsFit: RANK_OFFSETS_FIT_VERSION,
            url,
            lastModified: downloaded.lastModified,
            dataset,
        })
        .catch((error) => {
            console.error(`Could not save dataset ${name}`, error);
        });
    onDataset(dataset);
    return true;
}

/** Rejects when `promise` has not settled after `ms`. */
export function withTimeLimit<T>(promise: Promise<T>, ms: number) {
    let timer: ReturnType<typeof setTimeout>;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(
            () => reject(new Error(`No answer within ${ms} ms`)),
            ms,
        );
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export function browserDatasetEnvironment(): DatasetEnvironment {
    // IndexedDB instead of localStorage, the datasets are too large for it.
    const store = createStore("draftgap-datasets", "datasets");
    return {
        store: {
            // Async, so that a browser without IndexedDB rejects, not throws.
            // With a time limit, because a database can also fail by never
            // answering, and the app has no dataset until both are done.
            get: async (name) =>
                withTimeLimit(get<SavedDataset>(name, store), STORE_TIMEOUT_MS),
            set: async (name, saved) =>
                withTimeLimit(set(name, saved, store), STORE_TIMEOUT_MS),
        },
        fetch: (url, signal) => fetch(url, { signal }),
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    };
}

/**
 * Earlier versions saved the datasets in the default store, as part of the query
 * cache. They have their own store now, so free the space.
 *
 * Async and never rejecting, because it runs before the app is rendered:
 * without IndexedDB `del` throws at once, and the page would stay blank.
 */
export async function deleteOldDatasetCache() {
    try {
        await del("query-cache");
    } catch {
        // Nothing to free, or no IndexedDB.
    }
}

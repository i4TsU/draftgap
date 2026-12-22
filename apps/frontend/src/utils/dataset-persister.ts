import type {
    PersistedClient,
    Persister,
} from "@tanstack/solid-query-persist-client";

const CACHE_KEY = "query-cache";

type PersisterStore = {
    get: (key: string) => Promise<PersistedClient | undefined>;
    set: (key: string, client: PersistedClient) => Promise<void>;
    del: (key: string) => Promise<void>;
};

// Changes exactly when one of the persisted queries has new data.
const stampOf = (client: PersistedClient) =>
    client.clientState.queries
        .map((query) => `${query.queryHash}:${query.state.dataUpdatedAt}`)
        .join("|");

/**
 * Saves the persisted queries (the datasets) only when their data changed.
 *
 * The query library calls `persistClient` on every query cache event, including
 * those of the build and LoLMix queries. Copying the datasets into the store
 * blocks the main thread for 0.6-1 s, so saving unchanged data each time froze
 * the app for many seconds when a view started several queries.
 *
 * The saved `timestamp` is therefore the time of the last save, not of the last
 * query cache event.
 */
export function createDatasetPersister(store: PersisterStore) {
    let savedStamp: string | undefined;

    return {
        persistClient: async (client) => {
            const stamp = stampOf(client);
            if (stamp === savedStamp) return;
            // Set before the write finishes, so events during it do not start
            // another one.
            savedStamp = stamp;
            try {
                await store.set(CACHE_KEY, client);
            } catch (error) {
                // Let the next event try again, unless newer data was saved.
                if (savedStamp === stamp) savedStamp = undefined;
                console.error("Could not save the dataset cache", error);
            }
        },
        restoreClient: async () => {
            const client = await store.get(CACHE_KEY);
            if (client) savedStamp = stampOf(client);
            return client;
        },
        removeClient: async () => {
            savedStamp = undefined;
            await store.del(CACHE_KEY);
        },
    } satisfies Persister;
}

/// <reference types="bun" />
import { describe, expect, spyOn, test } from "bun:test";
import type { PersistedClient } from "@tanstack/solid-query-persist-client";
import { createDatasetPersister } from "./dataset-persister";

function client(...dataUpdatedAt: number[]) {
    return {
        timestamp: 1,
        buster: "",
        clientState: {
            mutations: [],
            queries: dataUpdatedAt.map((updatedAt, i) => ({
                queryKey: ["dataset", i],
                queryHash: `["dataset",${i}]`,
                state: { status: "success", dataUpdatedAt: updatedAt },
            })),
        },
    } as unknown as PersistedClient;
}

function memoryStore(saved?: PersistedClient) {
    const store = {
        saved,
        writes: 0,
        failNextWrite: false,
        get: async () => store.saved,
        set: async (_key: string, value: PersistedClient) => {
            store.writes++;
            if (store.failNextWrite) {
                store.failNextWrite = false;
                throw new Error("quota exceeded");
            }
            store.saved = value;
        },
        del: async () => {
            store.saved = undefined;
        },
    };
    return store;
}

describe("createDatasetPersister", () => {
    test("repeated calls with unchanged data write once", async () => {
        const store = memoryStore();
        const persister = createDatasetPersister(store);

        // Not awaited one by one: the library does not wait for a save either.
        await Promise.all(
            Array.from({ length: 20 }, () =>
                persister.persistClient(client(100, 200)),
            ),
        );
        await persister.persistClient(client(100, 200));

        expect(store.writes).toBe(1);
    });

    test("new data writes again", async () => {
        const store = memoryStore();
        const persister = createDatasetPersister(store);

        await persister.persistClient(client(100));
        await persister.persistClient(client(100, 200));
        await persister.persistClient(client(100, 300));

        expect(store.writes).toBe(3);
        expect(store.saved).toEqual(client(100, 300));
    });

    test("a failed write is retried on the next call", async () => {
        const error = spyOn(console, "error").mockImplementation(() => {});
        try {
            const store = memoryStore();
            const persister = createDatasetPersister(store);

            store.failNextWrite = true;
            await persister.persistClient(client(100));
            expect(store.saved).toBeUndefined();
            expect(error).toHaveBeenCalledTimes(1);

            await persister.persistClient(client(100));
            await persister.persistClient(client(100));
            expect(store.writes).toBe(2);
            expect(store.saved).toEqual(client(100));
        } finally {
            error.mockRestore();
        }
    });

    test("restoring and then persisting the same data writes nothing", async () => {
        const store = memoryStore(client(100, 200));
        const persister = createDatasetPersister(store);

        expect(await persister.restoreClient()).toEqual(client(100, 200));
        await persister.persistClient(client(100, 200));
        expect(store.writes).toBe(0);

        await persister.persistClient(client(100, 300));
        expect(store.writes).toBe(1);
    });

    test("data is saved again after the saved copy was removed", async () => {
        const store = memoryStore(client(100));
        const persister = createDatasetPersister(store);

        await persister.restoreClient();
        await persister.removeClient();
        expect(store.saved).toBeUndefined();

        await persister.persistClient(client(100));
        expect(store.saved).toEqual(client(100));
    });
});

import {
    JSXElement,
    createContext,
    createEffect,
    createSignal,
    onCleanup,
    untrack,
    useContext,
} from "solid-js";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import {
    browserDatasetEnvironment,
    loadDataset,
    type DatasetName,
} from "../workers/load-dataset";
import {
    createLoadRunner,
    startDatasetLoad,
} from "../workers/start-dataset-load";

function createDatasetLoader(name: DatasetName) {
    const [dataset, setDataset] = createSignal<Dataset>();
    const [hasFailed, setHasFailed] = createSignal(false);

    // The saved copy is shown immediately and checked against the server in the
    // background, on every app load and when the network connection returns.
    const { request: load, stop } = createLoadRunner(
        (onDone) => {
            setHasFailed(false);
            return startDatasetLoad(
                { name, showSaved: dataset() === undefined },
                {
                    createWorker: () =>
                        new Worker(
                            new URL(
                                "../workers/dataset.worker.ts",
                                import.meta.url,
                            ),
                            { type: "module" },
                        ),
                    loadHere: (request, onDataset) =>
                        loadDataset(
                            request,
                            browserDatasetEnvironment(),
                            onDataset,
                        ),
                    onDataset: (dataset) => setDataset(() => dataset),
                    onDone,
                },
            );
        },
        (succeeded) => setHasFailed(!succeeded),
    );

    untrack(load);
    window.addEventListener("online", load);
    onCleanup(() => {
        window.removeEventListener("online", load);
        stop();
    });

    return {
        dataset,
        isError: () => hasFailed() && dataset() === undefined,
    };
}

function createDatasetContext() {
    const currentPatch = createDatasetLoader("current-patch");
    const last30Days = createDatasetLoader("30-days");

    const dataset = currentPatch.dataset;
    const dataset30Days = last30Days.dataset;

    const isError = () => currentPatch.isError() || last30Days.isError();

    const isLoaded = () =>
        dataset() !== undefined && dataset30Days() !== undefined;

    createEffect(() => {
        (window as any).DRAFTGAP_DEBUG = (window as any).DRAFTGAP_DEBUG || {};
        (window as any).DRAFTGAP_DEBUG.dataset = dataset;
        (window as any).DRAFTGAP_DEBUG.dataset30Days = dataset30Days;
    });

    return {
        dataset,
        dataset30Days,
        isLoaded,
        isError,
    };
}

const DatasetContext = createContext<ReturnType<typeof createDatasetContext>>();

export function DatasetProvider(props: { children: JSXElement }) {
    return (
        <DatasetContext.Provider value={createDatasetContext()}>
            {props.children}
        </DatasetContext.Provider>
    );
}

export function useDataset() {
    const useCtx = useContext(DatasetContext);
    if (!useCtx) throw new Error("No DatasetContext found");

    return useCtx;
}

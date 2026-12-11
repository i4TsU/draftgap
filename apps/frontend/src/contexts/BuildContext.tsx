import { useQueryClient, createQuery } from "@tanstack/solid-query";
import {
    JSXElement,
    createContext,
    createEffect,
    createMemo,
    createSignal,
    useContext,
} from "solid-js";
import { analyzeBuild } from "@draftgap/core/src/builds/analysis";
import { fetchBuildData } from "@draftgap/core/src/builds/data";
import {
    PartialBuildDataset,
    FullBuildDataset,
} from "@draftgap/core/src/models/build/BuildDataset";
import { getPickedChampionKey, useDraft } from "./DraftContext";
import { Team } from "@draftgap/core/src/models/Team";
import { BuildEntity } from "@draftgap/core/src/models/build/BuildEntity";
import { useDraftAnalysis } from "./DraftAnalysisContext";
import { useDataset } from "./DatasetContext";
import { useDraftView } from "./DraftViewContext";
import { fetchLolalyticsPageText } from "../api/lolalytics-api";

export function createBuildContext() {
    const { allyTeam, opponentTeam } = useDraft();
    const { dataset, dataset30Days } = useDataset();
    const { allyTeamComp, opponentTeamComp, draftAnalysisConfig } =
        useDraftAnalysis();
    const { currentDraftView } = useDraftView();

    const [buildPick, _setBuildPick] = createSignal<{
        team: Team;
        index: number;
    }>();
    const [selectedEntity, _setSelectedEntity] = createSignal<
        BuildEntity | undefined
    >();
    const [showSelectedEntity, setShowSelectedEntity] = createSignal(false);

    function setBuildPick(pick: { team: Team; index: number } | undefined) {
        const previous = buildPick();
        if (
            previous?.team === pick?.team &&
            previous?.index === pick?.index
        ) {
            return;
        }

        // An entity belongs to the previous champion's build. Clear it before
        // switching tabs/champions so a hidden dialog cannot retain stale data.
        _setSelectedEntity(undefined);
        setShowSelectedEntity(false);
        const teamPicks = pick?.team === "ally" ? allyTeam : opponentTeam;
        const teamComp =
            pick?.team === "ally" ? allyTeamComp() : opponentTeamComp();
        gtag("event", "set_build_pick", {
            event_category: "build",
            team: pick?.team,
            index: pick?.index,
            champion_key: pick ? teamPicks[pick!.index].championKey : undefined,
            champion_name: pick
                ? dataset()!.championData[teamPicks[pick!.index].championKey!]
                      .name
                : undefined,
            role: pick
                ? [...teamComp!.entries()].find(
                      ([, key]) => key === teamPicks[pick!.index].championKey,
                  )?.[0]
                : undefined,
        });

        _setBuildPick(pick);
    }

    createEffect(() => {
        if (!buildPick()) return;

        const team = buildPick()!.team === "ally" ? allyTeam : opponentTeam;
        const championKey = getPickedChampionKey(team[buildPick()!.index]);
        if (championKey) return;

        _setBuildPick(undefined);
        _setSelectedEntity(undefined);
        setShowSelectedEntity(false);
    });

    const setSelectedEntity = (entity: BuildEntity | undefined) => {
        if (!entity) {
            _setSelectedEntity(undefined);
            setShowSelectedEntity(false);
            return;
        }

        _setSelectedEntity(entity);
        setShowSelectedEntity(true);
    };

    const team = () => (buildPick()?.team === "ally" ? allyTeam : opponentTeam);
    const championKey = () =>
        buildPick()
            ? getPickedChampionKey(team()[buildPick()!.index])
            : undefined;
    const myTeamComp = () => {
        if (!buildPick()) return undefined;
        return buildPick()!.team === "ally"
            ? allyTeamComp()
            : opponentTeamComp();
    };
    const theirTeamComp = () => {
        if (!buildPick()) return undefined;
        return buildPick()!.team === "ally"
            ? opponentTeamComp()
            : allyTeamComp();
    };
    const championRole = () => {
        if (!buildPick() || !myTeamComp()) return undefined;
        return [...myTeamComp()!.entries()].find(
            ([, key]) => key === championKey(),
        )?.[0];
    };

    const queryClient = useQueryClient();
    const query = createQuery(() => ({
        queryKey: [
            "build",
            championKey(),
            championRole(),
            theirTeamComp() ? Object.fromEntries(theirTeamComp()!) : undefined,
            dataset()?.version,
        ],
        queryFn: async (ctx) => {
            if (championKey() === undefined || !theirTeamComp() || !dataset()) {
                return null;
            }
            if (championRole() === undefined) {
                return null;
            }

            const cached = queryClient.getQueryCache().find({
                queryKey: ctx.queryKey,
            });
            if (cached?.state?.data && cached.state.error == null) {
                return cached.state.data as [
                    PartialBuildDataset,
                    FullBuildDataset,
                ];
            }

            return await fetchBuildData(
                queryClient,
                dataset()!,
                championKey()!,
                championRole()!,
                theirTeamComp()!,
                { fetchText: fetchLolalyticsPageText, signal: ctx.signal },
            );
        },
        refetchInterval: false,
        refetchOnMount: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: 1,
        get enabled() {
            return buildPick() != null && currentDraftView().type === "builds";
        },
    }));
    createEffect(() => {
        if (query.isError) {
            console.error("Error while fetching build data", query.error);
        }
    });

    createEffect(() => {
        if (currentDraftView().type !== "builds") {
            void queryClient.cancelQueries({ queryKey: ["build"] });
            _setSelectedEntity(undefined);
            setShowSelectedEntity(false);
        }
    });

    const partialBuildDataset = () => query.data?.[0];
    const fullBuildDataset = () => query.data?.[1];

    (window as any).DRAFTGAP_DEBUG.fullBuildDataset = fullBuildDataset;

    (window as any).DRAFTGAP_DEBUG.partialBuildDataset = partialBuildDataset;

    const buildAnalysisResult = createMemo(() => {
        if (
            currentDraftView().type !== "builds" ||
            !query.data ||
            !dataset() ||
            !dataset30Days()
        ) {
            return;
        }
        return analyzeBuild(
            dataset()!,
            dataset30Days()!,
            ...query.data,
            draftAnalysisConfig(),
        );
    });

    return {
        query,
        championKey,
        championRole,
        partialBuildDataset,
        fullBuildDataset,
        buildAnalysisResult,
        buildPick,
        setBuildPick,
        selectedEntity,
        showSelectedEntity,
        setSelectedEntity,
    };
}

const BuildContext = createContext<ReturnType<typeof createBuildContext>>();

export function BuildProvider(props: { children: JSXElement }) {
    const ctx = createBuildContext();

    return (
        <BuildContext.Provider value={ctx}>
            {props.children}
        </BuildContext.Provider>
    );
}

export const useBuild = () => {
    const useCtx = useContext(BuildContext);
    if (!useCtx) throw new Error("No BuildContext found");

    return useCtx;
};

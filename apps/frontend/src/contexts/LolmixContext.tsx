import { createQuery, useQueryClient } from "@tanstack/solid-query";
import {
    JSXElement,
    createContext,
    createEffect,
    createMemo,
    createSignal,
    on,
    useContext,
} from "solid-js";
import type {
    LolmixClientResult,
    LolmixConnectionState,
    LolmixDraftRequestResult,
} from "../api/lolmix-api";
import {
    buildLolmixAnalyzeRequest,
    fetchLolmixRecommendations,
    lolmixAnalyzeEndpoint,
    lolmixServerConfig,
    notConfiguredLolmixConnectionState,
} from "../api/lolmix-api";
import { createLolmixConnectionQuery } from "../api/lolmix-desktop";
import { getTeamComps } from "@draftgap/core/src/role/role-predictor";
import {
    LolmixQueryValue,
    lockedEnemyCount,
    lolmixDroppedEnemyCount,
    lolmixFetchAllowed,
    lolmixIsUpdating,
    lolmixLockedTeam,
    lolmixPlaceholder,
    sameLolmixLockedTeam,
} from "../components/lolmix/lolmix-refresh";
import { normalizeLolmixMinPickRate } from "../components/lolmix/lolmix-display";
import {
    lolmixRunePageScope,
    lolmixRuneVariantSelectionAfter,
    lolmixWinOpenAfter,
    type LolmixRunePageSelection,
    type LolmixRuneVariantSelection,
    type LolmixWinKeystoneSelection,
    type LolmixWinOpenState,
} from "../components/lolmix/lolmix-layout";
import { isLocalLockedBuildPick } from "../components/lolmix/lolmix-stage";
import { useBuild } from "./BuildContext";
import { useDataset } from "./DatasetContext";
import { useDraft } from "./DraftContext";
import { useDraftView } from "./DraftViewContext";
import { ClientState, useLolClient } from "./LolClientContext";
import { useUser } from "./UserContext";

export type LolmixRecommendationsState =
    | {
          status: "not-configured";
          request: Extract<LolmixDraftRequestResult, { ok: true }>;
      }
    | {
          status: "invalid-draft";
          request: Extract<LolmixDraftRequestResult, { ok: false }>;
      }
    | {
          status: "loading";
          request: Extract<LolmixDraftRequestResult, { ok: true }>;
      }
    | {
          status: "idle";
          request: Extract<LolmixDraftRequestResult, { ok: true }>;
      }
    | (LolmixClientResult & {
          request: Extract<LolmixDraftRequestResult, { ok: true }>;
      });

export function createLolmixContext() {
    const { config } = useUser();
    const { dataset } = useDataset();
    const { allyTeam, opponentTeam } = useDraft();
    const { buildPick } = useBuild();
    const { currentDraftView } = useDraftView();
    const { clientState, localAllyIndex, localPickCompleted, unlockedPicks } =
        useLolClient();
    const queryClient = useQueryClient();

    const localLockedPick = () =>
        isLocalLockedBuildPick({
            champSelectActive: clientState() === ClientState.InChampSelect,
            buildPick: buildPick(),
            localAllyIndex: localAllyIndex(),
            localPickCompleted: localPickCompleted(),
        });
    const fetchAllowed = () =>
        lolmixFetchAllowed(currentDraftView(), localLockedPick());

    const serverConfig = createMemo(() =>
        lolmixServerConfig(config.lolmixServerHost, config.lolmixServerPort),
    );
    const selectConnection = createLolmixConnectionQuery();
    const connection = createMemo(() => selectConnection(serverConfig()));
    const endpoint = () =>
        lolmixAnalyzeEndpoint(serverConfig().host, serverConfig().port);
    // LoLMix sees locked picks only, and guesses roles from them alone, so a
    // champion someone hovers or clicks through on their turn changes neither
    // the request nor the lane of a locked pick. The draft views keep showing
    // such a champion; here it counts once its pick is locked in.
    const lockedAllyTeam = createMemo(
        () => lolmixLockedTeam(allyTeam, unlockedPicks().ally),
        undefined,
        { equals: sameLolmixLockedTeam },
    );
    const lockedOpponentTeam = createMemo(
        () => lolmixLockedTeam(opponentTeam, unlockedPicks().opponent),
        undefined,
        { equals: sameLolmixLockedTeam },
    );
    const teamCompOf = (team: ReturnType<typeof lockedAllyTeam>) => {
        const championData = dataset()?.championData;
        if (!championData) return undefined;
        const champions = team.flatMap((pick) => {
            const champion =
                pick.championKey === undefined
                    ? undefined
                    : championData[pick.championKey];
            return champion ? [{ ...champion, role: pick.role }] : [];
        });
        return getTeamComps(champions).at(0)?.[0];
    };
    const lockedAllyTeamComp = createMemo(() => teamCompOf(lockedAllyTeam()));
    const lockedOpponentTeamComp = createMemo(() =>
        teamCompOf(lockedOpponentTeam()),
    );
    const request = createMemo(() =>
        buildLolmixAnalyzeRequest({
            buildPick: buildPick(),
            allyTeam: lockedAllyTeam(),
            opponentTeam: lockedOpponentTeam(),
            allyTeamComp: lockedAllyTeamComp(),
            opponentTeamComp: lockedOpponentTeamComp(),
            dataset: dataset(),
            useCache: config.lolmixUseCache,
            minShare: normalizeLolmixMinPickRate(config.lolmixPickRateFloor),
        }),
    );

    const connectionQuery = createQuery(() => ({
        ...connection(),
        refetchInterval: false,
        refetchOnMount: true,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
        retry: false,
    }));

    const connectionState = createMemo<LolmixConnectionState>(() => {
        const currentConfig = serverConfig();
        if (!currentConfig.host) {
            return notConfiguredLolmixConnectionState(
                currentConfig.host,
                currentConfig.port,
            );
        }

        if (
            connectionQuery.isLoading ||
            (connectionQuery.isFetching && !connectionQuery.data)
        ) {
            return {
                status: "checking",
                host: currentConfig.host,
                port: currentConfig.port,
            };
        }

        return (
            connectionQuery.data ?? {
                status: "checking",
                host: currentConfig.host,
                port: currentConfig.port,
            }
        );
    });

    const canFetch = createMemo(
        () =>
            request().ok &&
            endpoint() !== undefined &&
            connectionState().status === "connected" &&
            fetchAllowed(),
    );

    const query = createQuery<LolmixQueryValue>(() => {
        const currentRequest = request();
        const currentEndpoint = endpoint();
        return {
            queryKey: [
                "lolmix",
                currentEndpoint,
                currentRequest.ok ? currentRequest.payload : currentRequest,
            ],
            queryFn: async ({ signal }) => {
                if (!currentRequest.ok) {
                    return new LolmixQueryValue({
                        status: "unexpected-error",
                        message: currentRequest.message,
                    });
                }
                if (!currentEndpoint) {
                    return new LolmixQueryValue({
                        status: "unexpected-error",
                        message: "Configure a lolmix-server host first.",
                    });
                }

                return new LolmixQueryValue(
                    await fetchLolmixRecommendations(
                        currentEndpoint,
                        currentRequest.payload,
                        fetch,
                        signal,
                    ),
                );
            },
            get enabled() {
                return canFetch();
            },
            // Keep the previous result on screen while a new enemy lock is
            // fetched, for the same champion and lane, while a fetch can run.
            placeholderData: (previous: LolmixQueryValue | undefined) =>
                lolmixPlaceholder(
                    previous,
                    currentRequest.ok ? currentRequest.payload : undefined,
                    canFetch(),
                ),
            refetchInterval: false,
            refetchOnMount: false,
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
            retry: false,
        };
    });

    createEffect(() => {
        if (!fetchAllowed()) {
            void queryClient.cancelQueries({ queryKey: ["lolmix"] });
        }
    });

    const isUpdating = () =>
        lolmixIsUpdating({
            canFetch: canFetch(),
            isPlaceholderData: query.isPlaceholderData,
            isFetching: query.isFetching,
            hasData: query.data !== undefined,
        });
    const droppedEnemyCount = () => {
        const currentRequest = request();
        if (!currentRequest.ok) return 0;
        return lolmixDroppedEnemyCount(
            lockedEnemyCount(
                buildPick(),
                lockedAllyTeam(),
                lockedOpponentTeam(),
            ),
            currentRequest.enemyCount,
        );
    };

    const state = createMemo<LolmixRecommendationsState>(() => {
        const currentRequest = request();
        if (!currentRequest.ok) {
            return {
                status: "invalid-draft",
                request: currentRequest,
            };
        }

        if (!endpoint()) {
            return {
                status: "not-configured",
                request: currentRequest,
            };
        }

        if (query.isLoading || (query.isFetching && !query.data)) {
            return {
                status: "loading",
                request: currentRequest,
            };
        }

        if (!query.data) {
            return {
                status: "idle",
                request: currentRequest,
            };
        }

        return {
            ...query.data.result,
            request: currentRequest,
        };
    });

    // Panel disclosures and the chosen rune page live here rather than in the
    // panel: the Builds view unmounts on every view switch, and these are
    // remembered for the app session.
    const [detailsOpen, setDetailsOpen] = createSignal(false);
    const [moreOpen, setMoreOpen] = createSignal(false);
    const [runeCardOpen, setRuneCardOpen] = createSignal(false);
    const [nativeStatsOpen, setNativeStatsOpen] = createSignal<boolean>();
    const runePageScope = createMemo(() => {
        const current = request();
        return current.ok
            ? lolmixRunePageScope(current.championKey, current.lane)
            : undefined;
    });
    const [runePageSelection, setRunePageSelection] =
        createSignal<LolmixRunePageSelection>();
    const [runeVariantSelection, setRuneVariantSelection] =
        createSignal<LolmixRuneVariantSelection>();
    // The win-rate panel's keystone and what is open in it, with the same
    // scope as the rune page.
    const [winKeystoneSelection, setWinKeystoneSelection] =
        createSignal<LolmixWinKeystoneSelection>();
    const [winOpenState, setWinOpenState] = createSignal<LolmixWinOpenState>();
    // A new champion or lane starts from the default page again, also when
    // the previous one comes back later.
    createEffect(
        on(
            runePageScope,
            (scope) => {
                if (runePageSelection()?.scope !== scope) {
                    setRunePageSelection(undefined);
                }
                if (runeVariantSelection()?.scope !== scope) {
                    setRuneVariantSelection(undefined);
                }
                if (winKeystoneSelection()?.scope !== scope) {
                    setWinKeystoneSelection(undefined);
                }
                if (winOpenState()?.scope !== scope) {
                    setWinOpenState(undefined);
                }
            },
            { defer: true },
        ),
    );
    const selectWinKeystone = (keystoneId: number) => {
        const scope = runePageScope();
        if (scope) setWinKeystoneSelection({ scope, keystoneId });
    };
    const setWinOpen = (key: string, open: boolean) =>
        setWinOpenState((state) =>
            lolmixWinOpenAfter(state, runePageScope(), key, open),
        );
    const selectRunePage = (pageId: string) => {
        const scope = runePageScope();
        if (scope) setRunePageSelection({ scope, pageId });
    };
    const setRuneVariantShown = (pageId: string, show: boolean) =>
        setRuneVariantSelection(
            lolmixRuneVariantSelectionAfter(runePageScope(), pageId, show),
        );

    return {
        endpoint,
        connectionQuery,
        connectionState,
        query,
        request,
        state,
        isUpdating,
        droppedEnemyCount,
        retryConnection: () => connectionQuery.refetch(),
        host: () => serverConfig().host,
        port: () => serverConfig().port,
        detailsOpen,
        setDetailsOpen,
        moreOpen,
        setMoreOpen,
        runeCardOpen,
        setRuneCardOpen,
        nativeStatsOpen,
        setNativeStatsOpen,
        runePageScope,
        runePageSelection,
        selectRunePage,
        runeVariantSelection,
        setRuneVariantShown,
        winKeystoneSelection,
        selectWinKeystone,
        winOpenState,
        setWinOpen,
    };
}

const LolmixContext = createContext<ReturnType<typeof createLolmixContext>>();

export function LolmixProvider(props: { children: JSXElement }) {
    const ctx = createLolmixContext();

    return (
        <LolmixContext.Provider value={ctx}>
            {props.children}
        </LolmixContext.Provider>
    );
}

export const useLolmix = () => {
    const useCtx = useContext(LolmixContext);
    if (!useCtx) throw new Error("No LolmixContext found");

    return useCtx;
};

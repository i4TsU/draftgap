import {
    batch,
    createContext,
    createEffect,
    createMemo,
    createSignal,
    JSX,
    on,
    onCleanup,
    untrack,
    useContext,
} from "solid-js";
import { createStore } from "solid-js/store";
import {
    getChampSelectSession,
    getCurrentSummoner,
    getGridChampions,
    getPickableChampionIds,
} from "../api/lcu-api";
import { getRoleFromString } from "@draftgap/core/src/models/Role";
import { Team } from "@draftgap/core/src/models/Team";
import {
    autoSelectUpdatesView,
    clientHoverKey,
    isReplacedByUnknownChampion,
    lcuPositionToRole,
    lcuRoleFilterDefault,
} from "../utils/champ-select";
import {
    LOLMIX_AUTO_OPEN_BUILDS_ON_LOCK,
    NO_UNLOCKED_CLIENT_PICKS,
    champSelectSecondsLeft,
    deriveAutoGameStage,
    isLocalPickCompleted,
    localPlayerAllyIndex,
    localSummonerSpells,
    pruneGameStageOverride,
    resolveGameStage,
    planLocalLockIn,
    sameUnlockedClientPicks,
    unlockedClientPicks,
    unlockedPicksStillInDraft,
    type GameStage,
    type GameStageOverride,
    type UnlockedClientPicks,
} from "../components/lolmix/lolmix-stage";
import { useDataset } from "./DatasetContext";
import { useDraftView } from "./DraftViewContext";
import { useBuild } from "./BuildContext";
import { useDraftFilters } from "./DraftFiltersContext";
import { useDraftAnalysis } from "./DraftAnalysisContext";
import {
    LolChampSelectChampSelectPlayerSelection,
    LolChampSelectChampSelectSession,
    LolSummonerSummoner,
} from "../types/Lcu";
import {
    createImportFavouritePicksSuccessToast,
    createImportFavouritePicksToast,
} from "../utils/toast";
import { getPickedChampionKey, useDraft } from "./DraftContext";
import { useMedia } from "../hooks/useMedia";
import { useUser } from "./UserContext";
import { LolalyticsRole } from "../../../dataset/src/lolalytics/roles";

const createChampSelectSession = (): LolChampSelectChampSelectSession => ({
    actions: [],
    allowBattleBoost: false,
    allowDuplicatePicks: false,
    allowLockedEvents: false,
    allowSkinSelection: false,
    bans: {
        myTeamBans: [],
        numBans: 0,
        theirTeamBans: [],
    },
    benchChampionIds: [],
    benchEnabled: false,
    boostableSkinCount: 0,
    chatDetails: {
        chatRoomName: "",
        chatRoomPassword: "",
    },
    counter: 0,
    entitledFeatureState: {
        additionalRerolls: 0,
        unlockedSkinIds: [],
    },
    gameId: 0,
    hasSimultaneousBans: false,
    hasSimultaneousPicks: false,
    isCustomGame: false,
    isSpectating: false,
    localPlayerCellId: 0,
    lockedEventIndex: 0,
    myTeam: [],
    recoveryCounter: 0,
    rerollsRemaining: 0,
    skipChampionSelect: false,
    theirTeam: [],
    timer: {
        adjustedTimeLeftInPhase: 0,
        internalNowInEpochMs: 0,
        isInfinite: false,
        phase: "",
        totalTimeInPhase: 0,
    },
    trades: [],
});

export const ClientState = {
    NotFound: "NotFound",
    MainMenu: "MainMenu",
    InChampSelect: "InChampSelect",
    Disabled: "Disabled",
} as const;

export type ClientState = (typeof ClientState)[keyof typeof ClientState];

export const createLolClientContext = () => {
    const { isDesktop } = useMedia();
    const { dataset } = useDataset();
    const {
        pickChampion,
        hoverChampion,
        resetChampion,
        select,
        resetAll,
        allyTeam,
        opponentTeam,
        setTeamBans,
        setOwnedChampions,
        selection,
        selectNextPick,
    } = useDraft();
    const { isFavourite, setFavourite } = useUser();
    const { currentDraftView, setCurrentDraftView } = useDraftView();
    const { buildPick, setBuildPick } = useBuild();
    const {
        setRoleFilter,
        roleFilterUserChosen,
        startLcuRoleFilterSync,
        endLcuRoleFilterSync,
    } = useDraftFilters();
    const { setAnalysisPick } = useDraftAnalysis();

    const [clientState, setClientState] = createSignal<ClientState>(
        ClientState.NotFound,
    );
    const [clientError, setClientError] = createSignal<string | undefined>();
    const [champSelectSession, setChampSelectSession] =
        createStore<LolChampSelectChampSelectSession>(
            createChampSelectSession(),
        );
    const [hasCurrentSummoner, setHasCurrentSummoner] = createSignal(false);
    const [currentSummoner, setCurrentSummoner] =
        createStore<LolSummonerSummoner>({
            displayName: "",
            internalName: "",
            percentCompleteForNextLevel: 0,
            profileIconId: 0,
            puuid: "",
            rerollPoints: {
                currentPoints: 0,
                maxRolls: 0,
                numberOfRolls: 0,
                pointsCostToRoll: 0,
                pointsToReroll: 0,
            },
            summonerId: 0,
            summonerLevel: 0,
            xpSinceLastLevel: 0,
            xpUntilNextLevel: 0,
            accountId: "",
            nameChangeFlag: false,
            privacy: "",
        });

    let lastSelectedBanActionId: number | undefined;

    const updateChampSelectSession = (
        session: LolChampSelectChampSelectSession,
        firstTime = false,
    ) => {
        const nextPick = session.actions
            .flat()
            .find((a) => a.type === "pick" && !a.completed);
        const allyBansInProgress = session.actions
            .flat()
            .filter(
                (a) => a.type === "ban" && a.isInProgress && a.isAllyAction,
            );
        const currentBan =
            allyBansInProgress.find(
                (a) => a.actorCellId === session.localPlayerCellId,
            ) ?? allyBansInProgress[0];

        const processSelection = (
            selection: LolChampSelectChampSelectPlayerSelection,
            team: Team,
            index: number,
        ) => {
            const teamPicks = team === "ally" ? allyTeam : opponentTeam;

            const role = lcuPositionToRole(selection.assignedPosition);
            const isKnown = (championKey: string) => {
                const championData = dataset()?.championData;
                return (
                    championData === undefined ||
                    championData[championKey] !== undefined
                );
            };

            if (selection.championId) {
                const championKey = selection.championId.toString();
                if (getPickedChampionKey(teamPicks[index]) === championKey) {
                    return false;
                }
                // The store still holds the poll before this one.
                const previousTeam =
                    team === "ally"
                        ? champSelectSession.myTeam
                        : champSelectSession.theirTeam;
                if (
                    isReplacedByUnknownChampion({
                        draftKey: teamPicks[index].championKey,
                        draftKeyIsHover: teamPicks[index].hover,
                        previousClientKey:
                            previousTeam[index]?.championId.toString(),
                        clientKeyKnown: isKnown(championKey),
                    })
                ) {
                    resetChampion(team, index);
                    return false;
                }
                const resetFilters =
                    hasCurrentSummoner() &&
                    currentSummoner.summonerId === selection.summonerId;
                pickChampion(team, index, championKey, role, {
                    updateSelection: false,
                    resetFilters,
                });

                return true;
            } else {
                const championKey = clientHoverKey({
                    pickIntent: selection.championPickIntent,
                    isLocalPlayer:
                        selection.summonerId === currentSummoner.summonerId,
                    isKnown,
                });
                const pick = teamPicks[index];
                const hoverKey = pick.hover ? pick.championKey : undefined;
                if (hoverKey !== championKey) {
                    hoverChampion(team, index, championKey, role);
                }
            }

            return false;
        };

        batch(() => {
            let draftChanged = firstTime;
            for (let i = 0; i < session.myTeam.length; i++) {
                const selection = session.myTeam[i];
                draftChanged =
                    processSelection(selection, "ally", i) || draftChanged;
            }
            for (let i = 0; i < session.theirTeam.length; i++) {
                const selection = session.theirTeam[i];
                draftChanged =
                    processSelection(selection, "opponent", i) || draftChanged;
            }

            // Handle bans
            // Place each ban in the slot of the player who banned it, like the client does
            const getBannedChampions = (isAllyAction: boolean) => {
                const teamSelections = isAllyAction
                    ? session.myTeam
                    : session.theirTeam;
                const banActions = session.actions
                    .flat()
                    .filter(
                        (a) =>
                            a.type === "ban" && a.isAllyAction === isAllyAction,
                    );
                const bans: (string | undefined)[] = [];
                banActions.forEach((a, actionIndex) => {
                    if (!a.completed || a.championId <= 0) return;
                    const playerIndex = teamSelections.findIndex(
                        (s) => s.cellId === a.actorCellId,
                    );
                    const index =
                        playerIndex !== -1 ? playerIndex : actionIndex;
                    bans[index] = String(a.championId);
                });
                return bans;
            };
            setTeamBans("ally", getBannedChampions(true));
            setTeamBans("opponent", getBannedChampions(false));

            // Move selection to the next pick once all ally bans are done
            const allyBansRemaining = session.actions
                .flat()
                .some(
                    (a) => a.type === "ban" && a.isAllyAction && !a.completed,
                );
            if (
                !currentBan &&
                !allyBansRemaining &&
                lastSelectedBanActionId !== undefined
            ) {
                lastSelectedBanActionId = undefined;
                draftChanged = true;
            }

            if (currentBan) {
                if (currentBan.id !== lastSelectedBanActionId) {
                    lastSelectedBanActionId = currentBan.id;
                    select("ally", undefined, {
                        type: "ban",
                        resetFilters: false,
                        updateView: autoSelectUpdatesView(currentDraftView()),
                    });
                }
            } else if (
                selection.type === "ban" &&
                !session.actions
                    .flat()
                    .some((a) => a.type === "ban" && !a.completed)
            ) {
                // All bans are placed, move from banning to picking
                selectNextPick("ally", {
                    resetFilters: false,
                    updateView: autoSelectUpdatesView(currentDraftView()),
                });
            } else if (nextPick && draftChanged) {
                // Set next pick if draft has changed
                const nextPickTeamSelection = nextPick.isAllyAction
                    ? session.myTeam
                    : session.theirTeam;
                const index = nextPickTeamSelection.findIndex(
                    (s) => s.cellId === nextPick.actorCellId,
                );

                // Only update next pick if ally
                // Irritating to have it update when opponent picks
                // Only the Draft view follows the selection; Builds and
                // Draft Analysis stay open (and their fetches keep running).
                if (nextPick.isAllyAction) {
                    select(nextPick.isAllyAction ? "ally" : "opponent", index, {
                        resetFilters: false,
                        updateView: autoSelectUpdatesView(currentDraftView()),
                    });
                }
            }

            setChampSelectSession(session);
        });
    };

    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const checkImportFavourites = async () => {
        const DRAFTGAP_IMPORT_FAVOURITES_LAST_ASKED =
            "draftgap-import-favourites-last-asked";
        const lastAsked = localStorage.getItem(
            DRAFTGAP_IMPORT_FAVOURITES_LAST_ASKED,
        );
        if (lastAsked) {
            const lastAskedDate = new Date(lastAsked);
            const now = new Date();
            const ONE_WEEK = 1000 * 60 * 60 * 24 * 7;
            if (now.getTime() - lastAskedDate.getTime() < ONE_WEEK) {
                return;
            }
        }

        const gridChampions = await getGridChampions();
        if (!gridChampions) {
            console.error("Failed to get grid champions");
            return;
        }

        const lolFavourites = gridChampions?.flatMap((c) =>
            c.positionsFavorited.map((p) => ({
                championKey: c.id.toString(),
                role: getRoleFromString(p as LolalyticsRole),
            })),
        );

        const nonFavouritePicks = lolFavourites.filter(
            (f) => !isFavourite(f.championKey, f.role),
        );

        if (!nonFavouritePicks.length) {
            return;
        }

        createImportFavouritePicksToast(() => {
            for (const nonFavourite of nonFavouritePicks) {
                setFavourite(nonFavourite.championKey, nonFavourite.role, true);
            }

            createImportFavouritePicksSuccessToast(nonFavouritePicks.length);
        });

        localStorage.setItem(
            DRAFTGAP_IMPORT_FAVOURITES_LAST_ASKED,
            new Date().toISOString(),
        );
    };

    const updateUnownedChampions = async () => {
        const ownedChampions = await getPickableChampionIds();
        if (!ownedChampions) {
            console.error("Failed to get owned champions");
            return;
        }

        setOwnedChampions(new Set(ownedChampions.map((c) => String(c))));
    };

    // Per-champ-select state. The session store keeps the last session after
    // champ select ends, which is what the stage fallback relies on.
    let localLockInSettled = false;
    let champSelectSyncActive = false;

    const lcuRoleForSelection = () =>
        lcuRoleFilterDefault({
            myTeam: champSelectSession.myTeam,
            localPlayerCellId: champSelectSession.localPlayerCellId,
            localPickCompleted: isLocalPickCompleted(champSelectSession),
            selection,
        });

    function startChampSelectSync() {
        localLockInSettled = false;
        champSelectSyncActive = true;
        startLcuRoleFilterSync(lcuRoleForSelection);
    }

    function endChampSelectSync() {
        if (!champSelectSyncActive) return;
        champSelectSyncActive = false;
        endLcuRoleFilterSync();
    }

    const inChampSelect = () => clientState() === ClientState.InChampSelect;
    const localAllyIndex = createMemo(() =>
        localPlayerAllyIndex(champSelectSession),
    );
    const localPickCompleted = createMemo(() =>
        isLocalPickCompleted(champSelectSession),
    );
    const localSpells = createMemo(() =>
        localSummonerSpells(champSelectSession),
    );
    // Champions shown in the client while their player is still choosing. The
    // draft holds them as picks; LoLMix waits for the lock-in, which never
    // comes when champ select ends first. Every poll stores new arrays, so
    // compare by value.
    const unlockedPicks = createMemo<UnlockedClientPicks>(
        (previous) =>
            inChampSelect()
                ? unlockedClientPicks(champSelectSession)
                : unlockedPicksStillInDraft(previous, {
                      ally: allyTeam,
                      opponent: opponentTeam,
                  }),
        NO_UNLOCKED_CLIENT_PICKS,
        { equals: sameUnlockedClientPicks },
    );
    // The client's timer is a snapshot that changes only when champ select
    // itself changes, so count down locally from when each snapshot arrived.
    // Every poll stores a new timer object; compare its values, not the
    // object, or the countdown would restart on each poll.
    const [timerSeenAtMs, setTimerSeenAtMs] = createSignal(Date.now());
    const [clockMs, setClockMs] = createSignal(Date.now());
    const timerSnapshot = createMemo(() =>
        [
            champSelectSession.timer.phase,
            champSelectSession.timer.adjustedTimeLeftInPhase,
            champSelectSession.timer.internalNowInEpochMs,
        ].join("|"),
    );
    createEffect(
        on(timerSnapshot, () => {
            const now = Date.now();
            batch(() => {
                setTimerSeenAtMs(now);
                setClockMs(now);
            });
        }),
    );
    createEffect(() => {
        if (!inChampSelect()) return;
        const interval = setInterval(() => setClockMs(Date.now()), 1000);
        onCleanup(() => clearInterval(interval));
    });
    const secondsLeft = () =>
        inChampSelect()
            ? champSelectSecondsLeft(
                  champSelectSession.timer,
                  Math.max(0, clockMs() - timerSeenAtMs()),
              )
            : undefined;

    const autoStage = createMemo(() =>
        deriveAutoGameStage({
            clientState: clientState(),
            session: champSelectSession,
        }),
    );
    const [stageOverride, setStageOverrideState] =
        createSignal<GameStageOverride>();
    createEffect(
        on(autoStage, (auto) =>
            setStageOverrideState((current) =>
                pruneGameStageOverride(auto, current),
            ),
        ),
    );
    const stage = createMemo(() =>
        resolveGameStage(autoStage(), stageOverride()),
    );
    const setStageOverride = (next: GameStage | undefined) =>
        setStageOverrideState(
            next === undefined
                ? undefined
                : { stage: next, autoStage: untrack(autoStage) },
        );

    // Default the suggestions role filter during champ select (see
    // lcuRoleFilterDefault), unless a manual choice is still showing. Tracking
    // the manual flag reapplies the default when a filled role clears it.
    const lcuDefaultRole = createMemo(() =>
        inChampSelect() ? lcuRoleForSelection() : undefined,
    );
    // Memoised so the effect reruns only when the flag flips, not on every
    // filter change (a filled default role being cleared must not loop).
    const userChoseRole = createMemo(roleFilterUserChosen);
    createEffect(
        on([lcuDefaultRole, userChoseRole], ([role, userChosen]) => {
            if (!inChampSelect() || userChosen) return;
            setRoleFilter(role);
        }),
    );

    // On a real lock-in (the pick action is completed), select the local
    // player's champion for builds and open Builds once. The plan stays pending
    // until the champion is actually in the draft, which covers a dataset that
    // loads late and an app opened after lock-in.
    const localChampionKey = () => {
        const index = localAllyIndex();
        const pick = index === undefined ? undefined : allyTeam[index];
        return pick ? getPickedChampionKey(pick) : undefined;
    };
    createEffect(() => {
        const plan = planLocalLockIn({
            champSelectActive: inChampSelect(),
            localPickCompleted: localPickCompleted(),
            localAllyIndex: localAllyIndex(),
            localChampionKnown: localChampionKey() !== undefined,
            currentBuildPick: untrack(buildPick),
            autoSelectDone: localLockInSettled,
            autoOpenDone: localLockInSettled,
            autoOpenEnabled: LOLMIX_AUTO_OPEN_BUILDS_ON_LOCK,
        });
        if (!plan.done) return;

        localLockInSettled = true;
        untrack(() =>
            batch(() => {
                if (plan.selectBuildPick) {
                    setBuildPick({ team: "ally", index: localAllyIndex()! });
                }
                if (plan.openBuilds) {
                    // The analysis dialog renders above every view.
                    setAnalysisPick(undefined);
                    setCurrentDraftView({ type: "builds" });
                }
            }),
        );
    });

    const [integrationTimeout, setIntegrationTimeout] = createSignal<
        NodeJS.Timeout | undefined
    >();
    let integrationGeneration = 0;
    let integrationActive = false;

    const startLolClientIntegration = () => {
        if (!isDesktop || integrationActive) return;
        integrationActive = true;
        const generation = ++integrationGeneration;

        const update = async () => {
            if (!integrationActive || generation !== integrationGeneration)
                return;
            let sessionApplied = false;
            try {
                if (!hasCurrentSummoner()) {
                    const summoner = await getCurrentSummoner();
                    if (summoner) {
                        setCurrentSummoner(summoner);
                        setHasCurrentSummoner(true);
                    }
                }

                const session = await getChampSelectSession();
                if (session == null) {
                    if (clientState() !== ClientState.MainMenu) {
                        setTeamBans("ally", []);
                        setTeamBans("opponent", []);
                        setOwnedChampions(new Set<string>());
                    }

                    batch(() => {
                        endChampSelectSync();
                        setClientState(ClientState.MainMenu);
                    });
                } else {
                    batch(() => {
                        if (clientState() !== ClientState.InChampSelect) {
                            startChampSelectSync();
                            updateUnownedChampions();
                            // Disabled: favourites import prompt repeats, likely because WebView2 drops recent localStorage writes.
                            // checkImportFavourites();
                            resetAll();
                            lastSelectedBanActionId = undefined;
                        }

                        updateChampSelectSession(
                            session,
                            clientState() !== ClientState.InChampSelect,
                        );
                        setClientState(ClientState.InChampSelect);
                        sessionApplied = true;
                    });
                }
                setClientError(undefined);
            } catch (e) {
                if (!integrationActive || generation !== integrationGeneration)
                    return;
                if (sessionApplied) {
                    // The client answered and the draft holds its session.
                    // What threw is a part of the app that shows it, and going
                    // to "Not Connected" would reset the draft for nothing.
                    console.error("Showing the champ select session", e);
                } else {
                    endChampSelectSync();
                    setClientState(ClientState.NotFound);

                    setClientError((e as any).toString());
                }
            }

            if (!integrationActive || generation !== integrationGeneration)
                return;

            const timeoutMs = {
                [ClientState.MainMenu]: 1000,
                [ClientState.InChampSelect]: 500,
                [ClientState.NotFound]: 2000,
                [ClientState.Disabled]: 2000,
            }[clientState()];
            setIntegrationTimeout(setTimeout(() => update(), timeoutMs));
        };
        update();
    };

    const stopLolClientIntegration = () => {
        integrationActive = false;
        integrationGeneration += 1;
        if (integrationTimeout() != null) {
            clearTimeout(integrationTimeout());
            setIntegrationTimeout(undefined);
        }
        endChampSelectSync();
        setClientState(ClientState.Disabled);
    };

    onCleanup(() => {
        stopLolClientIntegration();
        setClientState(ClientState.NotFound);
    });

    return {
        clientState,
        champSelectSession,
        startLolClientIntegration,
        stopLolClientIntegration,
        clientError,
        localAllyIndex,
        localPickCompleted,
        localSpells,
        unlockedPicks,
        secondsLeft,
        autoStage,
        stage,
        stageOverride,
        setStageOverride,
    };
};

export const LolClientContext =
    createContext<ReturnType<typeof createLolClientContext>>();

export function LolClientProvider(props: { children: JSX.Element }) {
    const ctx = createLolClientContext();

    return (
        <LolClientContext.Provider value={ctx}>
            {props.children}
        </LolClientContext.Provider>
    );
}

export const useLolClient = () => {
    const useCtx = useContext(LolClientContext);
    if (!useCtx) throw new Error("No LolClientContext found");

    return useCtx;
};

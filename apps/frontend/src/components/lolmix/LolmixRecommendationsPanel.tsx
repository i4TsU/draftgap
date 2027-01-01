import { Icon } from "solid-heroicons";
import { arrowPath } from "solid-heroicons/solid";
import { Component, For, JSX, Match, Show, Switch, createMemo } from "solid-js";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type {
    LolmixAnalyzeResponse,
    LolmixConnectionState,
    LolmixRecommendationEntry,
    LolmixRecommendationSection,
    LolmixWarning,
} from "../../api/lolmix-api";
import type { LolmixRecommendationsState } from "../../contexts/LolmixContext";
import { useDataset } from "../../contexts/DatasetContext";
import { useLolClient } from "../../contexts/LolClientContext";
import { useLolmix } from "../../contexts/LolmixContext";
import { useUser } from "../../contexts/UserContext";
import { cn } from "../../utils/style";
import { Panel } from "../common/Panel";
import {
    BuildAdaptationsRow,
    BuildAlternativesRow,
    BuildCoreRow,
    BuildLaterRow,
    BuildSkillsRow,
    BuildStarterRow,
    BuildSummonersRow,
} from "./LolmixBuildCard";
import { LolmixClientSpellHint } from "./LolmixClientSpellHint";
import { LolmixDisclosure } from "./LolmixDisclosure";
import { ItemIcon, SkillBadge, SummonerSpellIcon } from "./LolmixIcons";
import { LolmixRuneCard } from "./LolmixRuneCard";
import { LolmixSizedColumn } from "./LolmixSizedColumn";
import { LolmixStageBar } from "./LolmixStageBar";
import { LolmixWinPanel } from "./LolmixWinPanel";
import {
    lolmixBuildView,
    lolmixInGameBuildView,
    type LolmixBuildView,
} from "./lolmix-build";
import {
    LOLMIX_PHASES,
    LOLMIX_SKILL_EARLY_LEVELS,
    LOLMIX_SKILL_EARLY_SLOTS,
    filterLolmixEntriesByPickRate,
    formatLolmixCompactCount,
    formatLolmixCount,
    formatLolmixMinPickRate,
    formatLolmixPercent,
    groupLolmixSections,
    isLolmixRecommendationEligible,
    lolmixEntryPickRate,
    lolmixLaneLabel,
    lolmixPickRateFilterApplies,
    lolmixSampleSize,
    lolmixSectionMeta,
    lolmixSectionTitle,
    lolmixSetupSteps,
    lolmixSkillEarlyKey,
    lolmixTimedOutHint,
    lolmixUnavailableSetupHint,
    lolmixWarningLines,
    normalizeLolmixMinPickRate,
    parseLolmixReadableRunePage,
    sortedLolmixEntries,
} from "./lolmix-display";
import {
    lolmixAvailableBuildBlocks,
    lolmixLayoutStage,
    lolmixRuneSummary,
    lolmixRuneVariantShown,
    lolmixSelectedRunePageId,
    lolmixShownRunePage,
    lolmixStageLayout,
    type LolmixLayoutBlock,
    type LolmixRowSize,
    type LolmixStageLayout,
} from "./lolmix-layout";
import { lolmixEnemyChip } from "./lolmix-matchup";
import { lolmixRuneView, type LolmixRuneView } from "./lolmix-rune-recs";
import { lolmixRuneVisuals } from "./lolmix-runes";
import { lolmixWinBandWarnings } from "./lolmix-win-notes";
import { lolmixWinPathWayBack } from "./lolmix-win-path";

type Props = {
    state: LolmixRecommendationsState;
    connectionStatus: LolmixConnectionState["status"];
    host: string;
    port: number;
    onRefresh?: () => void;
    onRetryConnection?: () => void;
    // Set while the player has items of their own in the request.
    onClearWinPath?: () => void;
    isUpdating?: boolean;
    droppedEnemyCount?: number;
};

export const LolmixRecommendationsPanel: Component = () => {
    const {
        connectionState,
        host,
        port,
        refresh,
        state,
        isUpdating,
        droppedEnemyCount,
        retryConnection,
        winPath,
        clearWinPath,
    } = useLolmix();

    return (
        <LolmixRecommendationsContent
            state={state()}
            connectionStatus={connectionState().status}
            host={host()}
            port={port()}
            onRefresh={() => void refresh()}
            onRetryConnection={() => {
                void retryConnection().then(refresh);
            }}
            onClearWinPath={
                Object.keys(winPath()).length > 0 ? clearWinPath : undefined
            }
            isUpdating={isUpdating()}
            droppedEnemyCount={droppedEnemyCount()}
        />
    );
};

export const LolmixRecommendationsContent: Component<Props> = (props) => {
    const { dataset } = useDataset();
    const validRequest = () =>
        props.state.request.ok ? props.state.request : undefined;
    const invalidRequest = () =>
        props.state.status === "invalid-draft"
            ? props.state.request
            : undefined;
    const validationError = () =>
        props.state.status === "validation-error" ? props.state : undefined;
    const timedOut = () =>
        props.state.status === "unavailable" && props.state.timedOut
            ? props.state
            : undefined;
    const unexpectedError = () =>
        props.state.status === "unexpected-error" ? props.state : undefined;
    const failed = () =>
        props.state.status === "unavailable" ||
        props.state.status === "validation-error" ||
        props.state.status === "unexpected-error" ||
        // Not asked at all, because LoLMix is known to be away.
        (props.state.status === "idle" &&
            (props.connectionStatus === "unavailable" ||
                props.connectionStatus === "error"));
    // A memo, because the state is a new object whenever a fetch starts or
    // ends: everything below follows the response itself, which stays the same
    // object until another one replaces it.
    const data = createMemo(() =>
        props.state.status === "success" ? props.state.data : undefined,
    );
    const wayBack = () => {
        const current = data();
        return lolmixWinPathWayBack({
            failed: failed(),
            builds: current && (current.win_tables?.builds.length ?? 0),
        });
    };
    const buildView = createMemo(() => {
        const current = data();
        return current ? lolmixBuildView(current, dataset()) : undefined;
    });
    const runeView = createMemo(() => {
        const current = data();
        return current ? lolmixRuneView(current, dataset()) : undefined;
    });
    const enemiesLabel = () =>
        buildView()?.enemiesLabel ??
        runeView()?.enemiesLabel ??
        (validRequest()
            ? `vs ${validRequest()!.enemyCount} locked enemies`
            : undefined);

    return (
        <Panel class="@container/lolmix flex flex-col gap-2 p-2.5">
            <div class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <div class="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                    <h2 class="text-sm font-bold uppercase tracking-wide text-neutral-100">
                        Lolmix
                    </h2>
                    <Show when={validRequest()}>
                        {(request) => (
                            <span class="text-sm text-neutral-200">
                                {request().championName}{" "}
                                <span class="text-xs uppercase text-neutral-500">
                                    {lolmixLaneLabel(request().lane)}
                                </span>
                            </span>
                        )}
                    </Show>
                    <Show when={enemiesLabel()}>
                        <span class="text-xs text-neutral-400">
                            {enemiesLabel()}
                        </span>
                    </Show>
                    <Show when={props.isUpdating && validRequest()}>
                        <span
                            class="inline-flex items-center gap-1 text-xs uppercase text-blue-300"
                            role="status"
                        >
                            <Icon path={arrowPath} class="w-3 animate-spin" />
                            Updating vs {validRequest()!.enemyCount} enemies…
                        </span>
                    </Show>
                    <Show
                        when={
                            // The win-rate panel does not draw that build.
                            !data()?.win_tables &&
                            buildView()?.source === "fallback"
                        }
                    >
                        <span
                            class="text-[11px] text-neutral-500"
                            title="The server sent no build plan; the build is the most-picked option of each list"
                        >
                            build from section lists
                        </span>
                    </Show>
                    <Show when={data()}>
                        <span class="text-[11px] uppercase text-neutral-600">
                            Patch {data()!.patch} / {data()!.tier}
                        </span>
                    </Show>
                </div>
                <div class="flex items-center gap-2">
                    <LolmixStageBar />
                    <Show when={props.onRefresh}>
                        <button
                            type="button"
                            class="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-800 px-2 py-0.5 text-[11px] font-semibold uppercase text-neutral-400 transition hover:border-neutral-600 hover:text-neutral-100 disabled:opacity-50"
                            disabled={props.state.status === "loading"}
                            title="Fetch recommendations again"
                            onClick={() => props.onRefresh?.()}
                        >
                            <Icon path={arrowPath} class="w-3.5" />
                            Refresh
                        </button>
                    </Show>
                </div>
            </div>
            <Show when={(props.droppedEnemyCount ?? 0) > 0}>
                <p class="text-xs text-amber-300">
                    {props.droppedEnemyCount} locked{" "}
                    {props.droppedEnemyCount === 1
                        ? "enemy has"
                        : "enemies have"}{" "}
                    no inferable role and{" "}
                    {props.droppedEnemyCount === 1 ? "was" : "were"} left out.
                </p>
            </Show>

            {/* Where the line of the player's items would be. */}
            <Show when={data()}>
                <WinPathWayBack
                    words={wayBack()}
                    onClear={props.onClearWinPath}
                />
            </Show>

            <Switch>
                <Match when={props.state.status === "invalid-draft"}>
                    <StateMessage tone="muted" title="Not enough draft info">
                        {invalidRequest()?.message}
                    </StateMessage>
                </Match>
                <Match when={props.state.status === "not-configured"}>
                    <StateMessage tone="muted" title="Lolmix is not configured">
                        Configure a lolmix-server host and port in Settings to
                        request optional recommendations. DraftGap build
                        analysis remains available below.
                    </StateMessage>
                </Match>
                <Match when={props.state.status === "idle"}>
                    <IdleState
                        connectionStatus={props.connectionStatus}
                        host={props.host}
                        port={props.port}
                        onRetry={props.onRetryConnection}
                    />
                </Match>
                <Match when={props.state.status === "loading"}>
                    <LoadingState />
                </Match>
                <Match when={timedOut()}>
                    {(state) => (
                        <StateMessage
                            tone="warning"
                            title="Lolmix did not answer in time"
                        >
                            <p>{lolmixTimedOutHint(state().message)}</p>
                            <Show when={props.onRefresh}>
                                <RetryButton
                                    label="Try again"
                                    onClick={() => props.onRefresh?.()}
                                />
                            </Show>
                        </StateMessage>
                    )}
                </Match>
                <Match when={props.state.status === "unavailable"}>
                    <UnavailableState
                        host={props.host}
                        port={props.port}
                        onRetry={props.onRetryConnection}
                    />
                </Match>
                <Match when={props.state.status === "validation-error"}>
                    <StateMessage tone="warning" title="Request rejected">
                        Lolmix rejected this draft:{" "}
                        {validationError()?.error.message}
                    </StateMessage>
                    <Show
                        when={
                            (validationError()?.error.details.length ?? 0) > 0
                        }
                    >
                        <ul class="space-y-1 rounded-md border border-neutral-800 bg-neutral-950/30 px-3 py-2 text-xs text-neutral-400">
                            <For each={validationError()?.error.details ?? []}>
                                {(detail) => (
                                    <li>
                                        <span class="text-neutral-300">
                                            {detail.field ?? "request"}
                                        </span>
                                        : {detail.message}
                                    </li>
                                )}
                            </For>
                        </ul>
                    </Show>
                </Match>
                <Match when={props.state.status === "unexpected-error"}>
                    <StateMessage tone="warning" title="Unexpected response">
                        Lolmix returned an unexpected error:{" "}
                        {unexpectedError()?.message}. DraftGap build analysis
                        remains available below.
                    </StateMessage>
                </Match>
                <Match when={data()}>
                    {(current) => (
                        <Recommendations
                            data={current()}
                            dataset={dataset()}
                            buildView={buildView()}
                            runeView={runeView()}
                        />
                    )}
                </Match>
            </Switch>
            <Show when={failed()}>
                <WinPathWayBack
                    words={wayBack()}
                    onClear={props.onClearWinPath}
                />
            </Show>
        </Panel>
    );
};

const WinPathWayBack: Component<{
    words: ReturnType<typeof lolmixWinPathWayBack>;
    // Absent without items of the player.
    onClear?: () => void;
}> = (props) => (
    <Show when={props.onClear && props.words}>
        {(words) => (
            <p class="text-xs text-neutral-400">
                {words().text}{" "}
                <button
                    type="button"
                    class="font-semibold uppercase text-blue-300 hover:text-blue-200"
                    onClick={() => props.onClear?.()}
                >
                    {words().action}
                </button>
            </p>
        )}
    </Show>
);

const IdleState: Component<{
    connectionStatus: LolmixConnectionState["status"];
    host: string;
    port: number;
    onRetry?: () => void;
}> = (props) => {
    return (
        <Switch>
            <Match when={props.connectionStatus === "connected"}>
                <StateMessage tone="muted" title="Ready">
                    Connected. Recommendations will load for the selected
                    champion.
                </StateMessage>
            </Match>
            <Match when={props.connectionStatus === "checking"}>
                <StateMessage tone="muted" title="Checking lolmix-server">
                    DraftGap is checking the configured local lolmix-server.
                </StateMessage>
            </Match>
            <Match
                when={
                    props.connectionStatus === "unavailable" ||
                    props.connectionStatus === "error"
                }
            >
                <UnavailableState
                    host={props.host}
                    port={props.port}
                    onRetry={props.onRetry}
                />
            </Match>
            <Match when={true}>
                <StateMessage tone="muted" title="Connect lolmix-server">
                    Connect lolmix-server to request optional recommendations.
                </StateMessage>
            </Match>
        </Switch>
    );
};

// Mirrors the champ select layout: a rune block left, short rows right.
const LoadingState: Component = () => (
    <div class="flex flex-col gap-2">
        <StateMessage tone="muted" title="Fetching recommendations">
            Loading lolmix recommendations for the selected champion.
        </StateMessage>
        <div
            class="grid grid-cols-1 gap-3 @min-[46rem]/lolmix:grid-cols-[minmax(24rem,30rem)_minmax(0,1fr)]"
            aria-hidden="true"
        >
            <div class="h-96 animate-pulse rounded-md border border-neutral-800 bg-neutral-900/30" />
            <div class="flex flex-col gap-2">
                <For each={["w-24", "w-32", "w-28", "w-36"]}>
                    {(width) => (
                        <div class="animate-pulse rounded-md border border-neutral-800 bg-neutral-900/30 p-2">
                            <div
                                class={cn(
                                    "mb-2 h-2.5 rounded bg-neutral-800",
                                    width,
                                )}
                            />
                            <div class="h-6 rounded bg-neutral-800/60" />
                        </div>
                    )}
                </For>
            </div>
        </div>
    </div>
);

const UnavailableState: Component<{
    host: string;
    port: number;
    onRetry?: () => void;
}> = (props) => (
    <StateMessage tone="warning" title="lolmix-server is unreachable">
        <p>{lolmixUnavailableSetupHint(props.host, props.port)}</p>
        <ol class="mt-2 list-decimal space-y-1 pl-4 text-neutral-400">
            <For each={lolmixSetupSteps(props.host, props.port)}>
                {(step) => <li>{step}</li>}
            </For>
        </ol>
        <Show when={props.onRetry}>
            <RetryButton
                label="Retry connection"
                onClick={() => props.onRetry?.()}
            />
        </Show>
    </StateMessage>
);

const RetryButton: Component<{ label: string; onClick: () => void }> = (
    props,
) => (
    <button
        type="button"
        class="mt-2 inline-flex items-center gap-1 rounded-md border border-amber-400/40 px-2 py-1 text-xs font-semibold uppercase text-amber-200 transition hover:border-amber-300 hover:text-amber-100"
        onClick={() => props.onClick()}
    >
        <Icon path={arrowPath} class="w-3.5" />
        {props.label}
    </button>
);

const StateMessage: Component<{
    tone: "muted" | "warning";
    title: string;
    children: JSX.Element;
}> = (props) => (
    <div
        class={cn(
            "rounded-md border px-3 py-2.5 text-sm",
            props.tone === "warning"
                ? "border-amber-400/30 bg-amber-400/10 text-amber-100"
                : "border-neutral-800 bg-neutral-900/35 text-neutral-400",
        )}
    >
        <div
            class={cn(
                "mb-1 text-xs font-semibold uppercase tracking-wide",
                props.tone === "warning"
                    ? "text-amber-300"
                    : "text-neutral-200",
            )}
        >
            {props.title}
        </div>
        <div class="font-body text-xs leading-relaxed">{props.children}</div>
    </div>
);

// --- stage layouts -----------------------------------------------------------

type RecommendationsProps = {
    data: LolmixAnalyzeResponse;
    dataset: Dataset | undefined;
    buildView: LolmixBuildView | undefined;
    runeView: LolmixRuneView | undefined;
};

// A response with `win_tables` gets the win-rate panel. Without the block (an
// older server, or one that could not compute it) the rune card and the build
// card show what they always did.
const Recommendations: Component<RecommendationsProps> = (props) => (
    <Show
        when={props.data.win_tables}
        fallback={<CardRecommendations {...props} />}
    >
        {(block) => (
            <WinRecommendations
                data={props.data}
                dataset={props.dataset}
                block={block()}
            />
        )}
    </Show>
);

const WinRecommendations: Component<{
    data: LolmixAnalyzeResponse;
    dataset: Dataset | undefined;
    block: NonNullable<LolmixAnalyzeResponse["win_tables"]>;
}> = (props) => (
    <div class="flex flex-col gap-2">
        <EnemyBar data={props.data} />
        <WarningBand warnings={lolmixWinBandWarnings(props.data.warnings)} />
        <LolmixWinPanel
            data={props.data}
            block={props.block}
            dataset={props.dataset}
        />
    </div>
);

const CardRecommendations: Component<RecommendationsProps> = (props) => {
    const { stage } = useLolClient();
    const { detailsOpen, setDetailsOpen, moreOpen, setMoreOpen } = useLolmix();
    const buildView = createMemo(() =>
        props.buildView && lolmixLayoutStage(stage()) === "game"
            ? lolmixInGameBuildView(props.buildView)
            : props.buildView,
    );
    const layout = createMemo(() =>
        lolmixStageLayout({
            stage: lolmixLayoutStage(stage()),
            hasRunes: props.runeView !== undefined,
            buildBlocks: lolmixAvailableBuildBlocks(buildView()),
        }),
    );
    const blockProps = () => ({
        data: props.data,
        dataset: props.dataset,
        buildView: buildView(),
        runeView: props.runeView,
        layout: layout(),
    });
    const twoColumns = () =>
        layout().main.length > 0 && layout().side.length > 0;
    const moreSummary = () =>
        layout()
            .more.map((block) => {
                if (block === "later") {
                    const slots =
                        props.buildView?.later.map((s) => s.slot) ?? [];
                    const first = Math.min(...slots);
                    const last = Math.max(...slots);
                    return first === last
                        ? `item ${first}`
                        : `items ${first}–${last}`;
                }
                if (block === "alternatives") {
                    const count = props.buildView?.coreAlternatives.length ?? 0;
                    return `${count} other core${count === 1 ? "" : "s"}`;
                }
                return block;
            })
            .join(", ");

    return (
        <div class="flex flex-col gap-2">
            <EnemyBar data={props.data} />
            <WarningBand warnings={props.data.warnings} />

            <Show when={layout().strip.length > 0}>
                <StageStrip {...blockProps()} />
            </Show>

            <Show
                when={
                    layout().stage === "champ-select" &&
                    layout().hero === "build" &&
                    !props.runeView
                }
            >
                <p class="text-xs text-neutral-500">
                    No rune recommendation from LoLMix for this pick.
                </p>
            </Show>
            <Show
                when={layout().hero !== "none"}
                fallback={
                    <StateMessage tone="muted" title="No build or runes">
                        LoLMix returned no build plan or rune recommendation for
                        this draft. The lists it did return are under Details.
                    </StateMessage>
                }
            >
                <div
                    class={cn(
                        "grid grid-cols-1 items-start gap-x-4 gap-y-2",
                        twoColumns() &&
                            layout().hero === "runes" &&
                            "@min-[46rem]/lolmix:grid-cols-[minmax(24rem,30rem)_minmax(0,1fr)]",
                        twoColumns() &&
                            layout().hero === "build" &&
                            "@3xl/lolmix:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]",
                    )}
                >
                    <Show when={layout().main.length > 0}>
                        <BlockColumn {...blockProps()} blocks={layout().main} />
                    </Show>
                    <Show when={layout().side.length > 0}>
                        <BlockColumn {...blockProps()} blocks={layout().side} />
                    </Show>
                </div>
            </Show>
            <Show
                when={
                    layout().stage === "champ-select" &&
                    layout().hero === "runes" &&
                    !props.buildView
                }
            >
                <p class="text-xs text-neutral-500">
                    No build plan from LoLMix for this pick.
                </p>
            </Show>

            <Show when={layout().more.length > 0}>
                <LolmixDisclosure
                    title="More build"
                    summary={moreSummary()}
                    open={moreOpen()}
                    onToggle={setMoreOpen}
                >
                    <BlockColumn {...blockProps()} blocks={layout().more} />
                </LolmixDisclosure>
            </Show>

            <LolmixDisclosure
                title="Details"
                summary="every list LoLMix returned, by pick rate"
                open={detailsOpen()}
                onToggle={setDetailsOpen}
                class="border-t border-neutral-800 pt-1"
            >
                <DetailsTables data={props.data} dataset={props.dataset} />
            </LolmixDisclosure>
        </div>
    );
};

type BlockProps = {
    data: LolmixAnalyzeResponse;
    dataset: Dataset | undefined;
    buildView: LolmixBuildView | undefined;
    runeView: LolmixRuneView | undefined;
    layout: LolmixStageLayout;
};

// A column of blocks, sized by its own width (LolmixSizedColumn).
const BlockColumn: Component<BlockProps & { blocks: LolmixLayoutBlock[] }> = (
    props,
) => (
    <LolmixSizedColumn
        stage={props.layout.stage}
        blocks={props.blocks}
        render={(slot) => (
            <Block {...props} block={slot.block} size={slot.size} />
        )}
    />
);

const Block: Component<
    BlockProps & { block: LolmixLayoutBlock; size: LolmixRowSize }
> = (props) => (
    <Switch>
        <Match when={props.block === "runes" && props.runeView}>
            {(view) => (
                <RuneCard view={view()} compact={props.layout.runeCompact} />
            )}
        </Match>
        <Match when={props.buildView}>
            {(view) => (
                <Switch>
                    <Match when={props.block === "summoners"}>
                        <div class="flex flex-col gap-1">
                            <BuildSummonersRow
                                view={view()}
                                size={props.size}
                            />
                            <LolmixClientSpellHint
                                dataset={props.dataset}
                                recommended={view().summonerSpellIds}
                                // Lines up with the row content after its
                                // label column.
                                class={
                                    props.size === "large"
                                        ? "text-xs @md:pl-[7.75rem]"
                                        : "text-[11px] @md:pl-[6.75rem]"
                                }
                            />
                        </div>
                    </Match>
                    <Match when={props.block === "starter"}>
                        <BuildStarterRow view={view()} size={props.size} />
                    </Match>
                    <Match when={props.block === "skills"}>
                        <BuildSkillsRow view={view()} size={props.size} />
                    </Match>
                    <Match when={props.block === "core"}>
                        <BuildCoreRow view={view()} size={props.size} />
                    </Match>
                    <Match when={props.block === "later"}>
                        <BuildLaterRow view={view()} size={props.size} />
                    </Match>
                    <Match when={props.block === "adaptations"}>
                        <BuildAdaptationsRow view={view()} size={props.size} />
                    </Match>
                    <Match when={props.block === "alternatives"}>
                        <BuildAlternativesRow view={view()} size={props.size} />
                    </Match>
                </Switch>
            )}
        </Match>
    </Switch>
);

const RuneCard: Component<{ view: LolmixRuneView; compact: boolean }> = (
    props,
) => {
    const {
        runePageScope,
        runePageSelection,
        selectRunePage,
        runeVariantSelection,
        setRuneVariantShown,
    } = useLolmix();
    const selectedPageId = () =>
        lolmixSelectedRunePageId(
            runePageSelection(),
            runePageScope(),
            props.view,
        );
    const showVariant = () =>
        lolmixRuneVariantShown(
            runeVariantSelection(),
            runePageScope(),
            lolmixShownRunePage(props.view, selectedPageId()),
        );

    return (
        <LolmixRuneCard
            view={props.view}
            selectedPageId={selectedPageId()}
            onSelectPage={selectRunePage}
            compact={props.compact}
            // The panel header already shows the enemy count.
            hideEnemiesLabel
            showVariant={showVariant()}
            onShowVariantChange={setRuneVariantShown}
        />
    );
};

// In game: one line with the rune page (fixed by now) and the summoners.
const StageStrip: Component<BlockProps> = (props) => {
    const {
        runePageScope,
        runePageSelection,
        runeVariantSelection,
        runeCardOpen,
        setRuneCardOpen,
    } = useLolmix();
    // Describes the same version the card draws, variant included.
    const summary = () => {
        const view = props.runeView;
        if (!view) return;
        const pageId = lolmixSelectedRunePageId(
            runePageSelection(),
            runePageScope(),
            view,
        );
        return lolmixRuneSummary(
            view,
            pageId,
            lolmixRuneVariantShown(
                runeVariantSelection(),
                runePageScope(),
                lolmixShownRunePage(view, pageId),
            ),
        );
    };
    const spells = () => props.buildView?.summoners?.pick.spells ?? [];

    return (
        <div class="flex flex-col gap-2">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md bg-neutral-950/30 px-2.5 py-1.5 text-xs">
                <Show
                    when={
                        props.layout.strip.includes("runeSummary") && summary()
                    }
                >
                    {(current) => (
                        <span class="flex min-w-0 items-center gap-2">
                            <span class="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                                Runes
                            </span>
                            <Show when={current().keystoneIcon}>
                                {(src) => (
                                    <img
                                        src={src()}
                                        alt=""
                                        loading="lazy"
                                        class="h-5 w-5 shrink-0 object-contain"
                                    />
                                )}
                            </Show>
                            <span
                                class="truncate text-neutral-200"
                                title={current().pageLabel}
                            >
                                {current().text}
                            </span>
                            <button
                                type="button"
                                aria-expanded={runeCardOpen()}
                                class="text-[11px] font-semibold uppercase text-blue-300 hover:text-blue-200"
                                onClick={() => setRuneCardOpen(!runeCardOpen())}
                            >
                                {runeCardOpen() ? "Hide" : "Show"}
                            </button>
                        </span>
                    )}
                </Show>
                <Show
                    when={
                        props.layout.strip.includes("summonersLine") &&
                        spells().length > 0
                    }
                >
                    <span class="flex items-center gap-1.5">
                        <span class="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                            Summoners
                        </span>
                        <For each={spells()}>
                            {(spell) => (
                                <SummonerSpellIcon
                                    spellId={spell.id}
                                    name={spell.name}
                                    src={spell.iconUrl}
                                    size="sm"
                                />
                            )}
                        </For>
                        <span class="text-neutral-400">
                            {spells()
                                .map((spell) => spell.name)
                                .join(" + ")}
                        </span>
                    </span>
                </Show>
            </div>
            <Show when={runeCardOpen() && props.runeView}>
                {(view) => (
                    <div class="max-w-md">
                        <RuneCard view={view()} compact />
                    </div>
                )}
            </Show>
        </div>
    );
};

const EnemyBar: Component<{ data: LolmixAnalyzeResponse }> = (props) => (
    <Show when={props.data.enemies.length > 0}>
        <div class="flex flex-wrap items-center gap-1.5">
            <span class="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                Vs
            </span>
            <For each={props.data.enemies}>
                {(enemy) => {
                    const isLane = () => enemy.slot === "lane";
                    const chip = () => lolmixEnemyChip(props.data, enemy);
                    return (
                        <span
                            class={cn(
                                "inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs",
                                isLane()
                                    ? "bg-opponent/15 font-medium text-red-200 ring-1 ring-opponent/40"
                                    : "bg-neutral-800/60 text-neutral-300",
                            )}
                            title={chip().title}
                        >
                            <Show when={isLane()}>
                                <span class="text-opponent">Lane</span>
                            </Show>
                            {enemy.champion_name ?? lolmixLaneLabel(enemy.lane)}
                            <span class="text-[10px] uppercase text-neutral-500">
                                {lolmixLaneLabel(enemy.slot)}
                            </span>
                            <Show when={chip().standing}>
                                {(standing) => (
                                    <span
                                        class={cn(
                                            "text-[11px] tabular-nums",
                                            standing().direction === "higher"
                                                ? "text-winrate-good"
                                                : "text-winrate-meh",
                                        )}
                                    >
                                        {standing().text}
                                    </span>
                                )}
                            </Show>
                        </span>
                    );
                }}
            </For>
        </div>
    </Show>
);

const WarningBand: Component<{ warnings: LolmixWarning[] }> = (props) => {
    const warnings = () => lolmixWarningLines(props);

    return (
        <Show when={warnings().length > 0}>
            <details class="rounded-md border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-xs text-amber-100">
                <summary class="cursor-pointer truncate">
                    <span class="font-semibold uppercase tracking-wide text-amber-300">
                        {warnings().length} warning
                        {warnings().length === 1 ? "" : "s"}
                    </span>{" "}
                    <span class="font-body">{warnings()[0]}</span>
                </summary>
                <ul class="mt-1 space-y-0.5 font-body">
                    <For each={warnings()}>
                        {(warning) => <li>{warning}</li>}
                    </For>
                </ul>
            </details>
        </Show>
    );
};

// --- details: reference tables ---------------------------------------------

// Every list LoLMix returned, as evidence rather than advice: no pick badges
// and no colouring. Rows keep lolmix-display's order (pick rate; late-game
// items by win rate). Rune pages are listed by pick rate because their win
// rate is the keystone's, not the page's.
const DetailsTables: Component<{
    data: LolmixAnalyzeResponse;
    dataset: Dataset | undefined;
}> = (props) => {
    const sections = createMemo(() => {
        const grouped = groupLolmixSections(props.data);
        return LOLMIX_PHASES.flatMap((phase) => grouped[phase.id]).filter(
            (section) => section.entries.length > 0,
        );
    });

    return (
        <Show
            when={sections().length > 0}
            fallback={
                <p class="text-xs text-neutral-500">No lists returned.</p>
            }
        >
            <div class="@container">
                <div class="grid grid-cols-1 gap-3 @2xl:grid-cols-2">
                    <For each={sections()}>
                        {(section) => (
                            <ReferenceTable
                                section={section}
                                dataset={props.dataset}
                            />
                        )}
                    </For>
                </div>
            </div>
        </Show>
    );
};

const ReferenceTable: Component<{
    section: LolmixRecommendationSection;
    dataset: Dataset | undefined;
}> = (props) => {
    const { config } = useUser();
    const renderer = () => lolmixSectionMeta(props.section.name).renderer;
    const minPickRate = () =>
        lolmixPickRateFilterApplies(props.section.name)
            ? normalizeLolmixMinPickRate(config.lolmixPickRateFloor)
            : 0;
    const filtered = createMemo(() =>
        filterLolmixEntriesByPickRate(
            sortedLolmixEntries(
                props.section,
                renderer() === "runes" ? "pick_rate" : undefined,
            ),
            minPickRate(),
        ),
    );
    const entries = () => filtered().shown;
    // Rune page rows carry their keystone's marginals (Lolalytics publishes
    // no page-level numbers), so two pages with one keystone show the same
    // figures; label them as the keystone's.
    const keystoneFigures = () => renderer() === "runes";
    const column = (label: string) =>
        keystoneFigures() ? `Keystone ${label}` : label;

    return (
        <section class="min-w-0 rounded-md border border-neutral-800 bg-neutral-900/25 p-2">
            <h3 class="mb-1 text-[11px] font-semibold uppercase tracking-wide text-neutral-300">
                {lolmixSectionTitle(props.section.name)}
                <Show when={renderer() === "winningItems"}>
                    <span class="ml-2 font-normal normal-case text-neutral-500">
                        by win rate; favours long games
                    </span>
                </Show>
            </h3>
            <Show when={keystoneFigures()}>
                <p class="mb-1 text-[11px] text-neutral-500">
                    Pick rate, win rate and games are the keystone&apos;s, not
                    the page&apos;s: pages with the same keystone show the same
                    figures.
                </p>
            </Show>
            <Show
                when={renderer() !== "skillEarly"}
                fallback={<SkillEarlyGrid section={props.section} />}
            >
                <table class="w-full text-xs">
                    <thead>
                        <tr class="text-[10px] uppercase tracking-wider text-neutral-500">
                            <th class="py-0.5 pr-2 text-left font-medium">
                                {keystoneFigures() ? "Page" : "Option"}
                            </th>
                            <th class="px-1 py-0.5 text-right font-medium">
                                {column("PR")}
                            </th>
                            <th class="px-1 py-0.5 text-right font-medium">
                                {column("WR")}
                            </th>
                            <th class="py-0.5 pl-1 text-right font-medium">
                                {column("games")}
                            </th>
                        </tr>
                    </thead>
                    <tbody>
                        <For each={entries()}>
                            {(entry) => (
                                <tr
                                    class={cn(
                                        "border-t border-neutral-800/70",
                                        !isLolmixRecommendationEligible(
                                            entry,
                                        ) && "text-neutral-500",
                                    )}
                                >
                                    <td class="max-w-0 py-1 pr-2">
                                        <EntryLabel
                                            entry={entry}
                                            dataset={props.dataset}
                                        />
                                    </td>
                                    <td class="px-1 py-1 text-right tabular-nums text-neutral-300">
                                        {formatLolmixPercent(
                                            lolmixEntryPickRate(entry),
                                        )}
                                    </td>
                                    <td class="px-1 py-1 text-right tabular-nums text-neutral-400">
                                        {formatLolmixPercent(entry.combined_wr)}
                                    </td>
                                    <td
                                        class="py-1 pl-1 text-right tabular-nums text-neutral-500"
                                        title={`${formatLolmixCount(lolmixSampleSize(entry))} games${keystoneFigures() ? " with this keystone" : ""}`}
                                    >
                                        {formatLolmixCompactCount(
                                            lolmixSampleSize(entry),
                                        )}
                                    </td>
                                </tr>
                            )}
                        </For>
                    </tbody>
                </table>
                <Show when={filtered().hidden > 0}>
                    <p class="mt-1 text-[11px] text-neutral-500">
                        {filtered().hidden} hidden: picked in under{" "}
                        {formatLolmixMinPickRate(minPickRate())} of games
                        (minimum pick rate, in Settings)
                    </p>
                </Show>
            </Show>
        </section>
    );
};

const EntryLabel: Component<{
    entry: LolmixRecommendationEntry;
    dataset: Dataset | undefined;
}> = (props) => {
    const renderer = () => lolmixSectionMeta(props.entry.section).renderer;
    const itemLike = () =>
        renderer() === "pathStep" || renderer() === "winningItems";

    return (
        <span
            class="flex min-w-0 items-center gap-1.5"
            title={props.entry.name}
        >
            <Switch>
                <Match when={itemLike()}>
                    <ItemIcon
                        itemId={props.entry.id}
                        dataset={props.dataset}
                        name={props.entry.name}
                        size="xs"
                    />
                </Match>
                <Match
                    when={renderer() === "summoners" && spellPair(props.entry)}
                >
                    {(pair) => (
                        <For each={pair()}>
                            {(id) => (
                                <SummonerSpellIcon
                                    spellId={id}
                                    dataset={props.dataset}
                                    size="xs"
                                />
                            )}
                        </For>
                    )}
                </Match>
                <Match
                    when={
                        renderer() === "skillOrder" &&
                        /^[QWER]+$/.test(props.entry.name)
                    }
                >
                    <span class="flex items-center gap-0.5">
                        <For
                            each={
                                props.entry.name.split("") as (
                                    | "Q"
                                    | "W"
                                    | "E"
                                    | "R"
                                )[]
                            }
                        >
                            {(slot) => <SkillBadge slot={slot} size="xs" />}
                        </For>
                    </span>
                </Match>
            </Switch>
            <span class="truncate text-neutral-200">
                {entryText(props.entry, props.dataset)}
            </span>
        </span>
    );
};

const SkillEarlyGrid: Component<{ section: LolmixRecommendationSection }> = (
    props,
) => {
    const byCell = createMemo(() => {
        const cells = new Map<string, LolmixRecommendationEntry>();
        for (const entry of props.section.entries) {
            const key = lolmixSkillEarlyKey(entry);
            if (key) cells.set(`${key.level}:${key.slot}`, entry);
        }
        return cells;
    });

    return (
        <table class="w-full border-separate border-spacing-0.5 text-[11px]">
            <thead>
                <tr>
                    <th class="w-5" />
                    <For each={LOLMIX_SKILL_EARLY_LEVELS}>
                        {(level) => (
                            <th class="text-center text-[10px] font-medium text-neutral-500">
                                {level}
                            </th>
                        )}
                    </For>
                </tr>
            </thead>
            <tbody>
                <For each={LOLMIX_SKILL_EARLY_SLOTS}>
                    {(slot) => (
                        <tr>
                            <td class="text-center font-bold text-neutral-400">
                                {slot}
                            </td>
                            <For each={LOLMIX_SKILL_EARLY_LEVELS}>
                                {(level) => {
                                    const entry = () =>
                                        byCell().get(`${level}:${slot}`);
                                    return (
                                        <td
                                            class="rounded bg-neutral-950/30 py-0.5 text-center tabular-nums text-neutral-300"
                                            title={
                                                entry()
                                                    ? `Level ${level} ${slot}: ${formatLolmixPercent(lolmixEntryPickRate(entry()!))} pick rate, ${formatLolmixCount(lolmixSampleSize(entry()!))} games`
                                                    : undefined
                                            }
                                        >
                                            {entry()
                                                ? formatLolmixPercent(
                                                      lolmixEntryPickRate(
                                                          entry()!,
                                                      ),
                                                  )
                                                : "–"}
                                        </td>
                                    );
                                }}
                            </For>
                        </tr>
                    )}
                </For>
            </tbody>
        </table>
    );
};

function entryText(entry: LolmixRecommendationEntry, dataset?: Dataset) {
    const renderer = lolmixSectionMeta(entry.section).renderer;
    if (renderer === "runes") return runePageText(entry.name, dataset);
    if (renderer === "fullBuild") {
        return entry.name
            .split("+")
            .map((part) => part.trim())
            .filter(Boolean)
            .join(" › ");
    }
    return entry.name;
}

function runePageText(raw: string, dataset: Dataset | undefined) {
    const kind = parseLolmixReadableRunePage(raw)?.kind;
    const visuals = lolmixRuneVisuals(raw, dataset);
    const keystone = visuals.primary.runes[0]?.name;
    const page = keystone
        ? `${keystone} · ${visuals.secondary.name}`
        : `${visuals.primary.name} / ${visuals.secondary.name}`;
    return kind ? `${kind}: ${page}` : page;
}

function spellPair(entry: LolmixRecommendationEntry) {
    const first = Math.floor(entry.id / 10000);
    const second = entry.id % 10000;
    if (first <= 0 || second <= 0) return;
    return [first, second];
}

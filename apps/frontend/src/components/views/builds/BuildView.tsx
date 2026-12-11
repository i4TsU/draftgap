import { Component, JSX, Match, Show, Switch } from "solid-js";
import { RuneTable } from "./RuneTable";
import { useBuild } from "../../../contexts/BuildContext";
import { BootsStats } from "./BootsStats";
import { ItemStats } from "./ItemStats";
import { StarterItemStats } from "./StarterItemStats";
import { SummonerSpellsStats } from "./SummonerSpellsStats";
import { SkillStats } from "./SkillStats";
import { LolmixRecommendationsPanel } from "../../lolmix/LolmixRecommendationsPanel";
import { LolmixDisclosure } from "../../lolmix/LolmixDisclosure";
import {
    lolmixCoversBuild,
    lolmixNativeStatsState,
} from "../../lolmix/lolmix-layout";
import { useLolmix } from "../../../contexts/LolmixContext";

export const BuildView: Component = () => {
    const { query, buildAnalysisResult } = useBuild();
    const buildErrorMessage = () => {
        if (!query.error) return "Unknown error";
        if (query.error instanceof Error) return query.error.message;
        return String(query.error);
    };

    return (
        <div class="flex flex-col gap-4">
            <LolmixRecommendationsPanel />
            <NativeBuildStats>
                <Switch>
                    <Match when={query.isLoading}>
                        <div class="text-neutral-500 text-sm text-center py-6">
                            Fetching build statistics. This will time out if
                            Lolalytics does not respond.
                        </div>
                    </Match>
                    <Match when={query.isError}>
                        <div class="mx-auto max-w-2xl rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-center">
                            <div class="text-xl text-red-300">
                                Error while fetching DraftGap build data
                            </div>
                            <div class="mt-2 break-words font-body text-xs text-red-100/80">
                                {buildErrorMessage()}
                            </div>
                        </div>
                    </Match>
                    <Match when={query.isSuccess && buildAnalysisResult()}>
                        <div class="flex flex-col gap-6">
                            <div class="flex flex-col gap-4">
                                <h2 class="uppercase text-2xl font-semibold leading-none text-center">
                                    Pre-game
                                </h2>
                                {/* <RecommendedBuild /> */}
                                <RuneTable />
                                <SummonerSpellsStats />
                            </div>
                            <div class="flex flex-col gap-4">
                                <h2 class="uppercase text-2xl font-semibold leading-none text-center">
                                    In-game
                                </h2>
                                <StarterItemStats />
                                <SkillStats />
                                {/* <ItemSetStats /> */}
                                <BootsStats />
                                <ItemStats />
                            </div>
                        </div>
                    </Match>
                    <Match when={query.isSuccess && !buildAnalysisResult()}>
                        <div class="text-neutral-500 text-2xl text-center py-12">
                            Build data is unavailable for this champion and
                            role.
                        </div>
                    </Match>
                </Switch>
            </NativeBuildStats>
        </div>
    );
};

// DraftGap's own Lolalytics build stats. Behind a collapsed disclosure while
// LoLMix has (or is fetching) a recommendation; open as before when LoLMix is
// not configured, unreachable or failing, so web users lose nothing. The
// native query itself is unchanged.
const NativeBuildStats: Component<{ children: JSX.Element }> = (props) => {
    const { state, connectionState, nativeStatsOpen, setNativeStatsOpen } =
        useLolmix();
    const view = () =>
        lolmixNativeStatsState({
            lolmixCovers: lolmixCoversBuild(
                state().status,
                connectionState().status,
            ),
            userOpen: nativeStatsOpen(),
        });

    return (
        <Show when={view().collapsible} fallback={props.children}>
            <LolmixDisclosure
                title="DraftGap build stats"
                summary="Lolalytics tables for runes, summoners, items and skills"
                open={view().open}
                onToggle={setNativeStatsOpen}
            >
                {props.children}
            </LolmixDisclosure>
        </Show>
    );
};

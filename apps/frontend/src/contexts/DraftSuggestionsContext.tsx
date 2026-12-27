import { JSXElement, createContext, createMemo, useContext } from "solid-js";
import { getSuggestions } from "@draftgap/core/src/draft/suggestions";
import { getBanSuggestions } from "@draftgap/core/src/draft/bans";
import {
    describeSuggestions,
    suggestionKey,
    type SuggestionLandscape,
} from "@draftgap/core/src/draft/landscape";
import {
    getCounterExposures,
    type CounterExposure,
} from "@draftgap/core/src/draft/exposure";
import { Role } from "@draftgap/core/src/models/Role";
import { useDraftAnalysis } from "./DraftAnalysisContext";
import { useDataset } from "./DatasetContext";
import { getVisibleChampionKey, useDraft } from "./DraftContext";
import { useDraftFilters } from "./DraftFiltersContext";
import { useUser } from "./UserContext";
import {
    createLazy,
    suggestionPool,
    unavailableChampions,
} from "../utils/suggestion-pool";

const EMPTY_LANDSCAPE: SuggestionLandscape = {
    byRole: new Map(),
    standings: new Map(),
};

export function createDraftSuggestionsContext() {
    const { isLoaded, dataset, dataset30Days } = useDataset();
    const {
        draftAnalysisConfig,
        allySuggestionTeamComp,
        opponentSuggestionTeamComp,
        analyzeHovers,
    } = useDraftAnalysis();
    const {
        selection,
        allyTeam,
        opponentTeam,
        allBans,
        ownedChampions,
        selectedChampionKey,
    } = useDraft();
    const { roleFilter, favouriteFilter } = useDraftFilters();
    const { favouritePicks } = useUser();

    const allySuggestions = createMemo(() => {
        if (!isLoaded()) return [];

        return getSuggestions(
            dataset()!,
            dataset30Days()!,
            allySuggestionTeamComp(),
            opponentSuggestionTeamComp(),
            draftAnalysisConfig(),
        );
    });

    const opponentSuggestions = createMemo(() => {
        if (!isLoaded()) return [];

        return getSuggestions(
            dataset()!,
            dataset30Days()!,
            opponentSuggestionTeamComp(),
            allySuggestionTeamComp(),
            draftAnalysisConfig(),
        );
    });

    const banSuggestions = createMemo(() => {
        if (!isLoaded() || selection.type !== "ban" || !selection.team) {
            return [];
        }

        const unavailable = new Set(allBans());
        for (const pick of [...allyTeam, ...opponentTeam]) {
            const key = getVisibleChampionKey(pick, analyzeHovers());
            if (key) unavailable.add(key);
        }

        return getBanSuggestions(
            dataset()!,
            selection.team === "ally"
                ? opponentSuggestions()
                : allySuggestions(),
            unavailable,
            roleFilter(),
        );
    });

    // Display data for the list the suggestion table shows (the opponent's
    // when an opponent slot is selected, the ally's otherwise). Both are
    // computed when a component first reads them, not on every draft change.
    const shownSuggestions = () =>
        selection.team === "opponent"
            ? opponentSuggestions()
            : allySuggestions();
    const poolInput = () => ({
        banned: allBans(),
        picked: [...allyTeam, ...opponentTeam].map((pick) =>
            getVisibleChampionKey(pick, analyzeHovers()),
        ),
        replacing: selectedChampionKey(),
        owned: ownedChampions(),
        favourites: favouriteFilter() ? favouritePicks() : undefined,
    });
    const isEligible = createMemo(() => suggestionPool(poolInput()));
    const unavailable = createMemo(() => unavailableChampions(poolInput()));

    // Verdict, contenders and each row's edge over its role's field, per
    // role; only the filtered role when a role filter is set. Rows are looked
    // up by suggestionKey(championKey, role) in standings. See landscape.ts
    // for what a renderer may and may not say with it.
    const suggestionLandscape = createLazy(
        () => [shownSuggestions(), isEligible(), roleFilter()] as const,
        ([suggestions, eligible, role]) =>
            suggestions.length === 0
                ? EMPTY_LANDSCAPE
                : describeSuggestions(suggestions, {
                      isEligible: eligible,
                      roles: role === undefined ? undefined : [role],
                  }),
    );

    // Counter-exposure of one row of the shown list to the lane roles the
    // other team has not filled, computed on request and kept until the
    // draft changes. Meant for the few contenders a renderer names.
    const exposureCache = createLazy(
        () =>
            [
                dataset30Days(),
                selection.team === "opponent"
                    ? allySuggestionTeamComp()
                    : opponentSuggestionTeamComp(),
                unavailable(),
            ] as const,
        () => new Map<string, CounterExposure[]>(),
    );
    const counterExposures = (championKey: string, role: Role) => {
        if (!isLoaded()) return [];

        const cache = exposureCache();
        const key = suggestionKey(championKey, role);
        let exposures = cache.get(key);
        if (!exposures) {
            exposures = getCounterExposures(
                dataset30Days()!,
                championKey,
                role,
                selection.team === "opponent"
                    ? allySuggestionTeamComp()
                    : opponentSuggestionTeamComp(),
                unavailable(),
            );
            cache.set(key, exposures);
        }
        return exposures;
    };

    return {
        allySuggestions,
        opponentSuggestions,
        banSuggestions,
        suggestionLandscape,
        counterExposures,
    };
}

export const DraftSuggestionsContext =
    createContext<ReturnType<typeof createDraftSuggestionsContext>>();

export function DraftSuggestionsProvider(props: { children: JSXElement }) {
    return (
        <DraftSuggestionsContext.Provider
            value={createDraftSuggestionsContext()}
        >
            {props.children}
        </DraftSuggestionsContext.Provider>
    );
}

export function useDraftSuggestions() {
    const useCtx = useContext(DraftSuggestionsContext);
    if (!useCtx) throw new Error("No DraftSuggestionsContext found");

    return useCtx;
}

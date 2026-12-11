import {
    JSXElement,
    batch,
    createContext,
    createSignal,
    useContext,
} from "solid-js";
import { Role } from "@draftgap/core/src/models/Role";
import {
    isRoleFilterUserChoiceActive,
    roleFilterAfterChampSelectEnd,
    roleFilterAfterReset,
} from "../utils/champ-select";

export function createDraftFiltersContext() {
    const [search, setSearch] = createSignal("");
    const [roleFilter, setRoleFilter] = createSignal<Role>();

    const [favouriteFilter, setFavouriteFilter] = createSignal(false);

    // While the League client syncs champ select, the role filter defaults to
    // the assigned position (see lcuRoleFilterDefault). A role the user picks
    // by hand sticks until champ select ends, as long as the filter still
    // shows it.
    let lcuRoleFilterSource: (() => Role | undefined) | undefined;
    const [roleFilterUserChoice, setRoleFilterUserChoice] = createSignal<{
        role: Role | undefined;
    }>();
    const roleFilterUserChosen = () =>
        isRoleFilterUserChoiceActive(roleFilterUserChoice(), roleFilter());

    function startLcuRoleFilterSync(source: () => Role | undefined) {
        lcuRoleFilterSource = source;
        setRoleFilterUserChoice(undefined);
    }

    function endLcuRoleFilterSync() {
        batch(() => {
            setRoleFilter(
                roleFilterAfterChampSelectEnd({
                    userChosen: roleFilterUserChosen(),
                    current: roleFilter(),
                }),
            );
            lcuRoleFilterSource = undefined;
            setRoleFilterUserChoice(undefined);
        });
    }

    function setRoleFilterByUser(role: Role | undefined) {
        batch(() => {
            setRoleFilter(role);
            if (lcuRoleFilterSource) setRoleFilterUserChoice({ role });
        });
    }

    function resetDraftFilters() {
        batch(() => {
            setSearch("");
            setRoleFilter(
                roleFilterAfterReset({
                    lcuActive: lcuRoleFilterSource !== undefined,
                    userChosen: roleFilterUserChosen(),
                    current: roleFilter(),
                    lcuDefault: lcuRoleFilterSource?.(),
                }),
            );
            setFavouriteFilter(false);
        });
    }

    return {
        search,
        setSearch,
        roleFilter,
        setRoleFilter,
        setRoleFilterByUser,
        roleFilterUserChosen,
        startLcuRoleFilterSync,
        endLcuRoleFilterSync,
        favouriteFilter,
        setFavouriteFilter,
        resetDraftFilters,
    };
}

export const DraftFiltersContext =
    createContext<ReturnType<typeof createDraftFiltersContext>>(undefined);

export function DraftFiltersProvider(props: { children: JSXElement }) {
    const ctx = createDraftFiltersContext();

    return (
        <DraftFiltersContext.Provider value={ctx}>
            {props.children}
        </DraftFiltersContext.Provider>
    );
}

export function useDraftFilters() {
    const useCtx = useContext(DraftFiltersContext);
    if (!useCtx) throw new Error("No DraftFiltersContext found");

    return useCtx;
}

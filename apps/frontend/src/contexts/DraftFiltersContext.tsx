import {
    JSXElement,
    batch,
    createContext,
    createSignal,
    useContext,
} from "solid-js";
import { Role } from "@draftgap/core/src/models/Role";
import { roleFilterAfterReset } from "../utils/champ-select";

export function createDraftFiltersContext() {
    const [search, setSearch] = createSignal("");
    const [roleFilter, setRoleFilter] = createSignal<Role>();

    const [favouriteFilter, setFavouriteFilter] = createSignal(false);

    // While the League client syncs champ select, the role filter defaults to
    // the selected ally's assigned position. A role the user picks by hand
    // sticks until the champ select ends.
    let lcuRoleFilterSource: (() => Role | undefined) | undefined;
    const [roleFilterUserChosen, setRoleFilterUserChosen] = createSignal(false);

    function setLcuRoleFilterSource(
        source: (() => Role | undefined) | undefined,
    ) {
        lcuRoleFilterSource = source;
        setRoleFilterUserChosen(false);
    }

    function setRoleFilterByUser(role: Role | undefined) {
        batch(() => {
            setRoleFilter(role);
            if (lcuRoleFilterSource) setRoleFilterUserChosen(true);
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
        setLcuRoleFilterSource,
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

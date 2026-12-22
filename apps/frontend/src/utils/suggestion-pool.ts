import { Suggestion } from "@draftgap/core/src/draft/suggestions";
import { suggestionKey } from "@draftgap/core/src/draft/landscape";

export type SuggestionPoolInput = {
    banned: ReadonlySet<string>;
    // The champion in every pick slot of both teams, as the analysis sees
    // them (a hover counts when hovers are analyzed).
    picked: readonly (string | undefined)[];
    // The champion in the selected pick slot. The list is suggesting its
    // replacement, so it stays a candidate.
    replacing: string | undefined;
    // Empty when the client is not connected: every champion counts as owned.
    owned: ReadonlySet<string>;
    // The favourite picks ("championKey:role") when the favourites filter is
    // on, undefined when it is off.
    favourites: ReadonlySet<string> | undefined;
};

// The champions nobody can pick any more.
export function unavailableChampions(
    input: Pick<SuggestionPoolInput, "banned" | "picked" | "replacing">,
) {
    const unavailable = new Set(input.banned);
    for (const championKey of input.picked) {
        if (championKey !== undefined && championKey !== input.replacing) {
            unavailable.add(championKey);
        }
    }
    return unavailable;
}

// Which suggestions are compared with each other for the verdict, the
// contenders and the edge over the field (describeSuggestions). The table
// only moves banned and unowned champions to the bottom, or dims them; here
// they are out, whatever their placement setting, so that a verdict is never
// about a champion that cannot be picked. With the favourites filter on, the
// pool is the favourites. The search box does not narrow the pool: it finds a
// row, it does not change what the row is compared with.
export function suggestionPool(input: SuggestionPoolInput) {
    const unavailable = unavailableChampions(input);
    return (suggestion: Suggestion) =>
        !unavailable.has(suggestion.championKey) &&
        (input.owned.size === 0 || input.owned.has(suggestion.championKey)) &&
        (input.favourites === undefined ||
            input.favourites.has(
                suggestionKey(suggestion.championKey, suggestion.role),
            ));
}

// A value that is computed when it is first read after one of its inputs
// changed, not whenever they change, and then kept until the next change.
// Inputs are compared by identity. Reading it inside a tracking scope tracks
// whatever `inputs` reads.
export function createLazy<Inputs extends readonly unknown[], Value>(
    inputs: () => Inputs,
    compute: (inputs: Inputs) => Value,
) {
    let last: { inputs: Inputs; value: Value } | undefined;
    return () => {
        const current = inputs();
        if (
            !last ||
            current.length !== last.inputs.length ||
            current.some((input, i) => input !== last!.inputs[i])
        ) {
            last = { inputs: current, value: compute(current) };
        }
        return last.value;
    };
}

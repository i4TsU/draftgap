import { Component, Show } from "solid-js";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import { useBuild } from "../../contexts/BuildContext";
import { ClientState, useLolClient } from "../../contexts/LolClientContext";
import { cn } from "../../utils/style";
import { lolmixClientSpellMismatch } from "./lolmix-layout";

// "Client has Flash + Teleport": only for the local player's own pick during
// champ select, and only when it differs from the pair the panel shows.
export const LolmixClientSpellHint: Component<{
    dataset: Dataset | undefined;
    recommended: number[] | undefined;
    class?: string;
}> = (props) => {
    const { clientState, localAllyIndex, localSpells } = useLolClient();
    const { buildPick } = useBuild();
    const mismatch = () => {
        const pick = buildPick();
        return lolmixClientSpellMismatch({
            champSelectActive: clientState() === ClientState.InChampSelect,
            showingLocalPick:
                pick?.team === "ally" && pick.index === localAllyIndex(),
            recommended: props.recommended,
            client: localSpells(),
        });
    };
    const names = () =>
        mismatch()
            ?.map(
                (id) =>
                    props.dataset?.summonerSpellData[id]?.name ?? `Spell ${id}`,
            )
            .join(" + ");

    return (
        <Show when={mismatch()}>
            <p class={cn("text-neutral-500", props.class)}>
                Client has {names()}
            </p>
        </Show>
    );
};

import { Component, For, Show } from "solid-js";
import { useLolClient } from "../../contexts/LolClientContext";
import { cn } from "../../utils/style";
import {
    LOLMIX_STAGE_CHOICES,
    lolmixLayoutStage,
    lolmixStageChoice,
    lolmixStageOverrideFor,
} from "./lolmix-layout";

// Auto / Champ select / In game. Auto follows the League client; without a
// client it shows the champ select layout. A manual choice lapses when the
// client moves to another stage.
export const LolmixStageBar: Component = () => {
    const { autoStage, stageOverride, setStageOverride, secondsLeft } =
        useLolClient();
    const choice = () => lolmixStageChoice(stageOverride()?.stage);
    const autoLabel = () =>
        lolmixLayoutStage(autoStage()) === "game" ? "in game" : "champ select";

    return (
        <div class="flex shrink-0 items-center gap-2">
            <Show when={secondsLeft() !== undefined}>
                <span
                    class="text-xs tabular-nums text-neutral-400"
                    title="Time left in this champ select phase"
                >
                    {secondsLeft()}s
                </span>
            </Show>
            <div
                class="flex rounded-md bg-neutral-950/50 p-0.5"
                role="radiogroup"
                aria-label="Panel layout"
            >
                <For each={LOLMIX_STAGE_CHOICES}>
                    {(item) => (
                        <button
                            type="button"
                            role="radio"
                            aria-checked={choice() === item.id}
                            aria-label={item.label}
                            title={
                                item.id === "auto"
                                    ? `${item.title}. Now: ${autoLabel()}.`
                                    : item.title
                            }
                            class={cn(
                                "rounded px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide transition",
                                choice() === item.id
                                    ? "bg-neutral-700 text-neutral-100"
                                    : "text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200",
                            )}
                            onClick={() =>
                                setStageOverride(
                                    lolmixStageOverrideFor(item.id),
                                )
                            }
                        >
                            {item.label}
                        </button>
                    )}
                </For>
            </div>
        </div>
    );
};

import { Component, Show } from "solid-js";
import { cn } from "../../utils/style";
import { LolmixShape, lolmixShapeTag } from "./lolmix-evidence";

/**
 * "split" or "open" beside a decision whose pick is a real choice. Renders
 * nothing for a settled or lean decision.
 */
export const LolmixShapeTag: Component<{
    shape: LolmixShape | null | undefined;
    class?: string;
}> = (props) => (
    <Show when={lolmixShapeTag(props.shape)}>
        {(tag) => (
            <span
                class={cn(
                    "rounded-sm border border-neutral-700 px-1 text-[10px] font-medium uppercase leading-4 tracking-wide text-neutral-400",
                    props.class,
                )}
                title={tag().title}
            >
                {tag().label}
            </span>
        )}
    </Show>
);

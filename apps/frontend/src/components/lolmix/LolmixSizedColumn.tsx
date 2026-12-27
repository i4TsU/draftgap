import { Component, Index, createSignal, onCleanup, onMount } from "solid-js";
import {
    lolmixRowSize,
    type LolmixLayoutBlock,
    type LolmixLayoutStage,
    type LolmixRowSize,
} from "./lolmix-layout";

// A column of layout blocks. It measures its own width so its blocks use the
// biggest size that fits (see lolmixRowSize). `render` draws one block; its
// props change in place, so a resize does not mount a block again.
export const LolmixSizedColumn: Component<{
    stage: LolmixLayoutStage;
    blocks: LolmixLayoutBlock[];
    render: Component<{ block: LolmixLayoutBlock; size: LolmixRowSize }>;
}> = (props) => {
    let element: HTMLDivElement | undefined;
    const [width, setWidth] = createSignal<number>();
    onMount(() => {
        if (!element || typeof ResizeObserver === "undefined") return;
        const observer = new ResizeObserver((entries) =>
            setWidth(entries[0]?.contentRect.width),
        );
        observer.observe(element);
        onCleanup(() => observer.disconnect());
    });
    const size = () => lolmixRowSize({ stage: props.stage, width: width() });

    return (
        <div ref={element} class="@container flex min-w-0 flex-col gap-2">
            <Index each={props.blocks}>
                {(block) => {
                    const Render = props.render;
                    return <Render block={block()} size={size()} />;
                }}
            </Index>
        </div>
    );
};

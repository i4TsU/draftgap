import { Icon } from "solid-heroicons";
import { chevronRight } from "solid-heroicons/solid";
import { Component, JSX, Show } from "solid-js";
import { cn } from "../../utils/style";

// A collapsible block whose content mounts only while open.
export const LolmixDisclosure: Component<{
    title: string;
    summary?: string;
    open: boolean;
    onToggle: (open: boolean) => void;
    class?: string;
    children: JSX.Element;
}> = (props) => (
    <section class={cn("flex flex-col gap-2", props.class)}>
        <button
            type="button"
            aria-expanded={props.open}
            class="flex w-full min-w-0 items-center gap-2 rounded-md px-1 py-1 text-left text-neutral-400 transition hover:bg-neutral-800/50 hover:text-neutral-200"
            onClick={() => props.onToggle(!props.open)}
        >
            <Icon
                path={chevronRight}
                class={cn(
                    "h-3.5 w-3.5 shrink-0 transition",
                    props.open && "rotate-90",
                )}
            />
            <span class="text-[11px] font-semibold uppercase tracking-wide">
                {props.title}
            </span>
            <Show when={props.summary}>
                <span class="min-w-0 truncate text-[11px] text-neutral-500">
                    {props.summary}
                </span>
            </Show>
        </button>
        <Show when={props.open}>{props.children}</Show>
    </section>
);

import { Placement } from "@popperjs/core";
import {
    Accessor,
    JSX,
    createRoot,
    getOwner,
    onCleanup,
    onMount,
    untrack,
} from "solid-js";
import { useTooltip } from "../contexts/TooltipContext";

type HelpPopoverParams = {
    content: JSX.Element;
    placement?: Placement;
    delay?: number;
};

export function tooltip(
    el: HTMLElement,
    accessor: Accessor<HelpPopoverParams>,
) {
    const {
        setPopoverContent,
        setPopoverPlacement,
        popoverTarget,
        setPopoverTarget,
        setPopoverVisible,
    } = useTooltip();

    const owner = getOwner();
    let timeout: NodeJS.Timeout | undefined;
    let disposeContent: (() => void) | undefined;

    const dropContent = () => {
        clearTimeout(timeout);
        disposeContent?.();
        disposeContent = undefined;
    };

    const onHover = (e: MouseEvent) => {
        dropContent();
        // Reading the params builds the content, which keeps following the
        // signals it reads. An event handler has no owner, so without a root of
        // its own the content would never be disposed: it would still be
        // running when the component around the element is gone, and throw on
        // reading the accessor of a <Show> that is off by then. The element's
        // owner makes Solid update the components around it before the content.
        const { content, placement, delay } = createRoot((dispose) => {
            disposeContent = dispose;
            return accessor();
        }, owner);
        const target = e.target as HTMLElement;

        timeout = setTimeout(() => {
            setPopoverContent(content);
            setPopoverPlacement(placement ?? "top");
            setPopoverTarget(target);
            setPopoverVisible(true);
        }, delay ?? 300);
    };

    const onHoverLeave = () => {
        setPopoverVisible(false);
        dropContent();
    };

    onMount(() => {
        el.addEventListener("mouseleave", onHoverLeave);
        el.addEventListener("mouseenter", onHover);
    });

    onCleanup(() => {
        el.removeEventListener("mouseleave", onHoverLeave);
        el.removeEventListener("mouseenter", onHover);
        dropContent();
        // An element that is taken away under the pointer never gets a
        // mouseleave, and its tooltip would stay on the screen.
        if (untrack(popoverTarget) === el) setPopoverVisible(false);
    });
}

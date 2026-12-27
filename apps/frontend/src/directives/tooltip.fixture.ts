import {
    Show,
    children,
    createComponent,
    createEffect,
    createMemo,
    createRenderEffect,
    createRoot,
    createSignal,
    type JSX,
} from "solid-js";
import {
    TooltipContext,
    createTooltipContext,
} from "../contexts/TooltipContext";
import { tooltip } from "./tooltip";

/**
 * A table row that shows a cell while it has a standing, as in DraftTable, and
 * something outside the row that reads the same signal. The cell's tooltip reads
 * the accessor of the `<Show>` around the cell, in the two ways JSX compiles
 * to: a memo (what `<For>` makes) and a render effect (what text makes).
 */
export function mountRow() {
    const tooltips = createTooltipContext();
    const cell = new EventTarget() as HTMLElement;
    const [standing, setStanding] = createSignal<number | undefined>(1);
    const seen = { tooltip: [] as number[], line: [] as unknown[] };

    const tooltipContent = (value: () => number) => {
        const rows = createMemo(() => value());
        createRenderEffect(() => {
            value();
            seen.tooltip.push(rows());
        });
        return rows as unknown as JSX.Element;
    };

    const dispose = createRoot((dispose) => {
        createComponent(TooltipContext.Provider, {
            value: tooltips,
            get children() {
                const row = children(() =>
                    Show({
                        get when() {
                            return standing();
                        },
                        children: (value) => {
                            tooltip(cell, () => ({
                                content: tooltipContent(value),
                                delay: 0,
                            }));
                            return "cell";
                        },
                    }),
                );
                createEffect(row);
                createEffect(() => seen.line.push(standing()));
                return undefined as unknown as JSX.Element;
            },
        });
        return dispose;
    });

    return {
        seen,
        setStanding,
        isTooltipVisible: tooltips.popoverVisible,
        enter: () => cell.dispatchEvent(new Event("mouseenter")),
        leave: () => cell.dispatchEvent(new Event("mouseleave")),
        dispose,
    };
}

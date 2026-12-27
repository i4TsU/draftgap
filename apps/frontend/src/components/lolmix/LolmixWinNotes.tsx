import { Component, Index, Show, createMemo } from "solid-js";
import type { LolmixAnalyzeResponse } from "../../api/lolmix-api";
import type { LolmixWinTables } from "../../api/lolmix-win-tables";
import type { LolmixWinContext } from "./lolmix-win";
import { lolmixWinNotes } from "./lolmix-win-notes";

// One quiet line each for a page that could not be used and for the notes that
// change how a number should be read (lolmix-win-notes.ts). Nothing at all
// when there is nothing to say.
export const LolmixWinNotes: Component<{
    data: LolmixAnalyzeResponse;
    block: LolmixWinTables;
    ctx: LolmixWinContext;
    // Champ select, where no items are shown.
    pregame: boolean;
}> = (props) => {
    const notes = createMemo(() =>
        lolmixWinNotes(props.data, props.block, props.ctx, props.pregame),
    );
    return (
        <Show when={notes().length > 0}>
            <div class="flex flex-col gap-0.5 border-t border-neutral-800 pt-1.5 text-[11px] leading-snug text-neutral-400">
                <Index each={notes()}>
                    {(note) => <p title={note().title}>{note().text}</p>}
                </Index>
            </div>
        </Show>
    );
};

import { Component } from "solid-js";
import type { LolmixAnalyzeResponse } from "../../api/lolmix-api";
import type { LolmixWinTables } from "../../api/lolmix-win-tables";
import type { LolmixWinContext } from "./lolmix-win";

// One quiet line each for what went wrong or needs saying: a filter page that
// did not load (`block.pages.failed` and the response's `warnings` with slot
// "keystone" or "first_item") and the block's `notes` that matter to a reader.
// Not drawn yet: the win-rate panel leaves this place for it, last in the
// panel. It has to render nothing when there is nothing to say.
export const LolmixWinNotes: Component<{
    data: LolmixAnalyzeResponse;
    block: LolmixWinTables;
    ctx: LolmixWinContext;
}> = () => null;

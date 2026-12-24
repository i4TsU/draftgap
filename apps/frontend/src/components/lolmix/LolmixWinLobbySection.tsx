import { Component } from "solid-js";
import type { LolmixWinTables } from "../../api/lolmix-win-tables";
import type { LolmixWinDisclosure } from "./LolmixWinTable";
import type { LolmixLayoutStage } from "./lolmix-layout";
import type { LolmixWinContext } from "./lolmix-win";

// "Against this lobby": the options of the "all" view (all games of the
// champion, keystones mixed) whose difference moves notably against one of
// these enemies or on average. Not drawn yet: the win-rate panel leaves this
// place for it, full width below the build. It has to render nothing at all
// when no row is notable.
//
// Rows of the "all" view carry the shifts: lolmixWinTableFor(block, "all",
// decision, ctx) gives each row a `lobby` (per-enemy shifts, the average, and
// `mark` when something is notable).
export const LolmixWinLobbySection: Component<{
    block: LolmixWinTables;
    ctx: LolmixWinContext;
    stage: LolmixLayoutStage;
    disclosure: LolmixWinDisclosure;
}> = () => null;

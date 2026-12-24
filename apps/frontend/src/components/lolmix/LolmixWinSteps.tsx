import { Component } from "solid-js";
import type {
    LolmixWinBuild,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import type { LolmixWinDisclosure } from "./LolmixWinTable";
import type { LolmixLayoutStage, LolmixRowSize } from "./lolmix-layout";
import type { LolmixWinContext } from "./lolmix-win";

// The steps of the shown build in play order: summoners, starter, (support
// item), first item, boots, second to fourth item, skill order, first levels.
// Not drawn yet: the win-rate panel leaves this place for it (the side column
// in champ select, the main column in game).
//
// `build.steps` has the pick, the tied rows and the most picked row of every
// step, and `step.view` names the games its numbers are from
// (lolmixWinViewLabel). A step opens its full table with LolmixWinFullTable
// and `disclosure`, keyed by lolmixWinTableId(step.view, step.decision).
export const LolmixWinSteps: Component<{
    block: LolmixWinTables;
    build: LolmixWinBuild;
    ctx: LolmixWinContext;
    stage: LolmixLayoutStage;
    // The size its column fits (lolmixRowSize).
    size: LolmixRowSize;
    disclosure: LolmixWinDisclosure;
}> = () => null;

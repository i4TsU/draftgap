import type {
    LolmixAnalyzeResponse,
    LolmixResponseEnemy,
} from "../../api/lolmix-api";

// The small signed number on an enemy chip: how the champion does against that
// enemy compared with its other games. Only a clear difference gets a number.

export type LolmixEnemyStanding = {
    direction: "higher" | "lower";
    // "+1.8" or "−1.8", in win-rate points.
    text: string;
};

export type LolmixEnemyChip = {
    standing: LolmixEnemyStanding | undefined;
    // Undefined without data for this enemy.
    title: string | undefined;
};

export function lolmixEnemyChip(
    data: Pick<LolmixAnalyzeResponse, "champion_name" | "matchup_outlook">,
    enemy: LolmixResponseEnemy,
): LolmixEnemyChip {
    const outlook = data.matchup_outlook?.enemies.find(
        (entry) =>
            entry.slot === enemy.slot &&
            (entry.champion_id === undefined ||
                entry.champion_id === enemy.champion_id),
    );
    if (!outlook) return { standing: undefined, title: undefined };

    const name = enemy.champion_name ?? "this enemy";
    const points = Math.abs(outlook.shrunk_delta * 100).toFixed(1);
    const { standing } = outlook;
    // A difference that rounds to nothing is not worth a number.
    const clear =
        (standing === "higher" || standing === "lower") && points !== "0.0";
    const record = [
        outlook.wr !== undefined
            ? `${data.champion_name} wins ${(outlook.wr * 100).toFixed(1)}% vs ${name}`
            : `${data.champion_name} vs ${name}`,
        outlook.n !== undefined
            ? `${Math.round(outlook.n).toLocaleString()} games`
            : undefined,
    ];
    const comparison =
        standing === "too_few_games"
            ? "too few games to compare"
            : clear
              ? `about ${points} points ${standing} than in its other games, allowing for the number of games`
              : "no clear difference from its other games";

    return {
        standing: clear
            ? {
                  direction: standing,
                  text: `${standing === "higher" ? "+" : "−"}${points}`,
              }
            : undefined,
        title: [...record, comparison].filter(Boolean).join(" · "),
    };
}

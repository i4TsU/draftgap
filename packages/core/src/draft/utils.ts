import { Dataset } from "../models/dataset/Dataset";
import { pairStatsIndex } from "../models/dataset/PackedPairStats";
import { Role } from "../models/Role";

export function getStats(
    dataset: Dataset,
    championKey: string,
    role: Role,
): { wins: number; games: number };
export function getStats(
    dataset: Dataset,
    championKey: string,
    role: Role,
    type: "duo",
    role2: Role,
    championKey2: string,
): { wins: number; games: number };
export function getStats(
    dataset: Dataset,
    championKey: string,
    role: Role,
    type: "matchup",
    role2: Role,
    championKey2: string,
): { wins: number; games: number };
export function getStats(
    dataset: Dataset,
    championKey: string,
    role: Role,
    type?: "matchup" | "duo",
    matchupDuoRole?: Role,
    matchupDuoChampionKey?: string,
) {
    if (!type) {
        return (
            dataset.championData[championKey]?.statsByRole[role] ?? {
                wins: 0,
                games: 0,
            }
        );
    }

    const { pairs } = dataset;
    if (pairs) {
        const champion = pairs.indexByChampion[championKey];
        const champion2 = pairs.indexByChampion[matchupDuoChampionKey!];
        if (champion === undefined || champion2 === undefined) {
            return { wins: 0, games: 0 };
        }
        const at = pairStatsIndex(
            pairs.championCount,
            type,
            champion,
            role,
            champion2,
            matchupDuoRole!,
        );
        return { wins: pairs.wins[at], games: pairs.games[at] };
    }

    if (type === "matchup") {
        matchupDuoRole = matchupDuoRole!;
        matchupDuoChampionKey = matchupDuoChampionKey!;
        return (
            dataset.championData[championKey]?.statsByRole[role]?.matchup[
                matchupDuoRole
            ][matchupDuoChampionKey] ?? {
                wins: 0,
                games: 0,
            }
        );
    } else {
        matchupDuoRole = matchupDuoRole!;
        matchupDuoChampionKey = matchupDuoChampionKey!;

        return (
            dataset.championData[championKey]?.statsByRole[role].synergy[
                matchupDuoRole
            ][matchupDuoChampionKey] ?? {
                wins: 0,
                games: 0,
            }
        );
    }
}

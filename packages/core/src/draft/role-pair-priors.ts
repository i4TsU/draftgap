import { Role } from "../models/Role";
import { priorGamesByRiskLevel } from "../risk/risk-level";

export type RolePairKey = `${Role}-${Role}`;

export function rolePairKey(roleA: Role, roleB: Role) {
    return roleA <= roleB
        ? (`${roleA}-${roleB}` as const)
        : (`${roleB}-${roleA}` as const);
}

// The tables below hold games at the "medium" risk level. Other risk levels
// scale every entry by priorGames / ROLE_PAIR_PRIOR_REFERENCE_GAMES.
export const ROLE_PAIR_PRIOR_REFERENCE_GAMES = priorGamesByRiskLevel.medium;

// Measured, not tuned. Each value is K = 0.25 / tau^2, where tau is the
// random-effects (DerSimonian-Laird) spread of the true win rate deviations
// for that role pair, so a cell with n games is shrunk by n / (n + K). Pairs
// that carry more real signal (lanes, the 2v2 bot lane) get a smaller K and so
// keep more of their observed deviation. Measured on the 30-day dataset of
// 2026-12-11 (patch 16.24.1) and rounded to two significant figures.
// Regenerate with apps/dataset/src/role-pair-priors.ts.
export const MATCHUP_PRIOR_GAMES = {
    [rolePairKey(Role.Top, Role.Top)]: 530,
    [rolePairKey(Role.Middle, Role.Middle)]: 690,
    [rolePairKey(Role.Support, Role.Support)]: 1300,
    [rolePairKey(Role.Bottom, Role.Support)]: 1400,
    [rolePairKey(Role.Jungle, Role.Jungle)]: 1400,
    [rolePairKey(Role.Bottom, Role.Bottom)]: 1600,
    [rolePairKey(Role.Jungle, Role.Middle)]: 1900,
    [rolePairKey(Role.Jungle, Role.Support)]: 2000,
    [rolePairKey(Role.Jungle, Role.Bottom)]: 2700,
    [rolePairKey(Role.Top, Role.Jungle)]: 2800,
    [rolePairKey(Role.Middle, Role.Support)]: 3100,
    [rolePairKey(Role.Middle, Role.Bottom)]: 3300,
    [rolePairKey(Role.Top, Role.Middle)]: 3700,
    [rolePairKey(Role.Top, Role.Bottom)]: 4100,
    [rolePairKey(Role.Top, Role.Support)]: 4300,
} as Readonly<Record<RolePairKey, number>>;

// Same method and dataset as MATCHUP_PRIOR_GAMES. A team holds one champion
// per role, so there are only the ten cross-role duo pairs.
export const DUO_PRIOR_GAMES = {
    [rolePairKey(Role.Bottom, Role.Support)]: 1700,
    [rolePairKey(Role.Jungle, Role.Middle)]: 4100,
    [rolePairKey(Role.Jungle, Role.Bottom)]: 5500,
    [rolePairKey(Role.Middle, Role.Bottom)]: 6800,
    [rolePairKey(Role.Top, Role.Jungle)]: 7200,
    [rolePairKey(Role.Jungle, Role.Support)]: 7800,
    [rolePairKey(Role.Middle, Role.Support)]: 11000,
    [rolePairKey(Role.Top, Role.Bottom)]: 17000,
    [rolePairKey(Role.Top, Role.Middle)]: 19000,
    [rolePairKey(Role.Top, Role.Support)]: 23000,
} as Readonly<Partial<Record<RolePairKey, number>>>;

export function getMatchupPriorGames(
    allyRole: Role,
    enemyRole: Role,
    priorGames: number,
) {
    return (
        (MATCHUP_PRIOR_GAMES[rolePairKey(allyRole, enemyRole)] * priorGames) /
        ROLE_PAIR_PRIOR_REFERENCE_GAMES
    );
}

export function getDuoPriorGames(roleA: Role, roleB: Role, priorGames: number) {
    const games = DUO_PRIOR_GAMES[rolePairKey(roleA, roleB)];
    // Two allies never share a role; keep the plain prior for that case.
    if (games === undefined) return priorGames;
    return (games * priorGames) / ROLE_PAIR_PRIOR_REFERENCE_GAMES;
}

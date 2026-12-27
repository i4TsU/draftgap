// Small synthetic datasets for the draft tests. No real data: every number
// comes from the arguments or from the seeded generator below.
import { defaultChampionRoleData } from "../../models/dataset/ChampionRoleData";
import { Dataset } from "../../models/dataset/Dataset";
import { Role, ROLES } from "../../models/Role";
import { ratingToWinrate } from "../../rating/ratings";

export type Slot = { key: string; role: Role };

export type SyntheticChampion = {
    key: string;
    // 30-day games per role; a role that is left out has none.
    games: Partial<Record<Role, number>>;
    // Own strength per role, in rating. Defaults to 0 (a 50% win rate).
    base?: Partial<Record<Role, number>>;
};

export type SyntheticOptions = {
    champions: readonly SyntheticChampion[];
    // Games of a pair cell, the same on both pages. Defaults to 0.
    pairGames?: (a: Slot, b: Slot, kind: "matchup" | "duo") => number;
    // The real effect of the pair, in rating. For a matchup it is a's effect
    // against b; the builder asks once per pair and mirrors it.
    effect?: (a: Slot, b: Slot, kind: "matchup" | "duo") => number;
    // Wins of a pair cell out of its games at the rate the bases and the
    // effect give. Defaults to games * rate; pass a seeded draw for cells
    // with sampling noise.
    wins?: (games: number, rate: number) => number;
    version?: string;
};

// mulberry32: a deterministic generator with a normal variate.
export function seeded(seed: number) {
    let state = seed >>> 0;
    const uniform = () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const normal = () => {
        const u = Math.max(uniform(), 1e-12);
        return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * uniform());
    };
    // Wins out of n games at rate p: exact for small n, normal otherwise.
    const binomial = (n: number, p: number) => {
        if (n < 50) {
            let wins = 0;
            for (let i = 0; i < n; i++) if (uniform() < p) wins++;
            return wins;
        }
        const wins = Math.round(n * p + Math.sqrt(n * p * (1 - p)) * normal());
        return Math.max(0, Math.min(n, wins));
    };
    return { uniform, normal, binomial };
}

function slotsOf(champions: readonly SyntheticChampion[]) {
    return champions.flatMap((champion) =>
        ROLES.filter((role) => (champion.games[role] ?? 0) > 0).map(
            (role): Slot => ({ key: champion.key, role }),
        ),
    );
}

export function syntheticDataset(options: SyntheticOptions) {
    const dataset: Dataset = {
        version: options.version ?? "synthetic",
        date: "2026-01-01",
        championData: {},
        itemData: {},
        runeData: {},
        runePathData: {},
        statShardData: {},
        summonerSpellData: {},
    };
    const base = new Map<string, number>();
    for (const champion of options.champions) {
        const statsByRole = Object.fromEntries(
            ROLES.map((role) => [role, defaultChampionRoleData()]),
        ) as Dataset["championData"][string]["statsByRole"];
        for (const role of ROLES) {
            const games = champion.games[role] ?? 0;
            const rating = champion.base?.[role] ?? 0;
            base.set(`${champion.key}:${role}`, rating);
            statsByRole[role].games = games;
            statsByRole[role].wins = games * ratingToWinrate(rating);
        }
        dataset.championData[champion.key] = {
            id: champion.key,
            key: champion.key,
            name: champion.key,
            i18n: {},
            statsByRole,
        };
    }

    const won = options.wins ?? ((games: number, rate: number) => games * rate);
    const slots = slotsOf(options.champions);
    for (let i = 0; i < slots.length; i++) {
        for (let j = i + 1; j < slots.length; j++) {
            const a = slots[i]!;
            const b = slots[j]!;
            if (a.key === b.key) continue;
            const baseA = base.get(`${a.key}:${a.role}`)!;
            const baseB = base.get(`${b.key}:${b.role}`)!;
            const pageA = dataset.championData[a.key]!.statsByRole[a.role];
            const pageB = dataset.championData[b.key]!.statsByRole[b.role];

            const matchupGames = options.pairGames?.(a, b, "matchup") ?? 0;
            if (matchupGames > 0) {
                const rate = ratingToWinrate(
                    baseA - baseB + (options.effect?.(a, b, "matchup") ?? 0),
                );
                const wins = won(matchupGames, rate);
                pageA.matchup[b.role][b.key] = {
                    championKey: b.key,
                    games: matchupGames,
                    wins,
                };
                pageB.matchup[a.role][a.key] = {
                    championKey: a.key,
                    games: matchupGames,
                    wins: matchupGames - wins,
                };
            }

            if (a.role === b.role) continue;
            const duoGames = options.pairGames?.(a, b, "duo") ?? 0;
            if (duoGames > 0) {
                const rate = ratingToWinrate(
                    baseA + baseB + (options.effect?.(a, b, "duo") ?? 0),
                );
                const wins = won(duoGames, rate);
                pageA.synergy[b.role][b.key] = {
                    championKey: b.key,
                    games: duoGames,
                    wins,
                };
                pageB.synergy[a.role][a.key] = {
                    championKey: a.key,
                    games: duoGames,
                    wins,
                };
            }
        }
    }
    return dataset;
}

// A field of champions with seeded strengths, games and pair effects: `perRole`
// champions in each role, each also playing the next role with a tenth of
// its games.
export function syntheticField(seed: number, perRole = 6) {
    const random = seeded(seed);
    const champions: SyntheticChampion[] = ROLES.flatMap((role) =>
        Array.from({ length: perRole }, (_, i) => {
            const games = Math.round(8000 + random.uniform() * 60000);
            const second = ((role + 1) % ROLES.length) as Role;
            return {
                key: `c${role}${i}`,
                games: { [role]: games, [second]: Math.round(games / 10) },
                base: {
                    [role]: random.normal() * 12,
                    [second]: random.normal() * 12,
                },
            };
        }),
    );
    return syntheticDataset({
        champions,
        pairGames: () => Math.round(100 + random.uniform() * 4000),
        effect: () => random.normal() * 15,
    });
}

// A current-patch dataset for a 30-day one: `share` of each champion-role's
// games, with a seeded drift of its win rate. Pair tables are dropped, as in
// the published current-patch dataset.
export function currentPatchOf(dataset: Dataset, share = 0.4, seed = 1) {
    const random = seeded(seed);
    const current = structuredClone(dataset);
    for (const champion of Object.values(current.championData)) {
        for (const role of ROLES) {
            const stats = champion.statsByRole[role];
            const rate =
                stats.games > 0
                    ? stats.wins / stats.games + random.normal() * 0.01
                    : 0.5;
            stats.games = Math.round(stats.games * share);
            stats.wins = stats.games * Math.max(0.05, Math.min(0.95, rate));
            for (const other of ROLES) {
                stats.matchup[other] = {};
                stats.synergy[other] = {};
            }
        }
    }
    return current;
}

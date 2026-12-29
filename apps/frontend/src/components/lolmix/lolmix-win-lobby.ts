import type {
    LolmixWinBuild,
    LolmixWinDecision,
    LolmixWinTableRow,
    LolmixWinTables,
} from "../../api/lolmix-win-tables";
import { formatLolmixCount, formatLolmixMinPickRate } from "./lolmix-display";
import {
    LOLMIX_WIN_DECISION_LABEL,
    formatLolmixWinGames,
    isLolmixWinUnderCutoff,
    lolmixWinLobby,
    lolmixWinRowIdentity,
    lolmixWinView,
    type LolmixWinContext,
    type LolmixWinIcon,
    type LolmixWinNumber,
} from "./lolmix-win";

// "Against this lobby": the options of the "all" view whose difference moves
// notably against one of these enemies, or on average over them. Only that
// view has the numbers, because matchup pages cannot be filtered by keystone
// or item.
//
// Listed: a shift the server calls notable (outside its margin) that rests on
// enough games and does not round to nothing, on a row that is an option and
// above the cutoff. An average counts as low sample when every shift in it does.
// Everything else is left to the full table over all games.

// Rows the section shows before "more", over all groups. A lobby can move
// twenty options; the largest few are the finding, the rest is reference.
export const LOLMIX_WIN_LOBBY_ROWS = 8;
// An option of the shown build comes before larger shifts of other options
// from half a point on, where the app's win-rate scale starts to colour.
export const LOLMIX_WIN_LOBBY_BUILD_SHIFT = 0.005;

export type LolmixWinLobbyShift = {
    // The enemy's slot, or "average".
    key: string;
    // "vs Viego", "average", "average of 3" when the row has too
    // few games against the others.
    label: string;
    number: LolmixWinNumber;
    // "9.5k"; for an average the range over its enemies, "8.8k–32k each".
    gamesText: string | undefined;
    title: string;
};

export type LolmixWinLobbyRow = {
    key: string;
    name: string;
    icons: LolmixWinIcon[];
    // The shown build takes this option.
    inBuild: boolean;
    // Shown before "more".
    first: boolean;
    // The average first, then the enemies, largest shift first.
    shifts: LolmixWinLobbyShift[];
};

export type LolmixWinLobbyGroup = {
    decision: LolmixWinDecision;
    label: string;
    // The build's option first, then the largest shifts.
    rows: LolmixWinLobbyRow[];
};

export type LolmixWinLobbyModel = {
    groups: LolmixWinLobbyGroup[];
    // Rows beyond the first LOLMIX_WIN_LOBBY_ROWS, over all groups.
    moreCount: number;
    // A row is an option of the shown build.
    hasBuildRows: boolean;
    // What the numbers are, once.
    sourceText: string;
    title: string;
};

// The order is the number shown, up or down. The margin decides only whether a
// shift is listed (`notable`).
function size(number: LolmixWinNumber) {
    return Math.abs(number.value);
}

function rowSize(row: LolmixWinLobbyRow) {
    return Math.max(...row.shifts.map((shift) => size(shift.number)));
}

function rowShifts(
    row: LolmixWinTableRow,
    ctx: LolmixWinContext,
): LolmixWinLobbyShift[] {
    const lobby = lolmixWinLobby(row, ctx);
    if (!lobby) return [];
    const shifts = lobby.enemies
        .filter(
            (entry) =>
                entry.notable &&
                !entry.lowSample &&
                entry.shift.direction !== "flat",
        )
        .sort((a, b) => size(b.shift) - size(a.shift))
        .map(
            (entry): LolmixWinLobbyShift => ({
                key: entry.slot,
                label: `vs ${entry.enemy}`,
                number: entry.shift,
                gamesText: entry.gamesText,
                title: entry.title,
            }),
        );
    const average = lobby.average;
    if (
        average?.notable &&
        average.direction !== "flat" &&
        lobby.enemies.some((entry) => !entry.lowSample)
    ) {
        const games = lobby.enemies
            .map((entry) => entry.games)
            .filter((n): n is number => n !== undefined);
        const averaged = average.enemies ?? lobby.enemies.length;
        const least = formatLolmixWinGames(Math.min(...games));
        const most = formatLolmixWinGames(Math.max(...games));
        shifts.unshift({
            key: "average",
            label:
                averaged < ctx.enemies.length
                    ? `average of ${averaged}`
                    : "average",
            number: average,
            gamesText:
                games.length === 0
                    ? undefined
                    : least === most
                      ? `${least} each`
                      : `${least}–${most} each`,
            title: lobby.title,
        });
    }
    return shifts;
}

// decisions: the only decisions to report, when given (champ select reports
// what is set before the game).
export function lolmixWinLobbySection(
    block: LolmixWinTables,
    build: LolmixWinBuild | undefined,
    ctx: LolmixWinContext,
    decisions?: readonly LolmixWinDecision[],
): LolmixWinLobbyModel | undefined {
    const inBuild = new Set(
        (build?.steps ?? []).map((step) => `${step.decision}/${step.pick.key}`),
    );
    if (build) inBuild.add(`keystone/${build.keystone_id}`);

    const groups = (lolmixWinView(block, "all")?.tables ?? []).flatMap(
        (table): LolmixWinLobbyGroup[] => {
            if (decisions && !decisions.includes(table.decision)) return [];
            const rows = table.rows
                .filter(
                    (row) =>
                        !isLolmixWinUnderCutoff(row) &&
                        row.marks.length === 0 &&
                        (row.lobby?.notable ||
                            row.vs.some((entry) => entry.notable)),
                )
                .map((row): LolmixWinLobbyRow => {
                    const identity = lolmixWinRowIdentity(
                        table.decision,
                        row,
                        ctx,
                    );
                    return {
                        key: row.key,
                        name: identity.name,
                        icons: identity.icons,
                        inBuild: inBuild.has(`${table.decision}/${row.key}`),
                        first: false,
                        shifts: rowShifts(row, ctx),
                    };
                })
                .filter((row) => row.shifts.length > 0)
                .sort((a, b) => {
                    if (a.inBuild !== b.inBuild) return a.inBuild ? -1 : 1;
                    return rowSize(b) - rowSize(a);
                });
            if (rows.length === 0) return [];
            return [
                {
                    decision: table.decision,
                    label: LOLMIX_WIN_DECISION_LABEL[table.decision],
                    rows,
                },
            ];
        },
    );
    if (groups.length === 0) return;
    const all = groups.flatMap((group) => group.rows);
    const leads = (row: LolmixWinLobbyRow) =>
        row.inBuild &&
        row.shifts.some(
            (shift) => size(shift.number) >= LOLMIX_WIN_LOBBY_BUILD_SHIFT,
        );
    for (const row of [...all]
        .sort(
            (a, b) =>
                Number(leads(b)) - Number(leads(a)) ||
                rowSize(b) - rowSize(a),
        )
        .slice(0, LOLMIX_WIN_LOBBY_ROWS)) {
        row.first = true;
    }
    return {
        groups,
        moreCount: all.filter((row) => !row.first).length,
        hasBuildRows: groups.some((group) =>
            group.rows.some((row) => row.inBuild),
        ),
        sourceText: `all ${ctx.championName} games, keystones mixed · the shift compares games against that enemy with ${ctx.championName}'s other games`,
        title: `Shifts outside their 95% margin, on at least ${formatLolmixCount(ctx.floor)} games${ctx.minShare > 0 ? `, of options with at least a ${formatLolmixMinPickRate(ctx.minShare)} pick rate` : ""}. Many are compared, so a few of them lie outside their margin by chance.`,
    };
}

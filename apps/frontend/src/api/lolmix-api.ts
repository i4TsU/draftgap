import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import { Role } from "@draftgap/core/src/models/Role";
import type { Team } from "@draftgap/core/src/models/Team";
import {
    parseLolmixBuildPlan,
    type LolmixBuildPlan,
} from "./lolmix-build-plan";
import {
    parseLolmixMatchupOutlook,
    type LolmixMatchupOutlook,
} from "./lolmix-matchup-outlook";
import {
    parseLolmixRuneRecommendation,
    type LolmixRuneRecommendation,
} from "./lolmix-rune-recommendation";
import {
    parseLolmixWinTables,
    type LolmixWinPath,
    type LolmixWinTables,
} from "./lolmix-win-tables";

export const LOLMIX_DEFAULT_PORT = 8765;
export const LOLMIX_DEFAULT_HOST = "127.0.0.1";
export const LOLMIX_DEFAULT_TIER = "all";
export const LOLMIX_DEFAULT_PATCH = "30";
export const LOLMIX_DEFAULT_TOP_N = 8;
// For the whole request, the response's body included. LoLMix stops fetching
// some seconds before this (its REQUEST_BUDGET_S), so change them together.
export const LOLMIX_REQUEST_TIMEOUT_MS = 20_000;

export const LOLMIX_RECOMMENDATION_SECTIONS = [
    "summoners",
    "rune_page",
    "keystones",
    "runes_primary",
    "runes_secondary",
    "stat_shards",
    "skill_early",
    "starters",
    "first_completed_item",
    "boots",
    "second_item",
    "third_item",
    "fourth_item",
    "winning_items",
    "skill_order",
    "full_build",
] as const;

// Request-only names: they ask the server for top-level blocks (`build_plan`,
// `win_tables`) and never name a renderable section. Older servers may echo
// them back as empty sections, which parseLolmixResponse drops. `win_tables`
// is the one name that costs the server Lolalytics pages of its own: up to six
// for a request, each cached for a day. Another first item of the player's can
// add its page to those already fetched.
export const LOLMIX_PSEUDO_SECTIONS = ["build_plan", "win_tables"] as const;

export type LolmixLane = "top" | "jungle" | "middle" | "bottom" | "support";
export type LolmixSectionName = (typeof LOLMIX_RECOMMENDATION_SECTIONS)[number];
export type LolmixPseudoSectionName = (typeof LOLMIX_PSEUDO_SECTIONS)[number];
export type LolmixRequestSectionName =
    | LolmixSectionName
    | LolmixPseudoSectionName;

export const LOLMIX_REQUEST_SECTIONS: readonly LolmixRequestSectionName[] = [
    ...LOLMIX_RECOMMENDATION_SECTIONS,
    ...LOLMIX_PSEUDO_SECTIONS,
];

export type LolmixEnemyRequest = {
    champion_id: number;
    lane: LolmixLane;
};

export type LolmixAnalyzeRequest = {
    my_champion_id: number;
    my_lane: LolmixLane;
    enemies: LolmixEnemyRequest[];
    tier: string;
    patch: string;
    top_n: number;
    sections: LolmixRequestSectionName[];
    use_cache: boolean;
    // The least share of its table an option of `win_tables` needs to be a pick.
    min_share: number;
    // The items the player takes instead of the build's, by step: the builds of
    // `win_tables` follow them.
    item_path: LolmixWinPath;
};

export type LolmixWarning = {
    slot?: string;
    enemy_name?: string;
    error_type: string;
    message: string;
};

export type LolmixPerMatchupEntry = {
    id: number;
    name: string;
    wr: number;
    pr: number;
    delta1: number;
    delta2: number;
    n: number;
};

export type LolmixRecommendationEntry = {
    id: number;
    name: string;
    section: string;
    score: number;
    overall_wr: number;
    overall_pr: number;
    overall_delta: number;
    overall_n: number;
    combined_wr: number;
    combined_pr: number;
    context_wr?: number;
    context_delta?: number;
    context_pr?: number;
    context_coverage?: number;
    min_delta: number;
    max_delta: number;
    total_n_max: number;
    per_matchup: Record<string, LolmixPerMatchupEntry | null>;
};

export type LolmixRecommendationSection = {
    name: string;
    entries: LolmixRecommendationEntry[];
};

export type LolmixResponseEnemy = {
    champion_id?: number;
    champion_name?: string;
    lane?: LolmixLane;
    slot?: string;
};

export type LolmixAnalyzeResponse = {
    schema_version: 1;
    champion_id: number;
    champion_name: string;
    lane: LolmixLane;
    patch: string;
    tier: string;
    queue: number;
    region: string;
    top_n: number | null;
    sections_requested: string[] | null;
    sections_returned: string[];
    enemies: LolmixResponseEnemy[];
    warnings: LolmixWarning[];
    sections: LolmixRecommendationSection[];
    // Optional top-level blocks from newer servers; omitted when absent or
    // unreadable so older servers keep working.
    build_plan?: LolmixBuildPlan;
    rune_recommendation?: LolmixRuneRecommendation;
    matchup_outlook?: LolmixMatchupOutlook;
    // Only when the request lists "win_tables".
    win_tables?: LolmixWinTables;
};

export type LolmixServerError = {
    type: string;
    message: string;
    details: { field?: string; message: string }[];
};

export type LolmixClientResult =
    | { status: "success"; data: LolmixAnalyzeResponse }
    // `timedOut`: the server took the request but did not answer in time.
    | { status: "unavailable"; message: string; timedOut?: true }
    | {
          status: "validation-error";
          error: LolmixServerError;
          httpStatus: number;
      }
    | { status: "unexpected-error"; message: string; httpStatus?: number };

export type LolmixFetch = (
    input: RequestInfo | URL,
    init?: RequestInit,
) => Promise<Response>;

export type LolmixServerConfig = {
    host: string;
    port: number;
};

export type LolmixHealthResponse = {
    status: "ok";
    app: "lolmix";
    schema_version: number;
    version: string | null;
};

export type LolmixConnectionState =
    | {
          status: "not-configured";
          host: string;
          port: number;
          message: string;
      }
    | {
          status: "checking";
          host: string;
          port: number;
      }
    | {
          status: "connected";
          host: string;
          port: number;
          data: LolmixHealthResponse;
      }
    | {
          status: "unavailable";
          host: string;
          port: number;
          message: string;
      }
    | {
          status: "error";
          host: string;
          port: number;
          message: string;
          httpStatus?: number;
      };
export type CheckedLolmixConnectionState = Exclude<
    LolmixConnectionState,
    { status: "checking" }
>;

type DraftPickLike = {
    championKey: string | undefined;
    role: Role | undefined;
    // A hover keeps its champion in championKey; only locked picks count here.
    hover?: boolean;
};

const lockedChampionKey = (pick: DraftPickLike | undefined) =>
    pick?.hover ? undefined : pick?.championKey;

type DraftTeamLike = readonly DraftPickLike[];

export type LolmixDraftRequestInput = {
    buildPick: { team: Team; index: number } | undefined;
    allyTeam: DraftTeamLike;
    opponentTeam: DraftTeamLike;
    allyTeamComp: ReadonlyMap<Role, string> | undefined;
    opponentTeamComp: ReadonlyMap<Role, string> | undefined;
    dataset: Dataset | undefined;
    tier?: string;
    patch?: string;
    useCache?: boolean;
    minShare: number;
};

export type LolmixDraftRequestResult =
    | {
          ok: true;
          payload: LolmixAnalyzeRequest;
          championKey: string;
          championName: string;
          lane: LolmixLane;
          enemyCount: number;
      }
    | {
          ok: false;
          reason:
              | "missing-dataset"
              | "missing-selected-pick"
              | "missing-selected-champion"
              | "missing-selected-role"
              | "unknown-selected-champion";
          message: string;
      };

export function roleToLolmixLane(role: Role): LolmixLane {
    switch (role) {
        case Role.Top:
            return "top";
        case Role.Jungle:
            return "jungle";
        case Role.Middle:
            return "middle";
        case Role.Bottom:
            return "bottom";
        case Role.Support:
            return "support";
    }
}

export function normalizeLolmixPort(port: unknown) {
    const parsed =
        typeof port === "number" ? port : Number.parseInt(String(port), 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
        return LOLMIX_DEFAULT_PORT;
    }
    return parsed;
}

export function normalizeLolmixHost(host: unknown) {
    const raw =
        typeof host === "string" ? host.trim() : String(host ?? "").trim();
    if (!raw) return "";

    const candidate = raw.includes("://") ? raw : `http://${raw}`;
    try {
        const parsed = new URL(candidate);
        return parsed.hostname || "";
    } catch {
        return raw
            .replace(/^https?:\/\//i, "")
            .split("/")[0]
            .split(":")[0]
            .trim();
    }
}

export function lolmixServerConfig(
    host: unknown,
    port: unknown,
): LolmixServerConfig {
    return {
        host: normalizeLolmixHost(host),
        port: normalizeLolmixPort(port),
    };
}

export function lolmixServerBaseUrl(host: unknown, port: unknown) {
    const config = lolmixServerConfig(host, port);
    if (!config.host) return;

    return `http://${formatHostForUrl(config.host)}:${config.port}`;
}

export function lolmixHealthEndpoint(host: unknown, port: unknown) {
    const baseUrl = lolmixServerBaseUrl(host, port);
    return baseUrl ? `${baseUrl}/health` : undefined;
}

export function lolmixAnalyzeEndpoint(host: unknown, port: unknown) {
    const baseUrl = lolmixServerBaseUrl(host, port);
    return baseUrl ? `${baseUrl}/analyze` : undefined;
}

export function notConfiguredLolmixConnectionState(
    host: unknown,
    port: unknown,
): Extract<LolmixConnectionState, { status: "not-configured" }> {
    const config = lolmixServerConfig(host, port);

    return {
        status: "not-configured",
        host: config.host,
        port: config.port,
        message:
            "Configure a lolmix-server host before checking the connection.",
    };
}

export async function checkLolmixConnection(
    config: LolmixServerConfig,
    fetcher: LolmixFetch = fetch,
): Promise<CheckedLolmixConnectionState> {
    const endpoint = lolmixHealthEndpoint(config.host, config.port);
    if (!endpoint) {
        return notConfiguredLolmixConnectionState(config.host, config.port);
    }

    let response: Response;
    try {
        response = await fetcher(endpoint, {
            method: "GET",
        });
    } catch (error) {
        return {
            status: "unavailable",
            host: config.host,
            port: config.port,
            message:
                error instanceof Error
                    ? error.message
                    : "lolmix-server is not reachable.",
        };
    }

    const body = await readJson(response);
    if (!response.ok) {
        return {
            status: "error",
            host: config.host,
            port: config.port,
            httpStatus: response.status,
            message: parseServerError(body).message,
        };
    }

    const health = parseLolmixHealthResponse(body);
    if (!health) {
        return {
            status: "error",
            host: config.host,
            port: config.port,
            message: "lolmix-server returned an unexpected health response.",
        };
    }

    return {
        status: "connected",
        host: config.host,
        port: config.port,
        data: health,
    };
}

export function createLolmixConnectionController(fetcher: LolmixFetch = fetch) {
    let state: LolmixConnectionState = notConfiguredLolmixConnectionState(
        "",
        LOLMIX_DEFAULT_PORT,
    );

    return {
        state: () => state,
        check: async (config: LolmixServerConfig) => {
            const normalized = lolmixServerConfig(config.host, config.port);
            if (!normalized.host) {
                state = notConfiguredLolmixConnectionState(
                    normalized.host,
                    normalized.port,
                );
                return state;
            }

            state = {
                status: "checking",
                host: normalized.host,
                port: normalized.port,
            };
            state = await checkLolmixConnection(normalized, fetcher);
            return state;
        },
    };
}

export function buildLolmixAnalyzeRequest(
    input: LolmixDraftRequestInput,
): LolmixDraftRequestResult {
    if (!input.dataset) {
        return {
            ok: false,
            reason: "missing-dataset",
            message: "Champion data is still loading.",
        };
    }
    if (!input.buildPick) {
        return {
            ok: false,
            reason: "missing-selected-pick",
            message: "Select a champion to request lolmix recommendations.",
        };
    }

    const myTeam =
        input.buildPick.team === "ally" ? input.allyTeam : input.opponentTeam;
    const theirTeam =
        input.buildPick.team === "ally" ? input.opponentTeam : input.allyTeam;
    const myTeamComp =
        input.buildPick.team === "ally"
            ? input.allyTeamComp
            : input.opponentTeamComp;
    const theirTeamComp =
        input.buildPick.team === "ally"
            ? input.opponentTeamComp
            : input.allyTeamComp;
    const pick = myTeam[input.buildPick.index];
    const championKey = lockedChampionKey(pick);

    if (!championKey) {
        return {
            ok: false,
            reason: "missing-selected-champion",
            message: "Select a locked champion before requesting lolmix.",
        };
    }

    const champion = input.dataset.championData[championKey];
    if (!champion) {
        return {
            ok: false,
            reason: "unknown-selected-champion",
            message: "The selected champion is not present in the dataset.",
        };
    }

    const selectedRole = roleForChampion(championKey, myTeamComp) ?? pick.role;
    if (selectedRole === undefined) {
        return {
            ok: false,
            reason: "missing-selected-role",
            message: "Select or infer a role before requesting lolmix.",
        };
    }

    const enemies = theirTeam
        .flatMap((enemy) => {
            const enemyKey = lockedChampionKey(enemy);
            return enemyKey === undefined ? [] : [{ enemy, enemyKey }];
        })
        .map(({ enemy, enemyKey }) => {
            const role = roleForChampion(enemyKey, theirTeamComp) ?? enemy.role;
            const enemyChampion = input.dataset!.championData[enemyKey];

            if (role === undefined || !enemyChampion) {
                return undefined;
            }

            return {
                champion_id: Number(enemyChampion.key),
                lane: roleToLolmixLane(role),
            };
        })
        .filter((enemy): enemy is LolmixEnemyRequest => enemy !== undefined);

    return {
        ok: true,
        payload: {
            my_champion_id: Number(champion.key),
            my_lane: roleToLolmixLane(selectedRole),
            enemies,
            tier: input.tier ?? LOLMIX_DEFAULT_TIER,
            patch: input.patch ?? LOLMIX_DEFAULT_PATCH,
            top_n: LOLMIX_DEFAULT_TOP_N,
            sections: [...LOLMIX_REQUEST_SECTIONS],
            use_cache: input.useCache ?? true,
            min_share: input.minShare,
            item_path: {},
        },
        championKey,
        championName: champion.name,
        lane: roleToLolmixLane(selectedRole),
        enemyCount: enemies.length,
    };
}

/**
 * The request with the player's own items. They are remembered per champion
 * and lane, which only the request itself knows, so they are added to it.
 */
export function withLolmixItemPath(
    request: LolmixDraftRequestResult,
    path: LolmixWinPath,
): LolmixDraftRequestResult {
    return request.ok
        ? { ...request, payload: { ...request.payload, item_path: path } }
        : request;
}

export async function fetchLolmixRecommendations(
    endpoint: string,
    payload: LolmixAnalyzeRequest,
    fetcher: LolmixFetch = fetch,
    signal?: AbortSignal,
    timeoutMs = LOLMIX_REQUEST_TIMEOUT_MS,
): Promise<LolmixClientResult> {
    let response: Response;
    let body: unknown;
    const controller = new AbortController();
    const onAbort = () => controller.abort(signal?.reason);
    signal?.addEventListener("abort", onAbort, { once: true });
    if (signal?.aborted) controller.abort(signal.reason);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        response = await withAbort(
            fetcher(endpoint, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                },
                body: JSON.stringify(payload),
                signal: controller.signal,
            }),
            controller.signal,
        );
        body = await withAbort(readJson(response), controller.signal);
    } catch (error) {
        if (signal?.aborted) {
            throw signal.reason ?? error;
        }
        if (controller.signal.aborted) {
            return {
                status: "unavailable",
                timedOut: true,
                message: `lolmix-server request timed out after ${timeoutMs / 1000}s.`,
            };
        }
        return {
            status: "unavailable",
            message:
                error instanceof Error
                    ? error.message
                    : "lolmix-server is not reachable.",
        };
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
    }

    if (!response.ok) {
        if (response.status >= 400 && response.status < 500) {
            return {
                status: "validation-error",
                httpStatus: response.status,
                error: parseServerError(body),
            };
        }

        return {
            status: "unexpected-error",
            httpStatus: response.status,
            message: parseServerError(body).message,
        };
    }

    const parsed = parseLolmixResponse(body);
    if (!parsed) {
        return {
            status: "unexpected-error",
            message: "lolmix-server returned an unexpected response shape.",
        };
    }

    return {
        status: "success",
        data: parsed,
    };
}

function withAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
    if (signal.aborted) {
        return Promise.reject(
            signal.reason ?? new DOMException("Aborted", "AbortError"),
        );
    }
    return new Promise<T>((resolve, reject) => {
        const onAbort = () =>
            reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
        signal.addEventListener("abort", onAbort, { once: true });
        promise.then(resolve, reject).finally(() => {
            signal.removeEventListener("abort", onAbort);
        });
    });
}

export function parseLolmixResponse(
    payload: unknown,
): LolmixAnalyzeResponse | undefined {
    const record = asRecord(payload);
    if (!record || record.schema_version !== 1) return;

    const sections = asArray(record.sections)
        ?.map(parseSection)
        .filter(
            (section): section is LolmixRecommendationSection =>
                !!section && !isPseudoSection(section.name),
        );
    const warnings = asArray(record.warnings)
        ?.map(parseWarning)
        .filter((warning): warning is LolmixWarning => !!warning);
    const enemies = asArray(record.enemies)
        ?.map(parseResponseEnemy)
        .filter((enemy): enemy is LolmixResponseEnemy => !!enemy);
    const sectionsReturned = asArray(record.sections_returned)?.filter(
        (name): name is string =>
            typeof name === "string" && !isPseudoSection(name),
    );

    if (
        typeof record.champion_id !== "number" ||
        typeof record.champion_name !== "string" ||
        !isLolmixLane(record.lane) ||
        typeof record.patch !== "string" ||
        typeof record.tier !== "string" ||
        typeof record.queue !== "number" ||
        typeof record.region !== "string" ||
        (record.top_n !== null && typeof record.top_n !== "number") ||
        (record.sections_requested !== null &&
            !isStringArray(record.sections_requested)) ||
        !sectionsReturned ||
        !enemies ||
        !warnings ||
        !sections
    ) {
        return;
    }

    const buildPlan = parseLolmixBuildPlan(record.build_plan);
    const runeRecommendation = parseLolmixRuneRecommendation(
        record.rune_recommendation,
    );
    const matchupOutlook = parseLolmixMatchupOutlook(record.matchup_outlook);
    const winTables = parseLolmixWinTables(record.win_tables);

    return {
        schema_version: 1,
        champion_id: record.champion_id,
        champion_name: record.champion_name,
        lane: record.lane,
        patch: record.patch,
        tier: record.tier,
        queue: record.queue,
        region: record.region,
        top_n: record.top_n,
        sections_requested: record.sections_requested,
        sections_returned: sectionsReturned,
        enemies,
        warnings,
        sections,
        ...(buildPlan ? { build_plan: buildPlan } : {}),
        ...(runeRecommendation
            ? { rune_recommendation: runeRecommendation }
            : {}),
        ...(matchupOutlook ? { matchup_outlook: matchupOutlook } : {}),
        ...(winTables ? { win_tables: winTables } : {}),
    };
}

function isPseudoSection(name: string) {
    return LOLMIX_PSEUDO_SECTIONS.some((pseudo) => pseudo === name);
}

function parseLolmixHealthResponse(
    payload: unknown,
): LolmixHealthResponse | undefined {
    const record = asRecord(payload);
    if (
        !record ||
        record.status !== "ok" ||
        record.app !== "lolmix" ||
        record.schema_version !== 1 ||
        (record.version !== null && typeof record.version !== "string")
    ) {
        return;
    }

    return {
        status: "ok",
        app: "lolmix",
        schema_version: record.schema_version,
        version: record.version,
    };
}

function formatHostForUrl(host: string) {
    if (host.includes(":") && !host.startsWith("[") && !host.endsWith("]")) {
        return `[${host}]`;
    }

    return host;
}

function roleForChampion(
    championKey: string,
    teamComp: ReadonlyMap<Role, string> | undefined,
) {
    return [...(teamComp?.entries() ?? [])].find(
        ([, key]) => key === championKey,
    )?.[0];
}

async function readJson(response: Response): Promise<unknown> {
    try {
        return await response.json();
    } catch {
        return undefined;
    }
}

function parseServerError(payload: unknown): LolmixServerError {
    const error = asRecord(asRecord(payload)?.error);
    const rawDetails = asArray(error?.details);
    const details: LolmixServerError["details"] = [];

    for (const detail of rawDetails ?? []) {
        const record = asRecord(detail);
        if (!record || typeof record.message !== "string") continue;

        details.push({
            field: typeof record.field === "string" ? record.field : undefined,
            message: record.message,
        });
    }

    return {
        type: typeof error?.type === "string" ? error.type : "error",
        message:
            typeof error?.message === "string"
                ? error.message
                : "lolmix-server returned an error.",
        details,
    };
}

function parseSection(value: unknown): LolmixRecommendationSection | undefined {
    const record = asRecord(value);
    const entries = asArray(record?.entries)
        ?.map(parseEntry)
        .filter((entry): entry is LolmixRecommendationEntry => !!entry);

    if (!record || typeof record.name !== "string" || !entries) return;

    return {
        name: record.name,
        entries,
    };
}

function parseEntry(value: unknown): LolmixRecommendationEntry | undefined {
    const record = asRecord(value);
    if (!record) return;

    const numericFields = [
        "id",
        "score",
        "overall_wr",
        "overall_pr",
        "overall_delta",
        "overall_n",
        "combined_wr",
        "combined_pr",
        "min_delta",
        "max_delta",
        "total_n_max",
    ] as const;

    const contextualNumericFields = [
        "context_wr",
        "context_delta",
        "context_pr",
        "context_coverage",
    ] as const;

    if (
        typeof record.name !== "string" ||
        typeof record.section !== "string" ||
        numericFields.some((field) => typeof record[field] !== "number") ||
        contextualNumericFields.some(
            (field) =>
                record[field] !== undefined &&
                typeof record[field] !== "number",
        )
    ) {
        return;
    }

    return {
        id: record.id,
        name: record.name,
        section: record.section,
        score: record.score,
        overall_wr: record.overall_wr,
        overall_pr: record.overall_pr,
        overall_delta: record.overall_delta,
        overall_n: record.overall_n,
        combined_wr: record.combined_wr,
        combined_pr: record.combined_pr,
        context_wr: record.context_wr,
        context_delta: record.context_delta,
        context_pr: record.context_pr,
        context_coverage: record.context_coverage,
        min_delta: record.min_delta,
        max_delta: record.max_delta,
        total_n_max: record.total_n_max,
        per_matchup: parsePerMatchup(record.per_matchup),
    };
}

function parsePerMatchup(value: unknown) {
    const record = asRecord(value);
    if (!record) return {};

    return Object.fromEntries(
        Object.entries(record).map(([slot, matchup]) => [
            slot,
            matchup === null ? null : (parsePerMatchupEntry(matchup) ?? null),
        ]),
    );
}

function parsePerMatchupEntry(
    value: unknown,
): LolmixPerMatchupEntry | undefined {
    const record = asRecord(value);
    if (
        !record ||
        typeof record.id !== "number" ||
        typeof record.name !== "string" ||
        typeof record.wr !== "number" ||
        typeof record.pr !== "number" ||
        typeof record.delta1 !== "number" ||
        typeof record.delta2 !== "number" ||
        typeof record.n !== "number"
    ) {
        return;
    }

    return {
        id: record.id,
        name: record.name,
        wr: record.wr,
        pr: record.pr,
        delta1: record.delta1,
        delta2: record.delta2,
        n: record.n,
    };
}

function parseWarning(value: unknown): LolmixWarning | undefined {
    const record = asRecord(value);
    if (
        !record ||
        typeof record.error_type !== "string" ||
        typeof record.message !== "string"
    ) {
        return;
    }

    return {
        slot: typeof record.slot === "string" ? record.slot : undefined,
        enemy_name:
            typeof record.enemy_name === "string"
                ? record.enemy_name
                : undefined,
        error_type: record.error_type,
        message: record.message,
    };
}

function parseResponseEnemy(value: unknown): LolmixResponseEnemy | undefined {
    const record = asRecord(value);
    if (!record) return;

    return {
        champion_id:
            typeof record.champion_id === "number"
                ? record.champion_id
                : undefined,
        champion_name:
            typeof record.champion_name === "string"
                ? record.champion_name
                : undefined,
        lane: isLolmixLane(record.lane) ? record.lane : undefined,
        slot: typeof record.slot === "string" ? record.slot : undefined,
    };
}

function asRecord(value: unknown): Record<string, any> | undefined {
    if (value == null || typeof value !== "object" || Array.isArray(value)) {
        return;
    }
    return value as Record<string, any>;
}

function asArray(value: unknown): unknown[] | undefined {
    return Array.isArray(value) ? value : undefined;
}

function isStringArray(value: unknown): value is string[] {
    return (
        Array.isArray(value) && value.every((item) => typeof item === "string")
    );
}

function isLolmixLane(value: unknown): value is LolmixLane {
    return (
        value === "top" ||
        value === "jungle" ||
        value === "middle" ||
        value === "bottom" ||
        value === "support"
    );
}

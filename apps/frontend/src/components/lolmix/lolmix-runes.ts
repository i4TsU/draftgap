import {
    runeIconUrl,
    shardIconUrl,
    STAT_SHARD_VISUALS,
} from "../../utils/rune-icons";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import {
    parseLolmixDisplayRunePageKey,
    parseLolmixReadableRunePage,
} from "./lolmix-display";

const PATH_IDS = [8000, 8100, 8200, 8400, 8300];
const PATH_COLORS: Record<number, string> = {
    8000: "#d9bb6b",
    8100: "#e66c76",
    8200: "#a58be0",
    8400: "#88ba71",
    8300: "#70bbc7",
};

export type RuneVisual = {
    id: number | undefined;
    name: string;
    icon: string | undefined;
};

const normalize = (name: string) =>
    name.toLowerCase().replace(/[^a-z0-9]/g, "");

export function lolmixRuneVisuals(raw: string, dataset: Dataset | undefined) {
    const encoded = parseLolmixDisplayRunePageKey(raw);
    const readable = parseLolmixReadableRunePage(raw);
    const runes = Object.values(dataset?.runeData ?? {});
    const paths = Object.values(dataset?.runePathData ?? {});

    const path = (index: number | undefined, name: string | undefined) => {
        const record =
            index !== undefined
                ? dataset?.runePathData[PATH_IDS[index] ?? index]
                : paths.find(
                      (path) => normalize(path.name) === normalize(name ?? ""),
                  );
        return {
            name: record?.name ?? name ?? "Unknown path",
            icon: runeIconUrl(record?.icon),
            color: PATH_COLORS[record?.id ?? 0] ?? "#a3a3a3",
        };
    };

    const rune = (value: number | string): RuneVisual => {
        const record =
            typeof value === "number"
                ? dataset?.runeData[value]
                : runes.find(
                      (rune) => normalize(rune.name) === normalize(value),
                  );
        return {
            id: record?.id ?? (typeof value === "number" ? value : undefined),
            name:
                record?.name ??
                (typeof value === "number" ? `Rune ${value}` : value),
            icon: runeIconUrl(record?.icon),
        };
    };

    const shard = (value: number | string): RuneVisual => {
        const id =
            typeof value === "number"
                ? value
                : Number(
                      Object.keys(STAT_SHARD_VISUALS).find((key) => {
                          const name = normalize(value)
                              .replace("movementspeed", "movespeed")
                              .replace("tenactiy", "tenacity");
                          return (
                              normalize(
                                  STAT_SHARD_VISUALS[Number(key)].name,
                              ) === name
                          );
                      }),
                  );
        return {
            id: Number.isFinite(id) ? id : undefined,
            name: STAT_SHARD_VISUALS[id]?.name ?? String(value),
            icon: shardIconUrl(id),
        };
    };

    return {
        primary: {
            ...path(encoded?.primaryPath, readable?.primaryPathName),
            runes: (encoded?.primary ?? readable?.primaryRunes ?? []).map(rune),
        },
        secondary: {
            ...path(encoded?.secondaryPath, readable?.secondaryPathName),
            runes: (encoded?.secondary ?? readable?.secondaryRunes ?? []).map(
                rune,
            ),
        },
        shards: (encoded?.shards ?? readable?.shards ?? []).map(shard),
    };
}

// --- tree layout -------------------------------------------------------------
//
// Rows in the order the League client's rune editor draws them, so a page can
// be copied by position. The dataset (current patch) wins when it knows the
// tree; this table is the fallback when it is missing or incomplete.

export type LolmixRuneTreeLayout = {
    id: number;
    name: string;
    // rows[0] is the keystone row, rows[1-3] the minor rows.
    rows: number[][];
};

export const LOLMIX_RUNE_TREE_LAYOUT: Record<number, LolmixRuneTreeLayout> = {
    8000: {
        id: 8000,
        name: "Precision",
        rows: [
            [8005, 8008, 8021, 8010],
            [9101, 9111, 8009],
            [9104, 9105, 9103],
            [8014, 8017, 8299],
        ],
    },
    8100: {
        id: 8100,
        name: "Domination",
        rows: [
            [8112, 8128, 9923],
            [8126, 8139, 8143],
            [8137, 8140, 8141],
            [8135, 8105, 8106],
        ],
    },
    8200: {
        id: 8200,
        name: "Sorcery",
        rows: [
            [8214, 8229, 8230, 8992],
            [8224, 8226, 8275],
            [8210, 8234, 8233],
            [8237, 8232, 8236],
        ],
    },
    8400: {
        id: 8400,
        name: "Resolve",
        rows: [
            [8437, 8439, 8465],
            [8446, 8463, 8401],
            [8429, 8444, 8473],
            [8451, 8453, 8242],
        ],
    },
    8300: {
        id: 8300,
        name: "Inspiration",
        rows: [
            [8351, 8360, 8369],
            [8306, 8304, 8321],
            [8313, 8352, 8345],
            [8347, 8410, 8316],
        ],
    },
};

// Stat shard rows (offense, flex, defense) in client order.
export const LOLMIX_SHARD_ROWS: {
    key: string;
    label: string;
    ids: number[];
}[] = [
    { key: "offense", label: "Offense", ids: [5008, 5005, 5007] },
    { key: "flex", label: "Flex", ids: [5008, 5010, 5001] },
    { key: "defense", label: "Defense", ids: [5011, 5013, 5001] },
];

export function lolmixRuneTreeColor(treeId: number | undefined) {
    return PATH_COLORS[treeId ?? 0] ?? "#a3a3a3";
}

export function lolmixRuneTreeIdForPathIndex(index: number | undefined) {
    return index === undefined ? undefined : PATH_IDS[index];
}

// Rows for one tree: the dataset's when it has a full keystone row and three
// minor rows for that tree, otherwise the static layout.
export function lolmixRuneTreeRows(
    treeId: number,
    dataset: Dataset | undefined,
): number[][] {
    const fromDataset: number[][] = [[], [], [], []];
    for (const rune of Object.values(dataset?.runeData ?? {})) {
        if (rune.pathId !== treeId) continue;
        if (rune.slot < 0 || rune.slot > 3) continue;
        fromDataset[rune.slot]!.push(rune.id);
    }
    if (fromDataset.every((row) => row.length > 0)) {
        return fromDataset.map((row) =>
            [...row].sort(
                (a, b) =>
                    (dataset!.runeData[a]?.index ?? 0) -
                    (dataset!.runeData[b]?.index ?? 0),
            ),
        );
    }
    return (LOLMIX_RUNE_TREE_LAYOUT[treeId]?.rows ?? [[], [], [], []]).map(
        (row) => [...row],
    );
}

export function lolmixRuneTreeName(
    treeId: number,
    dataset: Dataset | undefined,
) {
    return (
        dataset?.runePathData[treeId]?.name ??
        LOLMIX_RUNE_TREE_LAYOUT[treeId]?.name ??
        "Unknown tree"
    );
}

export function lolmixRuneTreeIcon(
    treeId: number,
    dataset: Dataset | undefined,
) {
    return runeIconUrl(dataset?.runePathData[treeId]?.icon);
}

export function lolmixRuneName(
    runeId: number,
    dataset: Dataset | undefined,
    fallback?: string,
) {
    return dataset?.runeData[runeId]?.name ?? fallback ?? `Rune ${runeId}`;
}

export function lolmixRuneIcon(runeId: number, dataset: Dataset | undefined) {
    return runeIconUrl(dataset?.runeData[runeId]?.icon);
}

export function lolmixShardName(shardId: number) {
    return STAT_SHARD_VISUALS[shardId]?.name ?? `Shard ${shardId}`;
}

export function lolmixShardIcon(shardId: number) {
    return shardIconUrl(shardId);
}

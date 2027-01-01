/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { LolmixBuildView } from "./lolmix-build";
import {
    lolmixAvailableBuildBlocks,
    lolmixClientSpellMismatch,
    lolmixCoversBuild,
    lolmixLayoutStage,
    lolmixNativeStatsState,
    lolmixRunePageScope,
    lolmixRowSize,
    lolmixRuneSummary,
    lolmixRuneVariantSelectionAfter,
    lolmixRuneVariantShown,
    lolmixSelectedRunePageId,
    lolmixSelectedWinKeystoneId,
    lolmixShownRunePage,
    lolmixStageChoice,
    lolmixStageLayout,
    lolmixStageOverrideFor,
    LOLMIX_PREGAME_DECISIONS,
    lolmixWinIsOpen,
    lolmixWinOpenAfter,
    lolmixWinPathAfter,
    lolmixWinPathItems,
    lolmixWinStageLayout,
    type LolmixBuildBlock,
} from "./lolmix-layout";
import type { LolmixRuneView, LolmixRuneViewPage } from "./lolmix-rune-recs";

const ALL_BLOCKS = new Set<LolmixBuildBlock>([
    "summoners",
    "starter",
    "skills",
    "core",
    "later",
    "adaptations",
    "alternatives",
]);

function runePage(
    id: string,
    label: string,
    keystone: string,
    secondaryTree: string,
): LolmixRuneViewPage {
    const tree = (name: string) => ({
        id: 0,
        name,
        icon: undefined,
        color: "#fff",
        rows: [],
    });
    return {
        id,
        label,
        tag: undefined,
        reason: "",
        recommended: id === "p1",
        keystone: {
            id: 8010,
            name: keystone,
            winRate: undefined,
            pickRate: undefined,
            games: undefined,
        },
        advantage: undefined,
        treeShare: undefined,
        grid: {
            primary: {
                ...tree("Precision"),
                rows: [
                    {
                        key: "keystone",
                        label: "Keystone",
                        options: [
                            {
                                id: 8010,
                                name: keystone,
                                icon: `${keystone}.png`,
                                picked: true,
                            },
                        ],
                    },
                ],
            },
            secondary: tree(secondaryTree),
            shards: [],
        },
        matchesLolalyticsWin: false,
        variant: undefined,
        key: undefined,
    };
}

const runeView: LolmixRuneView = {
    source: "recommendation",
    defaultPageId: "p1",
    pages: [
        runePage("p1", "Most played", "Conqueror", "Resolve"),
        runePage("p2", "Vs this draft", "Lethal Tempo", "Domination"),
    ],
};

function emptyBuildView(): LolmixBuildView {
    return {
        source: "plan",
        shareBasis: "slot",
        championId: 157,
        championName: "Yasuo",
        lane: "middle",
        games: 1000,
        enemiesKnown: 2,
        enemiesTotal: 5,
        enemiesLabel: "2 of 5 enemies known",
        summoners: undefined,
        summonerSpellIds: undefined,
        skills: {
            start: undefined,
            maxOrder: undefined,
            sequence: undefined,
            maxOrderSequence: undefined,
        },
        starter: undefined,
        boots: undefined,
        core: undefined,
        coreAlternatives: [],
        later: [],
        adaptations: [],
    };
}

describe("stage", () => {
    test("only the game stage uses the in-game layout", () => {
        expect(lolmixLayoutStage("game")).toBe("game");
        expect(lolmixLayoutStage("locked")).toBe("champ-select");
        expect(lolmixLayoutStage("drafting")).toBe("champ-select");
        // No client (web, or desktop before champ select): champ select.
        expect(lolmixLayoutStage("idle")).toBe("champ-select");
    });

    test("stage control maps to and from the override", () => {
        expect(lolmixStageChoice(undefined)).toBe("auto");
        expect(lolmixStageChoice("game")).toBe("game");
        expect(lolmixStageChoice("locked")).toBe("champ-select");
        expect(lolmixStageChoice("drafting")).toBe("champ-select");
        expect(lolmixStageOverrideFor("auto")).toBeUndefined();
        expect(lolmixStageOverrideFor("champ-select")).toBe("locked");
        expect(lolmixStageOverrideFor("game")).toBe("game");
    });
});

describe("lolmixStageLayout", () => {
    test("champ select puts the rune card first and the essentials beside it", () => {
        const layout = lolmixStageLayout({
            stage: "champ-select",
            hasRunes: true,
            buildBlocks: ALL_BLOCKS,
        });
        expect(layout.hero).toBe("runes");
        expect(layout.main).toEqual(["runes"]);
        // Matchup notes stay in view under Core; later items wait.
        expect(layout.side).toEqual([
            "summoners",
            "starter",
            "skills",
            "core",
            "adaptations",
        ]);
        expect(layout.more).toEqual(["later", "alternatives"]);
        expect(layout.runeCompact).toBe(false);
        expect(layout.strip).toEqual([]);
    });

    test("champ select without runes promotes the build", () => {
        const layout = lolmixStageLayout({
            stage: "champ-select",
            hasRunes: false,
            buildBlocks: ALL_BLOCKS,
        });
        expect(layout.hero).toBe("build");
        expect(layout.main).toEqual(["summoners", "starter", "skills", "core"]);
        expect(layout.side).toEqual(["adaptations", "later", "alternatives"]);
        expect(layout.more).toEqual([]);
    });

    test("in game the build is the hero and runes shrink to one line", () => {
        const layout = lolmixStageLayout({
            stage: "game",
            hasRunes: true,
            buildBlocks: ALL_BLOCKS,
        });
        expect(layout.hero).toBe("build");
        expect(layout.strip).toEqual(["runeSummary", "summonersLine"]);
        expect(layout.main).toEqual(["starter", "skills", "core"]);
        expect(layout.side).toEqual(["later", "adaptations", "alternatives"]);
        expect(layout.main).not.toContain("runes");
    });

    test("missing blocks are left out", () => {
        const layout = lolmixStageLayout({
            stage: "champ-select",
            hasRunes: true,
            buildBlocks: new Set(["skills", "later"]),
        });
        expect(layout.side).toEqual(["skills"]);
        expect(layout.more).toEqual(["later"]);
    });

    test("in game without a build the rune card stays, compact", () => {
        const layout = lolmixStageLayout({
            stage: "game",
            hasRunes: true,
            buildBlocks: new Set(),
        });
        expect(layout.hero).toBe("runes");
        expect(layout.main).toEqual(["runes"]);
        expect(layout.runeCompact).toBe(true);
    });

    test("nothing to show reports no hero", () => {
        for (const stage of ["champ-select", "game"] as const) {
            const layout = lolmixStageLayout({
                stage,
                hasRunes: false,
                buildBlocks: new Set(),
            });
            expect(layout.hero).toBe("none");
            expect(layout.main).toEqual([]);
            expect(layout.side).toEqual([]);
        }
    });
});

describe("lolmixRowSize", () => {
    test("champ select rows go large once labels fit beside them", () => {
        expect(lolmixRowSize({ stage: "champ-select", width: 600 })).toBe(
            "large",
        );
        expect(lolmixRowSize({ stage: "champ-select", width: 448 })).toBe(
            "large",
        );
        expect(lolmixRowSize({ stage: "champ-select", width: 447 })).toBe(
            "compact",
        );
        expect(lolmixRowSize({ stage: "champ-select", width: undefined })).toBe(
            "compact",
        );
    });

    test("in game rows are never compact", () => {
        expect(lolmixRowSize({ stage: "game", width: 480 })).toBe("large");
        expect(lolmixRowSize({ stage: "game", width: 300 })).toBe("regular");
        expect(lolmixRowSize({ stage: "game", width: undefined })).toBe(
            "regular",
        );
    });
});

describe("lolmixAvailableBuildBlocks", () => {
    test("reads which rows have content", () => {
        expect(lolmixAvailableBuildBlocks(undefined).size).toBe(0);
        const view = emptyBuildView();
        expect(lolmixAvailableBuildBlocks(view).size).toBe(0);
        view.skills.maxOrderSequence = ["Q", "E", "W"];
        view.later = [{ slot: 4, minute: undefined, options: [] }];
        expect([...lolmixAvailableBuildBlocks(view)].sort()).toEqual([
            "later",
            "skills",
        ]);
    });

    test("a boots-unknown note keeps the Core row", () => {
        const view = emptyBuildView();
        view.coreNote = "boots_unknown";
        expect(lolmixAvailableBuildBlocks(view).has("core")).toBe(true);
    });
});

describe("rune page selection", () => {
    const scope = lolmixRunePageScope("Yasuo", "middle");

    test("keeps the chosen page for the same champion and lane", () => {
        expect(
            lolmixSelectedRunePageId({ scope, pageId: "p2" }, scope, runeView),
        ).toBe("p2");
    });

    test("resets when the champion or lane changes", () => {
        expect(
            lolmixSelectedRunePageId(
                { scope, pageId: "p2" },
                lolmixRunePageScope("Yasuo", "top"),
                runeView,
            ),
        ).toBeUndefined();
        expect(
            lolmixSelectedRunePageId(
                { scope, pageId: "p2" },
                lolmixRunePageScope("Yone", "middle"),
                runeView,
            ),
        ).toBeUndefined();
    });

    test("drops a page id the view no longer offers", () => {
        expect(
            lolmixSelectedRunePageId(
                { scope, pageId: "gone" },
                scope,
                runeView,
            ),
        ).toBeUndefined();
        expect(lolmixSelectedRunePageId(undefined, scope, runeView)).toBe(
            undefined,
        );
    });

    test("shown page falls back to the default, then the first", () => {
        expect(lolmixShownRunePage(runeView, "p2")?.id).toBe("p2");
        expect(lolmixShownRunePage(runeView, undefined)?.id).toBe("p1");
        expect(
            lolmixShownRunePage(
                { ...runeView, defaultPageId: "missing" },
                undefined,
            )?.id,
        ).toBe("p1");
    });
});

function withVariant(page: LolmixRuneViewPage): LolmixRuneViewPage {
    return {
        ...page,
        variant: {
            label: "Lolalytics' highest-win version",
            differsIn: ["Keystone"],
            grid: {
                ...page.grid,
                primary: {
                    ...page.grid.primary,
                    rows: [
                        {
                            key: "keystone",
                            label: "Keystone",
                            options: [
                                {
                                    id: 8008,
                                    name: "Lethal Tempo",
                                    icon: "Lethal Tempo.png",
                                    picked: true,
                                },
                            ],
                        },
                    ],
                },
                secondary: { ...page.grid.secondary, name: "Inspiration" },
            },
        },
    };
}

describe("rune variant selection", () => {
    const scope = lolmixRunePageScope("Yasuo", "middle");
    const p1 = withVariant(runeView.pages[0]!);
    const p2 = withVariant(runeView.pages[1]!);

    test("shows the variant only for the page it was chosen on", () => {
        const selection = lolmixRuneVariantSelectionAfter(scope, "p1", true);
        expect(lolmixRuneVariantShown(selection, scope, p1)).toBe(true);
        // A refetch that makes p2 the shown page does not carry it over.
        expect(lolmixRuneVariantShown(selection, scope, p2)).toBe(false);
    });

    test("never carries over to another champion or lane", () => {
        const selection = lolmixRuneVariantSelectionAfter(scope, "p1", true);
        expect(
            lolmixRuneVariantShown(
                selection,
                lolmixRunePageScope("Yone", "middle"),
                p1,
            ),
        ).toBe(false);
        expect(
            lolmixRuneVariantShown(
                selection,
                lolmixRunePageScope("Yasuo", "top"),
                p1,
            ),
        ).toBe(false);
    });

    test("needs a variant on the page, and clears when hidden", () => {
        const selection = lolmixRuneVariantSelectionAfter(scope, "p1", true);
        expect(
            lolmixRuneVariantShown(selection, scope, runeView.pages[0]),
        ).toBe(false);
        expect(lolmixRuneVariantSelectionAfter(scope, "p1", false)).toBe(
            undefined,
        );
        expect(lolmixRuneVariantSelectionAfter(undefined, "p1", true)).toBe(
            undefined,
        );
    });
});

describe("lolmixRuneSummary", () => {
    test("describes the variant when it is shown", () => {
        const view = {
            ...runeView,
            pages: [withVariant(runeView.pages[0]!), runeView.pages[1]!],
        };
        expect(lolmixRuneSummary(view, undefined, true)).toEqual({
            pageId: "p1",
            text: "Lethal Tempo · Inspiration",
            keystoneIcon: "Lethal Tempo.png",
            pageLabel: "Most played: Lolalytics' highest-win version",
        });
        expect(lolmixRuneSummary(view, undefined, false).text).toBe(
            "Conqueror · Resolve",
        );
    });

    test("names keystone and secondary tree of the shown page", () => {
        expect(lolmixRuneSummary(runeView, undefined)).toEqual({
            pageId: "p1",
            text: "Conqueror · Resolve",
            keystoneIcon: "Conqueror.png",
            pageLabel: "Most played",
        });
        expect(lolmixRuneSummary(runeView, "p2").text).toBe(
            "Lethal Tempo · Domination",
        );
    });

    test("falls back to the page label when names are missing", () => {
        const page = runePage("p1", "Most played", "", "");
        expect(
            lolmixRuneSummary({ ...runeView, pages: [page] }, undefined).text,
        ).toBe("Most played");
    });
});

describe("lolmixClientSpellMismatch", () => {
    const base = {
        champSelectActive: true,
        showingLocalPick: true,
        recommended: [4, 14],
    };

    test("reports the client spells when they differ", () => {
        expect(lolmixClientSpellMismatch({ ...base, client: [4, 12] })).toEqual(
            [4, 12],
        );
    });

    test("ignores order", () => {
        expect(
            lolmixClientSpellMismatch({ ...base, client: [14, 4] }),
        ).toBeUndefined();
    });

    test("stays quiet outside the local pick or champ select", () => {
        expect(
            lolmixClientSpellMismatch({
                ...base,
                showingLocalPick: false,
                client: [4, 12],
            }),
        ).toBeUndefined();
        expect(
            lolmixClientSpellMismatch({
                ...base,
                champSelectActive: false,
                client: [4, 12],
            }),
        ).toBeUndefined();
    });

    test("ignores unset spells and a missing recommendation", () => {
        expect(
            lolmixClientSpellMismatch({ ...base, client: [0, 4] }),
        ).toBeUndefined();
        expect(
            lolmixClientSpellMismatch({ ...base, client: undefined }),
        ).toBeUndefined();
        expect(
            lolmixClientSpellMismatch({
                ...base,
                recommended: undefined,
                client: [4, 12],
            }),
        ).toBeUndefined();
    });
});

describe("native build stats disclosure", () => {
    test("collapses when LoLMix has or is fetching data", () => {
        expect(lolmixCoversBuild("success", "connected")).toBe(true);
        expect(lolmixCoversBuild("loading", "connected")).toBe(true);
        expect(lolmixCoversBuild("idle", "checking")).toBe(true);
        expect(
            lolmixNativeStatsState({ lolmixCovers: true, userOpen: undefined }),
        ).toEqual({ collapsible: true, open: false });
    });

    test("an explicit toggle wins while LoLMix covers the build", () => {
        expect(
            lolmixNativeStatsState({ lolmixCovers: true, userOpen: true }),
        ).toEqual({ collapsible: true, open: true });
    });

    test("stays open when LoLMix is missing or failing", () => {
        for (const status of [
            "not-configured",
            "unavailable",
            "unexpected-error",
            "validation-error",
            "invalid-draft",
        ] as const) {
            expect(lolmixCoversBuild(status, "connected")).toBe(false);
        }
        expect(lolmixCoversBuild("idle", "unavailable")).toBe(false);
        expect(
            lolmixNativeStatsState({ lolmixCovers: false, userOpen: false }),
        ).toEqual({ collapsible: false, open: true });
    });
});

describe("win-rate panel layout", () => {
    test("champ select: runes and summoners only, the rune page in the wide column", () => {
        expect(
            lolmixWinStageLayout({
                stage: "champ-select",
                hasKeystones: true,
                hasBuild: true,
                hasRunes: true,
                hasItems: true,
            }),
        ).toEqual({
            stage: "champ-select",
            hero: "runes",
            strip: ["winKeystones", "winHeading"],
            main: ["winSummoners"],
            side: ["winRunes"],
            under: ["winLobby"],
            more: [],
            foot: ["winNotes"],
            runeCompact: false,
        });
    });

    test("champ select never shows the build steps", () => {
        for (const hasKeystones of [true, false]) {
            for (const hasBuild of [true, false]) {
                for (const hasRunes of [true, false]) {
                    const layout = lolmixWinStageLayout({
                        stage: "champ-select",
                        hasKeystones,
                        hasBuild,
                        hasRunes,
                        hasItems: hasRunes,
                    });
                    const blocks = [
                        ...layout.strip,
                        ...layout.main,
                        ...layout.side,
                        ...layout.under,
                        ...layout.more,
                        ...layout.foot,
                    ];
                    expect(blocks).not.toContain("winSteps");
                    expect(blocks).not.toContain("winItems");
                    expect(blocks).toContain("winSummoners");
                }
            }
        }
    });

    test("what is set before the game is the runes and the summoners", () => {
        expect(LOLMIX_PREGAME_DECISIONS).toContain("keystone");
        expect(LOLMIX_PREGAME_DECISIONS).toContain("summoners");
        for (const later of [
            "starter",
            "support_item",
            "boots",
            "item_1",
            "item_2",
            "item_3",
            "item_4",
            "skill_order",
            "skill_start",
        ] as const) {
            expect(LOLMIX_PREGAME_DECISIONS).not.toContain(later);
        }
    });

    test("a build without a rune page gives its width to the summoners", () => {
        const layout = lolmixWinStageLayout({
            stage: "champ-select",
            hasKeystones: true,
            hasBuild: true,
            hasRunes: false,
            hasItems: true,
        });
        expect(layout.main).toEqual(["winSummoners"]);
        expect(layout.side).toEqual([]);
        expect(layout.under).toEqual([]);
        expect(layout.foot).toEqual(["winLobby", "winNotes"]);
    });

    test("without a loaded keystone page the summoners come from the table over all games", () => {
        const layout = lolmixWinStageLayout({
            stage: "champ-select",
            hasKeystones: true,
            hasBuild: false,
            hasRunes: false,
            hasItems: true,
        });
        expect(layout.strip).toEqual(["winKeystones"]);
        expect(layout.main).toEqual(["winSummoners"]);
        expect(layout.side).toEqual([]);
        expect(layout.foot).toEqual(["winLobby", "winNotes"]);
    });

    test("in game: one line for keystone and runes, then the steps", () => {
        expect(
            lolmixWinStageLayout({
                stage: "game",
                hasKeystones: true,
                hasBuild: true,
                hasRunes: true,
                hasItems: true,
            }),
        ).toEqual({
            stage: "game",
            hero: "build",
            strip: ["winSummary"],
            main: ["winSteps"],
            side: [],
            under: [],
            more: [],
            foot: ["winItems", "winLobby", "winNotes"],
            runeCompact: false,
        });
        const bare = lolmixWinStageLayout({
            stage: "game",
            hasKeystones: true,
            hasBuild: false,
            hasRunes: false,
            hasItems: false,
        });
        expect(bare.strip).toEqual(["winSummary"]);
        expect(bare.main).toEqual(["winSteps"]);
        expect(bare.foot).toEqual(["winLobby", "winNotes"]);
    });

    test("without a keystone table and a build there is nothing to open", () => {
        for (const stage of ["champ-select", "game"] as const) {
            const layout = lolmixWinStageLayout({
                stage,
                hasKeystones: false,
                hasBuild: false,
                hasRunes: false,
                hasItems: true,
            });
            expect(layout.strip).toEqual([]);
            expect(layout.main).toEqual([
                stage === "game" ? "winSteps" : "winSummoners",
            ]);
        }
        expect(
            lolmixWinStageLayout({
                stage: "champ-select",
                hasKeystones: false,
                hasBuild: true,
                hasRunes: true,
                hasItems: true,
            }).strip,
        ).toEqual(["winHeading"]);
    });

    test("the card layouts have no foot", () => {
        for (const stage of ["champ-select", "game"] as const) {
            expect(
                lolmixStageLayout({
                    stage,
                    hasRunes: true,
                    buildBlocks: ALL_BLOCKS,
                }).foot,
            ).toEqual([]);
        }
    });
});

describe("win-rate panel state", () => {
    test("the selected keystone belongs to one champion and lane", () => {
        const selection = { scope: "35:jungle", keystoneId: 9923 };
        expect(lolmixSelectedWinKeystoneId(selection, "35:jungle")).toBe(9923);
        expect(
            lolmixSelectedWinKeystoneId(selection, "35:support"),
        ).toBeUndefined();
        expect(
            lolmixSelectedWinKeystoneId(selection, undefined),
        ).toBeUndefined();
        expect(
            lolmixSelectedWinKeystoneId(undefined, "35:jungle"),
        ).toBeUndefined();
    });

    test("what is open is remembered by key, for the same scope", () => {
        let state = lolmixWinOpenAfter(undefined, "35:jungle", "a/tail", true);
        expect(state).toEqual({ scope: "35:jungle", keys: ["a/tail"] });
        state = lolmixWinOpenAfter(state, "35:jungle", "b", true);
        // Opening twice changes nothing.
        state = lolmixWinOpenAfter(state, "35:jungle", "b", true);
        expect(state?.keys).toEqual(["a/tail", "b"]);
        expect(lolmixWinIsOpen(state, "35:jungle", "b")).toBe(true);
        expect(lolmixWinIsOpen(state, "35:jungle", "c")).toBe(false);
        expect(lolmixWinIsOpen(state, "1:top", "b")).toBe(false);
        expect(lolmixWinIsOpen(state, undefined, "b")).toBe(false);
        expect(lolmixWinIsOpen(undefined, "35:jungle", "b")).toBe(false);

        state = lolmixWinOpenAfter(state, "35:jungle", "a/tail", false);
        expect(state?.keys).toEqual(["b"]);
        expect(
            lolmixWinOpenAfter(state, "35:jungle", "b", false),
        ).toBeUndefined();
    });

    test("another champion starts with everything closed", () => {
        const state = { scope: "35:jungle", keys: ["a", "b"] };
        expect(lolmixWinOpenAfter(state, "1:top", "c", true)).toEqual({
            scope: "1:top",
            keys: ["c"],
        });
        expect(lolmixWinOpenAfter(state, undefined, "c", true)).toBeUndefined();
    });
});

describe("the player's own items", () => {
    test("are kept per step, for one champion and lane", () => {
        let state = lolmixWinPathAfter(undefined, "35:jungle", "item_1", 2503);
        state = lolmixWinPathAfter(state, "35:jungle", "boots", 3020);
        expect(lolmixWinPathItems(state, "35:jungle")).toEqual({
            item_1: 2503,
            boots: 3020,
        });
        expect(lolmixWinPathItems(state, "1:top")).toEqual({});
        expect(lolmixWinPathItems(state, undefined)).toEqual({});
        // Another champion starts with none of them.
        expect(lolmixWinPathAfter(state, "1:top", "item_2", 3089)).toEqual({
            scope: "1:top",
            items: { item_2: 3089 },
        });
        expect(
            lolmixWinPathAfter(state, undefined, "item_2", 3089),
        ).toBeUndefined();
    });

    test("a step takes one item, and none again when it is undone", () => {
        let state = lolmixWinPathAfter(undefined, "35:jungle", "item_1", 2503);
        state = lolmixWinPathAfter(state, "35:jungle", "item_1", 3100);
        expect(state?.items).toEqual({ item_1: 3100 });
        expect(
            lolmixWinPathAfter(state, "35:jungle", "item_1", undefined),
        ).toBeUndefined();
    });

    test("an item chosen for another slot moves there", () => {
        let state = lolmixWinPathAfter(undefined, "35:jungle", "item_3", 2503);
        state = lolmixWinPathAfter(state, "35:jungle", "item_2", 3100);
        state = lolmixWinPathAfter(state, "35:jungle", "item_1", 2503);
        expect(state?.items).toEqual({ item_1: 2503, item_2: 3100 });
    });
});

/// <reference types="bun" />
import { describe, expect, test } from "bun:test";
import type { Dataset } from "@draftgap/core/src/models/dataset/Dataset";
import type { LolmixAnalyzeResponse } from "../../api/lolmix-api";
import { parseLolmixBuildPlan } from "../../api/lolmix-build-plan";
import {
    lolmixBuildView,
    lolmixInGameBuildView,
    type LolmixBuildView,
} from "./lolmix-build";
import { lolmixAdaptationTitle } from "./lolmix-build-lobby";
import { lolmixAvailableBuildBlocks } from "./lolmix-layout";

const ITEMS: Record<number, string> = {
    1: "Sword",
    2: "Potion",
    10: "Greaves",
    11: "Steelcaps",
    12: "Treads",
    20: "First",
    21: "Second",
    22: "Other Second",
    23: "Hourglass",
    24: "Banner",
};
const dataset = {
    version: "15.24.1",
    championData: {},
    itemData: Object.fromEntries(
        Object.entries(ITEMS).map(([id, name]) => [id, { id: +id, name }]),
    ),
    summonerSpellData: {
        3: { id: "A", key: 3, name: "Exhaust" },
        4: { id: "B", key: 4, name: "Flash" },
        14: { id: "C", key: 14, name: "Ignite" },
    },
} as unknown as Dataset;

const base: LolmixAnalyzeResponse = {
    schema_version: 1,
    champion_id: 1,
    champion_name: "Annie",
    lane: "middle",
    patch: "30",
    tier: "all",
    queue: 420,
    region: "all",
    top_n: 8,
    sections_requested: null,
    sections_returned: [],
    enemies: [
        {
            champion_id: 238,
            champion_name: "Zed",
            lane: "middle",
            slot: "lane",
        },
        { champion_id: 122, champion_name: "Darius", lane: "top", slot: "top" },
        {
            champion_id: 64,
            champion_name: "Lee Sin",
            lane: "jungle",
            slot: "jungle",
        },
    ],
    warnings: [],
    sections: [],
};

type Raw = Record<string, unknown>;

const oldPlan: Raw = {
    version: 1,
    enemies_known: 3,
    enemies_total: 5,
    summoners: {
        pick: { spell_ids: [4, 14], share: 0.7 },
        alternatives: [],
    },
    skills: {
        max_order: {
            pick: { sequence: "QWE", share: 0.5, wr_flag: "lower" },
            alternatives: [{ sequence: "WQE", share: 0.3, wr_flag: "higher" }],
        },
        start: {
            pick: { sequence: "QWEQQR", share: 0.5 },
            alternatives: [{ sequence: "WQEQQR", share: 0.3 }],
        },
    },
    starter: { pick: { item_ids: [1, 2], share: 0.8 }, alternatives: [] },
    boots: {
        pick: { item_ids: [10], share: 0.5 },
        alternatives: [{ item_ids: [11], share: 0.3 }],
    },
    core: {
        item_ids: [20, 21],
        share: 0.4,
        path_item_ids: [20, 10, 21],
        boots_position: 2,
    },
    core_alternatives: [],
    later: [{ slot: 3, options: [{ item_ids: [23], share: 0.3 }] }],
    adaptations: [],
    notes: [],
};

const withShape = (choice: unknown, shape: string, more: Raw = {}) => ({
    ...(choice as Raw),
    shape,
    effective_options: 2.4,
    ...more,
});

function view(changes: Raw = {}): LolmixBuildView {
    const plan = parseLolmixBuildPlan({ ...oldPlan, ...changes });
    return lolmixBuildView({ ...base, build_plan: plan }, dataset)!;
}

const note = (changes: Raw): Raw => ({
    section: "boots",
    slot: "lane",
    enemy_champion_id: 238,
    kind: "more",
    item_ids: [11],
    share_from: 0.3,
    share_to: 0.4,
    ...changes,
});

const lobbyBoots = (change: Raw = {}) => ({
    boots: {
        options: [
            { item_ids: [11], share: 0.3, lobby_share: 0.5 },
            { item_ids: [10], share: 0.5, lobby_share: 0.35 },
        ],
        change: {
            kind: "pick",
            item_ids: [11],
            share: 0.3,
            lobby_share: 0.5,
            confidence: "supported",
            rests_on: ["lane"],
            wr_flag: null,
            ...change,
        },
    },
});

const shift = (id: number, changes: Raw = {}): Raw => ({
    item_ids: [id],
    kind: "more",
    share: 0.34,
    lobby_share: 0.56,
    by_enemy: { lane: 0.19, jungle: 0.015, top: -0.005 },
    in_plan: true,
    ...changes,
});

describe("a plan from an older server", () => {
    test("adds nothing to the card", () => {
        const old = view();
        expect(old.lobby).toBeUndefined();
        expect(old.secondItem).toBeUndefined();
        expect(old.firstItem).toBeUndefined();
        expect(old.boots?.note).toBeUndefined();
        expect(old.boots?.lobby).toBeUndefined();
        expect(old.boots?.shape).toBeUndefined();
        expect(old.core?.shape).toBeUndefined();
        expect(old.skills.maxOrder?.shown).toBeUndefined();
        expect(old.skills.start?.shown).toBeUndefined();
    });

    test("keeps its liberal skill flags hidden, as before", () => {
        const { maxOrder } = view().skills;
        expect(maxOrder?.pick.wrFlag).toBeUndefined();
        expect(maxOrder?.alternatives[0].wrFlag).toBeUndefined();
    });
});

describe("skill choices", () => {
    const skills = (shape: string, flag: string | null, highlights: Raw[]) =>
        view({
            highlights,
            skills: {
                max_order: {
                    shape,
                    pick: { sequence: "QWE", share: 0.5 },
                    alternatives: [
                        { sequence: "EQW", share: 0.3 },
                        { sequence: "WQE", share: 0.2, wr_flag: flag },
                    ],
                },
            },
        }).skills.maxOrder;

    test("shows no other order for a settled choice", () => {
        expect(skills("settled", null, [])?.shown).toBeUndefined();
    });

    test("shows the most played other order when the choice is real", () => {
        expect(skills("split", null, [])?.shown?.sequence.join("")).toBe("EQW");
    });

    test("shows an order whose mark is no highlight", () => {
        expect(skills("lean", "higher", [])?.shown?.sequence.join("")).toBe(
            "WQE",
        );
    });

    test("prefers a marked order", () => {
        const choice = skills("split", "higher", [
            {
                type: "less_played_stronger",
                section: "skills_max_order",
                sequence: "WQE",
                share: 0.2,
                wr_flag: "higher",
                in_plan: true,
            },
        ]);
        expect(choice?.shown?.sequence.join("")).toBe("WQE");
        expect(choice?.shown?.contrast).toBe("less_played_stronger");
        expect(choice?.rare).toBeUndefined();
    });
});

describe("points worth a second look", () => {
    const point = (changes: Raw): Raw => ({
        type: "less_played_stronger",
        section: "boots",
        item_ids: [11],
        share: 0.3,
        wr_flag: "higher",
        in_plan: true,
        ...changes,
    });

    test("spell out the mark of an option the card lists", () => {
        const { boots } = view({ highlights: [point({})] });
        expect(boots?.alternatives[0]).toMatchObject({
            contrast: "less_played_stronger",
            wrFlag: "higher",
        });
        expect(boots?.rare).toBeUndefined();
    });

    test("add an option too rare to be listed", () => {
        const { summoners } = view({
            highlights: [
                point({
                    section: "summoners",
                    item_ids: undefined,
                    spell_ids: [3, 4],
                    share: 0.06,
                    in_plan: false,
                }),
            ],
        });
        expect(summoners?.rare?.spells.map((spell) => spell.name)).toEqual([
            "Exhaust",
            "Flash",
        ]);
        expect(summoners?.rare?.contrast).toBe("less_played_stronger");
        expect(summoners?.alternatives).toEqual([]);
    });

    test("find a listed pair of summoners in either order", () => {
        const { summoners } = view({
            highlights: [
                point({
                    section: "summoners",
                    item_ids: undefined,
                    spell_ids: [14, 4],
                }),
            ],
        });
        expect(summoners?.pick.contrast).toBe("less_played_stronger");
        expect(summoners?.rare).toBeUndefined();
    });

    test("name a first item, which has no row of its own", () => {
        const firstItem = (support_quest: boolean) =>
            view({
                first_item: {
                    pick: { item_ids: [20], share: 0.8 },
                    support_quest,
                },
                highlights: [
                    point({
                        section: "first_item",
                        type: "popular_weaker",
                        item_ids: [22],
                        wr_flag: "lower",
                    }),
                ],
            }).firstItem;
        expect(firstItem(false)?.items[0].name).toBe("Other Second");
        expect(firstItem(false)?.wrFlag).toBe("lower");
        expect(firstItem(false)?.label).toBe("First item");
        // A support does not buy it.
        expect(firstItem(true)?.label).toBe("Quest upgrade");
    });
});

describe("the second item given the first", () => {
    const second = (shape: string, alternatives: Raw[], more: Raw = {}) =>
        view({
            second_after_first: {
                first_item_ids: [20],
                games: 1200,
                shape,
                pick: { item_ids: [21], share: 0.6 },
                alternatives,
            },
            ...more,
        }).secondItem;
    const other = { item_ids: [22], share: 0.25 };

    test("is left out when the core already says it", () => {
        expect(second("settled", [])).toBeUndefined();
        expect(
            second("lean", [other], {
                core_alternatives: [{ item_ids: [22, 20], share: 0.2 }],
            }),
        ).toBeUndefined();
    });

    test("shows a pair no listed core has", () => {
        const shown = second("lean", [other]);
        expect(shown?.first[0].name).toBe("First");
        expect(shown?.alternatives[0].items[0].name).toBe("Other Second");
        expect(shown?.title).toContain("opened with First");
    });

    test("shows a real choice even when both cores are listed", () => {
        expect(
            second("split", [other], {
                core_alternatives: [{ item_ids: [20, 22], share: 0.2 }],
            })?.shape,
        ).toBe("split");
    });

    test("names the support quest upgrade", () => {
        expect(
            second("split", [other], {
                first_item: {
                    support_quest: true,
                    pick: { item_ids: [20], share: 0.8 },
                },
            })?.title,
        ).toContain("quest upgrade First");
    });
});

describe("boots and the core", () => {
    const boots = (withCore: Raw, changes: Raw = {}) =>
        view({
            boots: {
                ...(oldPlan.boots as Raw),
                shape: "split",
                with_core: withCore,
                ...changes,
            },
        }).boots;

    test("warns when the pick is rare with the core", () => {
        const note = boots({
            games: 1000,
            pick_share: 0.001,
            pick_fits: false,
            options: [
                { item_ids: [11], share: 0.69 },
                { item_ids: [12], share: 0.31 },
            ],
        })?.note;
        expect(note?.kind).toBe("rare");
        expect(note?.options.map((option) => option.items[0].name)).toEqual([
            "Steelcaps",
            "Treads",
        ]);
        expect(note?.title).toContain("Greaves: <1%");
    });

    test("says nothing when they go together", () => {
        expect(
            boots({ pick_share: 0.6, pick_fits: true, options: [] })?.note,
        ).toBeUndefined();
        expect(boots({ pick_fits: "yes" })?.note).toBeUndefined();
    });

    test("keeps shares over all games apart from boots chosen with the core", () => {
        const shares = (chosen_among: string) =>
            view({
                boots: { ...(oldPlan.boots as Raw), chosen_among },
                adaptations: [
                    note({ item_ids: [12] }),
                    note({ section: "item_2", item_ids: [23] }),
                ],
            }).adaptations.map((entry) => entry.otherPopulation);
        expect(shares("core_games")).toEqual([true, false]);
        expect(shares("all_games")).toEqual([false, false]);
    });

    test("says when the boots are chosen among the games with the core", () => {
        const followed = boots(
            { pick_share: 0.69, pick_fits: true, options: [] },
            {
                chosen_among: "core_games",
                pick: { item_ids: [11], share: 0.69 },
                alternatives: [{ item_ids: [12], share: 0.31 }],
                most_picked_overall: {
                    pick: { item_ids: [10], share: 0.38 },
                    alternatives: [],
                    core_share: 0.001,
                },
            },
        );
        expect(followed?.note?.kind).toBe("follows");
        expect(followed?.note?.options).toEqual([]);
        expect(followed?.note?.title).toContain(
            "over all games Greaves are the most common (38%)",
        );
        expect(
            boots(
                { pick_share: 0.6, pick_fits: true, options: [] },
                { chosen_among: "all_games", most_picked_overall: null },
            )?.note,
        ).toBeUndefined();
    });
});

describe("a lobby change", () => {
    test("stands beside the pick and replaces the notes about it", () => {
        const changed = view({
            lobby: lobbyBoots(),
            adaptations: [
                note({ lobby_effect: "holds" }),
                note({ slot: "top", kind: "less", item_ids: [10] }),
                note({ item_ids: [12] }),
            ],
        });
        expect(changed.boots?.pick.items[0].name).toBe("Greaves");
        expect(changed.boots?.lobby).toMatchObject({
            label: "Steelcaps",
            text: "leads",
            shares: "30%→50%",
        });
        expect(changed.boots?.lobby?.restsOn.map((e) => e.name)).toEqual([
            "Zed",
        ]);
        expect(changed.adaptations.map((entry) => entry.label)).toEqual([
            "Treads",
        ]);
    });

    test("keeps the win-rate signal of the notes it replaces and names its enemies", () => {
        const signalled = (...signals: (string | null)[]) =>
            view({
                lobby: lobbyBoots(),
                adaptations: signals.map((wr_signal, index) =>
                    note({
                        wr_signal,
                        ...(index > 0
                            ? { slot: "top", enemy_champion_id: 122 }
                            : {}),
                    }),
                ),
            }).boots?.lobby;
        // The signal is from the games against Zed, not from this lobby.
        expect(signalled("better", null)?.wrSignal).toBe("better");
        expect(
            signalled("better", null)?.signalEnemies.map((e) => e.name),
        ).toEqual(["Zed"]);
        expect(
            signalled("better", "better")?.signalEnemies.map((e) => e.name),
        ).toEqual(["Zed", "Darius"]);
        const divided = signalled("better", "worse");
        expect(divided?.wrSignal).toBeUndefined();
        expect(divided?.signalEnemies).toEqual([]);
    });

    test("is worded as uncertain when it is only leaning", () => {
        const change = view({
            lobby: lobbyBoots({ confidence: "leaning", rests_on: [] }),
        }).boots?.lobby;
        expect(change?.text).toBe("may lead");
        expect(change?.title).toContain("Less certain");
        expect(change?.title).toContain("No single enemy");
    });

    test("does not say that a leader rises when its own share falls", () => {
        expect(
            view({ lobby: lobbyBoots({ share: 0.37, lobby_share: 0.33 }) })
                .boots?.lobby?.shares,
        ).toBe("33%");
    });

    test("is no suggestion when its players win less", () => {
        const quiet = view({ lobby: lobbyBoots({ wr_flag: "lower" }) });
        expect(quiet.boots?.lobby).toBeUndefined();
        expect(quiet.lobby).toBeUndefined();
    });

    test("towards the pick itself is no change", () => {
        expect(
            view({ lobby: lobbyBoots({ item_ids: [10] }) }).boots?.lobby,
        ).toBeUndefined();
    });

    test("towards another build never looks like an item tip", () => {
        const other = view({
            lobby: {
                ...lobbyBoots({ kind: "build" }),
                skills_start: {
                    options: [],
                    change: {
                        kind: "pick",
                        sequence: "WQEQQR",
                        share: 0.3,
                        lobby_share: 0.5,
                    },
                },
            },
        });
        expect(other.boots?.lobby).toBeUndefined();
        expect(other.skills.start?.lobby).toBeUndefined();
        expect(other.lobby?.more).toEqual([]);
        expect(other.lobby?.otherBuild?.map((e) => e.item.name)).toEqual([
            "Steelcaps",
        ]);
    });
});

describe("items of this lobby", () => {
    test("lists risers and fallers and names the main enemy", () => {
        const { lobby } = view({
            situational: {
                items: [
                    shift(23),
                    shift(24, {
                        kind: "less",
                        share: 0.3,
                        lobby_share: 0.2,
                        by_enemy: { lane: -0.04, top: -0.04 },
                    }),
                ],
                other_build: [],
            },
        });
        expect(lobby?.more[0].shares).toBe("34%→56%");
        expect(lobby?.more[0].mainEnemy?.name).toBe("Zed");
        expect(lobby?.more[0].title).toContain("+19 points vs Zed alone");
        expect(lobby?.less[0].mainEnemy).toBeUndefined();
        expect(lobby?.otherBuild).toBeUndefined();
    });

    test("say nothing when both lists are empty", () => {
        expect(
            view({ situational: { items: [], other_build: [] } }).lobby,
        ).toBeUndefined();
    });

    test("open the row for this draft without any note", () => {
        const situational = { items: [shift(23)], other_build: [] };
        const blocks = lolmixAvailableBuildBlocks(view({ situational }));
        expect(blocks.has("adaptations")).toBe(true);
        expect(lolmixAvailableBuildBlocks(view()).has("adaptations")).toBe(
            false,
        );
    });

    test("replace a note about the same item, unless it has a signal", () => {
        const items = { items: [shift(23)], other_build: [] };
        const itemNote = note({ section: "item_2", item_ids: [23] });
        const merged = view({ situational: items, adaptations: [itemNote] });
        expect(merged.adaptations).toEqual([]);
        expect(merged.lobby?.more[0].title).toContain("Item 2: Hourglass");

        const signalled = view({
            situational: items,
            adaptations: [{ ...itemNote, wr_signal: "worse" }],
        });
        expect(signalled.adaptations).toHaveLength(1);
        expect(signalled.lobby).toBeUndefined();
    });

    test("puts notes about another build on the line that says so", () => {
        const other = view({
            adaptations: [
                note({ section: "item_2", item_ids: [23], other_build: true }),
            ],
        });
        expect(other.adaptations).toEqual([]);
        expect(other.lobby?.otherBuild?.[0].item.name).toBe("Hourglass");
        expect(other.lobby?.otherBuild?.[0].shares).toBeUndefined();
    });
});

describe("items of another build", () => {
    const itemNote = (changes: Raw) =>
        note({ section: "item_2", item_ids: [22], ...changes });

    test("are listed only when they are bought more often", () => {
        const { lobby } = view({
            situational: {
                items: [],
                other_build: [shift(23), shift(24, { kind: "less" })],
            },
        });
        expect(lobby?.otherBuild?.map((e) => e.item.name)).toEqual([
            "Hourglass",
        ]);
    });

    test("leave out single-enemy notes once the lobby has named some", () => {
        const { lobby, adaptations } = view({
            situational: { items: [], other_build: [shift(23)] },
            adaptations: [itemNote({ other_build: true })],
        });
        expect(adaptations).toEqual([]);
        expect(lobby?.otherBuild?.map((e) => e.item.name)).toEqual([
            "Hourglass",
        ]);
    });

    test("a note against the direction of the lobby item stays", () => {
        const { adaptations } = view({
            situational: { items: [shift(22)], other_build: [] },
            adaptations: [itemNote({ kind: "less" })],
        });
        expect(adaptations).toHaveLength(1);
        // The row counts the item at any time, the note one slot.
        expect(adaptations[0].text).toBe("less common as item 2 vs Zed");
    });
});

describe("notes the lobby undoes", () => {
    test("leave the advice and are grouped by enemy", () => {
        const undone = view({
            adaptations: [
                note({
                    lobby_effect: "reversed",
                    lobby_share: 0.2,
                    lobby_against: "top",
                }),
                note({
                    section: "summoners",
                    item_ids: undefined,
                    spell_ids: [3, 4],
                    lobby_effect: "cancelled",
                    lobby_against: "jungle",
                }),
                note({ slot: "jungle", lobby_effect: "holds" }),
            ],
        });
        expect(undone.adaptations.map((entry) => entry.enemy.slot)).toEqual([
            "jungle",
        ]);
        expect(undone.lobby?.undone).toHaveLength(1);
        const [group] = undone.lobby!.undone;
        expect(group.text).toBe("more common vs Zed alone, not in this lobby");
        expect(group.options).toHaveLength(2);
        expect(group.title).toContain("Darius pushes the other way");
    });

    test("an item note names its slot beside the same item of the lobby", () => {
        const { lobby } = view({
            situational: { items: [shift(23)], other_build: [] },
            adaptations: [
                note({
                    section: "item_1",
                    item_ids: [23],
                    lobby_effect: "cancelled",
                    lobby_against: "top",
                }),
                note({
                    section: "item_2",
                    item_ids: [22],
                    lobby_effect: "cancelled",
                    lobby_against: "top",
                }),
            ],
        });
        expect(lobby?.more.map((entry) => entry.item.name)).toEqual([
            "Hourglass",
        ]);
        expect(lobby?.undone.map((group) => group.text)).toEqual([
            "more common as item 1 vs Zed alone, not in this lobby",
            "more common as item 2 vs Zed alone, not in this lobby",
        ]);
    });

    // Zed can be the whole lobby here.
    test("a shift that is only too small is not said to be absent", () => {
        const { lobby } = view({
            adaptations: [
                note({
                    section: "item_1",
                    item_ids: [23],
                    lobby_effect: "cancelled",
                    lobby_share: 0.33,
                    lobby_against: null,
                }),
            ],
        });
        expect(lobby?.undone[0].text).toBe(
            "more common as item 1 vs Zed, little change in the lobby estimate",
        );
    });

    test("a note that holds says so in its tooltip", () => {
        const [held] = view({
            adaptations: [note({ lobby_effect: "holds", lobby_share: 0.42 })],
        }).adaptations;
        expect(lolmixAdaptationTitle(held)).toContain("about 42%");
    });
});

describe("the in-game view", () => {
    const full: Raw = {
        summoners: withShape(oldPlan.summoners, "split"),
        starter: withShape(oldPlan.starter, "open"),
        boots: withShape(oldPlan.boots, "split"),
        second_after_first: {
            first_item_ids: [20],
            shape: "split",
            pick: { item_ids: [21], share: 0.5 },
            alternatives: [{ item_ids: [22], share: 0.4 }],
        },
        situational: {
            items: [shift(23), shift(24, { kind: "less" })],
            other_build: [shift(22)],
        },
        adaptations: [note({ item_ids: [12], lobby_effect: "cancelled" })],
    };

    test("keeps only items bought more often", () => {
        const game = lolmixInGameBuildView(view(full));
        expect(game.lobby?.more).toHaveLength(1);
        expect(game.lobby?.less).toEqual([]);
        expect(game.lobby?.otherBuild).toBeUndefined();
        expect(game.lobby?.undone).toEqual([]);
        expect(game.secondItem).toBeUndefined();
        expect(game.starter?.shape).toBeUndefined();
        expect(game.boots?.shape).toBe("split");
    });

    test("keeps bare marks but no words, rare options or other orders", () => {
        const stronger = (changes: Raw): Raw => ({
            type: "less_played_stronger",
            section: "summoners",
            share: 0.06,
            wr_flag: "higher",
            ...changes,
        });
        const noted = view({
            ...full,
            skills: {
                start: {
                    shape: "split",
                    pick: { sequence: "QWEQQR", share: 0.5 },
                    alternatives: [{ sequence: "WQEQQR", share: 0.4 }],
                },
            },
            highlights: [
                stronger({ spell_ids: [3, 4], in_plan: false }),
                stronger({
                    section: "boots",
                    type: "popular_weaker",
                    item_ids: [10],
                    wr_flag: "lower",
                }),
            ],
        });
        expect(noted.summoners?.rare).toBeDefined();
        expect(noted.skills.start?.shown).toBeDefined();
        const game = lolmixInGameBuildView(noted);
        expect(game.summoners?.rare).toBeUndefined();
        expect(game.skills.start?.shown).toBeUndefined();
        expect(game.boots?.pick.wrFlag).toBe("lower");
        expect(game.boots?.pick.contrast).toBeUndefined();
    });

    test("gives the one line to a boots change, then to a misfit", () => {
        const changed = lolmixInGameBuildView(
            view({ ...full, lobby: lobbyBoots() }),
        );
        expect(changed.boots?.lobby?.label).toBe("Steelcaps");
        expect(changed.lobby).toBeUndefined();

        const misfit = lolmixInGameBuildView(
            view({
                ...full,
                lobby: lobbyBoots(),
                boots: withShape(oldPlan.boots, "split", {
                    with_core: { pick_fits: false, options: [] },
                }),
            }),
        );
        expect(misfit.boots?.note?.kind).toBe("rare");
        expect(misfit.boots?.lobby).toBeUndefined();
        expect(misfit.lobby).toBeUndefined();
    });

    test("leaves an older server's view as it is", () => {
        const old = view();
        expect(lolmixInGameBuildView(old)).toEqual(old);
    });
});

describe("malformed additions", () => {
    test("never cost the plan", () => {
        const odd = view({
            highlights: [{ type: "x" }, null],
            lobby: { boots: { change: { kind: "pick" } }, starter: 3 },
            situational: { items: "none", other_build: [{}] },
            second_after_first: { first_item_ids: [] },
            boots: withShape(oldPlan.boots, "sideways", { with_core: 1 }),
        });
        expect(odd.boots?.shape).toBeUndefined();
        expect(odd.boots?.lobby).toBeUndefined();
        expect(odd.lobby).toBeUndefined();
        expect(odd.secondItem).toBeUndefined();
        expect(odd.core).toBeDefined();
    });
});

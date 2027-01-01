import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { resolve } from "node:path";
import type { Dataset } from "../../packages/core/src/models/dataset/Dataset";
import { Role } from "../../packages/core/src/models/Role";
import {
  buildLolmixAnalyzeRequest,
  checkLolmixConnection,
  fetchLolmixRecommendations,
  LOLMIX_RECOMMENDATION_SECTIONS,
  lolmixAnalyzeEndpoint,
  parseLolmixResponse,
  withLolmixItemPath,
} from "../../apps/frontend/src/api/lolmix-api";
import {
  lolmixRunePageDisplayEntries,
  lolmixRunePageRecommendedEntry,
  parseLolmixReadableRunePage,
  lolmixWarningLines,
  parseLolmixRunePageKey,
  visibleLolmixSections,
} from "../../apps/frontend/src/components/lolmix/lolmix-display";
import { lolmixBuildView } from "../../apps/frontend/src/components/lolmix/lolmix-build";
import { lolmixWinTableOfStep } from "../../apps/frontend/src/components/lolmix/lolmix-win-steps";
import type { LolmixWinDecision } from "../../apps/frontend/src/api/lolmix-win-tables";
import { lolmixRuneView } from "../../apps/frontend/src/components/lolmix/lolmix-rune-recs";
import { lolmixRepo, requireRepositories } from "../lib/cross-repo";
import { ownedSpawnOptions, stopOwned } from "../lib/owned-process";
import { waitReady } from "../lib/wait-ready";

requireRepositories();
type Server = {
  process: Bun.Subprocess<"pipe", "pipe", "inherit">;
  host: string;
  port: number;
};
const servers: Server[] = [];

async function startServer(schema?: number) {
  const args = [
    "uv",
    "run",
    "--locked",
    "--no-sync",
    "python",
    resolve(import.meta.dir, "lolmix-contract-server.py"),
  ];
  if (schema !== undefined) args.push("--schema-version", String(schema));
  const child = Bun.spawn(args, {
    ...ownedSpawnOptions,
    cwd: lolmixRepo,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "inherit",
  });
  const reader = child.stdout.getReader();
  const decoder = new TextDecoder();
  let text = "";
  try {
    const ready = async () => {
      while (!text.includes("\n")) {
        const next = await reader.read();
        if (next.done) throw new Error(`LoLMix fixture server exited: ${text}`);
        text += decoder.decode(next.value, { stream: true });
      }
      return JSON.parse(text.split("\n")[0]!);
    };
    const address = await waitReady(
      ready(),
      new AbortController().signal,
      15_000,
      "LoLMix fixture server startup timed out.",
    );
    const owned = {
      process: child,
      host: address.host as string,
      port: address.port as number,
    };
    servers.push(owned);
    return owned;
  } catch (error) {
    await stopOwned(child, () => child.stdin.end());
    throw error;
  } finally {
    reader.releaseLock();
  }
}

const dataset = {
  championData: Object.fromEntries(
    [
      [157, "Yasuo"],
      [122, "Darius"],
      [238, "Zed"],
      [121, "Khazix"],
    ].map(([id, name]) => [String(id), { key: String(id), id: name, name }]),
  ),
} as Dataset;
const pick = (championKey: string, role: Role) => ({ championKey, role });
const request = buildLolmixAnalyzeRequest({
  minShare: 0.01,
  buildPick: { team: "ally", index: 0 },
  allyTeam: [pick("157", Role.Middle)],
  opponentTeam: [
    pick("122", Role.Top),
    pick("238", Role.Middle),
    pick("121", Role.Jungle),
  ],
  allyTeamComp: new Map([[Role.Middle, "157"]]),
  opponentTeamComp: new Map([
    [Role.Top, "122"],
    [Role.Middle, "238"],
    [Role.Jungle, "121"],
  ]),
  dataset,
});
if (!request.ok) throw new Error(request.message);
// The current client asks for the build_plan and win_tables pseudo-sections;
// the installed (plan-unaware) client asks for exactly the legacy sections.
const newClientPayload = request.payload;
// The view models read names and icons from a full dataset; empty maps are
// enough for these contract checks.
const viewDataset = {
  ...dataset,
  itemData: {},
  summonerSpellData: {},
  runeData: {},
  runePathData: {},
  statShardData: {},
} as Dataset;
const payload = {
  ...request.payload,
  sections: [...LOLMIX_RECOMMENDATION_SECTIONS],
};
const planAwareSections = [...LOLMIX_RECOMMENDATION_SECTIONS, "build_plan"];
let server: Server;

beforeAll(async () => {
  server = await startServer();
}, 20_000);
afterAll(async () => {
  await Promise.all(
    servers.map(({ process: child }) =>
      stopOwned(child, () => child.stdin.end()),
    ),
  );
}, 10_000);

async function postRaw(body: unknown) {
  const response = await fetch(
    lolmixAnalyzeEndpoint(server.host, server.port)!,
    {
      method: "POST",
      body: JSON.stringify(body),
      headers: { "Content-Type": "application/json" },
    },
  );
  expect(response.status).toBe(200);
  return (await response.json()) as Record<string, unknown>;
}

function expectRuneRecommendation(value: unknown) {
  const rec = value as {
    version: number;
    page_stats: string;
    default_page_id: string;
    draft: Record<string, unknown>;
    pages: {
      id: string;
      role: string;
      reason: string;
      label: string;
      key: string;
      slots: { slot: string; rune_id: number }[];
      variants: { kind: string; label: string; key: string }[];
    }[];
  };
  expect(rec.version).toBe(1);
  expect(rec.page_stats).toBe("keystone");
  expect(rec.default_page_id).toBe(rec.pages[0]!.id);
  expect(rec.draft.failed_slots).toEqual(["jungle"]);
  expect(rec.pages.map((page) => [page.label, page.reason])).toEqual([
    ["Electrocute", "most_played"],
    ["Dark Harvest", "alt_keystone"],
  ]);
  expect(rec.pages[0]!.role).toBe("recommended");
  expect(parseLolmixRunePageKey(rec.pages[0]!.key)?.kind).toBe("pick");
  expect(rec.pages[0]!.slots).toHaveLength(9);
  const [variant] = rec.pages[1]!.variants;
  expect(variant?.kind).toBe("lolalytics_highest_win");
  expect(variant?.label).toBe("Lolalytics Highest Win");
  expect(parseLolmixRunePageKey(variant!.key)?.kind).toBe("win");
}

/**
 * Every value the server sent is in the parsed block. The parser leaves a null
 * out, but it has to know the key: its result then has it as undefined.
 */
function expectNothingLost(sent: unknown, parsed: unknown, path: string) {
  if (sent === null) {
    expect(parsed, path).toBeUndefined();
  } else if (Array.isArray(sent)) {
    expect(parsed, path).toHaveLength(sent.length);
    sent.forEach((item, index) =>
      expectNothingLost(
        item,
        (parsed as unknown[])[index],
        `${path}[${index}]`,
      ),
    );
  } else if (typeof sent === "object") {
    for (const [key, value] of Object.entries(sent as object)) {
      if (!Object.hasOwn(parsed as object, key))
        throw new Error(`The parser does not read ${path}.${key}.`);
      expectNothingLost(
        value,
        (parsed as Record<string, unknown>)[key],
        `${path}.${key}`,
      );
    }
  } else {
    expect(parsed, path).toBe(sent);
  }
}

describe("DraftGap client against the real LoLMix HTTP and export stack", () => {
  test("connects and preserves draft metadata, contextual metrics and partial-matchup warnings", async () => {
    expect((await checkLolmixConnection(server)).status).toBe("connected");
    const result = await fetchLolmixRecommendations(
      lolmixAnalyzeEndpoint(server.host, server.port)!,
      payload,
    );
    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error(JSON.stringify(result));
    expect(result.data.champion_id).toBe(157);
    expect(result.data.lane).toBe("middle");
    expect(result.data.tier).toBe(payload.tier);
    expect(result.data.sections_requested).toEqual(payload.sections);
    expect(
      result.data.enemies.find((enemy) => enemy.champion_id === 238)?.slot,
    ).toBe("lane");
    const entry = result.data.sections.find(
      (section) => section.name === "summoners",
    )!.entries[0]!;
    expect(entry.combined_wr).toBe(0.527);
    expect(entry.context_wr).toBe(0.541);
    expect(entry.context_coverage).toBe(0.67);
    expect(entry.per_matchup.jungle).toBeNull();
    expect(entry.per_matchup.lane?.n).toBe(800);
    expect(lolmixWarningLines(result.data)[0]).toContain(
      "synthetic matchup unavailable",
    );
    expect(
      visibleLolmixSections(result.data).map((section) => section.name),
    ).not.toContain("keystones");
    const runes = result.data.sections.find(
      (section) => section.name === "rune_page",
    )!;
    // This plan-unaware request is what the installed EXE sends. Lolalytics'
    // highest-win page uses another keystone (Dark Harvest vs Electrocute), so
    // the server sends only Most Picked: through the unchanged display helpers
    // the default tab is "Most Picked", never another keystone's page.
    const recommended = lolmixRunePageRecommendedEntry(runes)!;
    expect(parseLolmixRunePageKey(recommended.name)?.kind).toBe("pick");
    expect(parseLolmixReadableRunePage(recommended.name)?.kind).toBe(
      "Most Picked",
    );
    expect(
      runes.entries.map((page) => parseLolmixRunePageKey(page.name)?.kind),
    ).toEqual(["pick"]);
    const tabs = lolmixRunePageDisplayEntries(runes);
    expect(tabs.map((tab) => tab.recommended)).toEqual([true]);
    expect(parseLolmixRunePageKey(recommended.name)?.shards).toEqual([
      5008, 5008, 5001,
    ]);
  });

  test("current client request gets floored legacy lists and an additive rune recommendation", async () => {
    const raw = await postRaw(payload);
    expect(payload.sections).not.toContain("build_plan");
    expect(raw.schema_version).toBe(1);
    expect(raw).not.toHaveProperty("build_plan");
    expectRuneRecommendation(raw.rune_recommendation);
    const parsed = parseLolmixResponse(raw)!;
    expect(parsed).toBeDefined();
    expect(
      parsed.sections
        .find((section) => section.name === "summoners")!
        .entries.map((entry) => entry.id),
    ).toEqual([4]);
    const runes = parsed.sections.find(
      (section) => section.name === "rune_page",
    )!;
    expect(runes.entries).toHaveLength(1);
  });

  test("plan-aware request returns build_plan and rune_recommendation without a build_plan section", async () => {
    const sections = planAwareSections;
    const raw = await postRaw({ ...payload, sections });
    expect(raw.schema_version).toBe(1);
    expect(raw.sections_requested).toEqual(sections);
    expect(raw.sections_returned).not.toContain("build_plan");
    expect(
      (raw.sections as { name: string }[]).map((section) => section.name),
    ).not.toContain("build_plan");
    expectRuneRecommendation(raw.rune_recommendation);
    const plan = raw.build_plan as Record<string, unknown>;
    expect(plan.version).toBe(1);
    expect(plan.enemies_known).toBe(2);
    expect(plan.enemies_total).toBe(5);
    expect(plan.enemies_used).toEqual([
      { slot: "lane", champion_id: 238 },
      { slot: "top", champion_id: 122 },
    ]);
    expect(
      (plan.summoners as { pick: { spell_ids: number[] } }).pick.spell_ids,
    ).toEqual([4, 14]);
    // Plan-aware clients keep every option in the detail lists.
    const summoners = (
      raw.sections as { name: string; entries: { id: number }[] }[]
    ).find((section) => section.name === "summoners")!;
    expect(summoners.entries.map((entry) => entry.id)).toEqual([4, 32]);
    // Plan-aware clients keep both legacy rune pages, pick first.
    const runePages = (
      raw.sections as { name: string; entries: { name: string }[] }[]
    ).find((section) => section.name === "rune_page")!;
    expect(
      runePages.entries.map((page) => parseLolmixRunePageKey(page.name)?.kind),
    ).toEqual(["pick", "win"]);
    expect(parseLolmixResponse(raw)).toBeDefined();
  });

  test("current client gets the build plan, rune recommendation and win tables through its own parser", async () => {
    // Both request-only names, after every section.
    expect(newClientPayload.sections.slice(-2)).toEqual([
      "build_plan",
      "win_tables",
    ]);
    const result = await fetchLolmixRecommendations(
      lolmixAnalyzeEndpoint(server.host, server.port)!,
      newClientPayload,
    );
    expect(result.status).toBe("success");
    if (result.status !== "success") throw new Error(JSON.stringify(result));
    expect(result.data.sections_requested).toEqual(newClientPayload.sections);
    expect(result.data.sections_returned).not.toContain("build_plan");
    const sectionNames = result.data.sections.map((section) => section.name);
    expect(sectionNames).not.toContain("build_plan");
    expect(result.data.sections_returned).not.toContain("win_tables");
    expect(sectionNames).not.toContain("win_tables");
    // The app's own request brings the block.
    expect(result.data.win_tables?.start_keystone_id).toBe(8128);
    expect(result.data.win_tables?.builds.map((b) => b.keystone_id)).toEqual([
      8128,
    ]);

    const plan = result.data.build_plan!;
    expect(plan.version).toBe(1);
    expect(plan.enemies_known).toBeLessThanOrEqual(5);
    const spellIds = plan.summoners?.pick.spell_ids;
    expect(Array.isArray(spellIds)).toBe(true);
    expect(spellIds!.every((id) => typeof id === "number")).toBe(true);
    const itemIdLists = [
      plan.starter?.pick.item_ids,
      plan.core?.item_ids,
      plan.boots?.pick.item_ids,
    ].filter((ids): ids is number[] => ids !== undefined);
    expect(plan.starter?.pick.item_ids).toEqual([1055, 2003]);
    for (const ids of itemIdLists)
      expect(ids.every((id) => typeof id === "number")).toBe(true);
    expect(lolmixBuildView(result.data, viewDataset)?.source).toBe("plan");

    const runes = lolmixRuneView(result.data, viewDataset)!;
    expect(runes.source).toBe("recommendation");
    expect(runes.pages.length).toBeLessThanOrEqual(3);
    expect(new Set(runes.pages.map((page) => page.label)).size).toBe(
      runes.pages.length,
    );
    expect(runes.defaultPageId).toBe(runes.pages[0]!.id);
    // The keys behind the card's sentences survive the trip.
    expect(runes.keystones?.rows.map((row) => row.name)).toEqual([
      "Electrocute",
      "Dark Harvest",
    ]);
    expect(runes.pages.every((page) => page.basis)).toBe(true);
  });

  test("a request that lists win_tables gets a block the client's parser reads in full", async () => {
    // An app version from before the block does not list the name, so its
    // request has none and brings no filter page and no warning about one.
    const without = await postRaw({ ...payload, sections: planAwareSections });
    expect(without).not.toHaveProperty("win_tables");
    expect(without.warnings).toHaveLength(1);

    const sections = [...planAwareSections, "win_tables"];
    const raw = await postRaw({ ...payload, sections });
    expect(raw.schema_version).toBe(1);
    expect(raw.sections_returned).not.toContain("win_tables");
    const parsed = parseLolmixResponse(raw)!;
    const tables = parsed.win_tables!;
    expect(tables).toBeDefined();
    // The parser drops what it cannot read, so nothing may be missing.
    expectNothingLost(raw.win_tables, tables, "win_tables");

    expect(tables.start_keystone_id).toBe(8128);
    expect(tables.views.map((view) => view.key)).toEqual([
      "all",
      "keystone:8128",
      "first_item:3100",
    ]);
    const keystones = tables.views[0]!.tables.find(
      (table) => table.decision === "keystone",
    )!;
    // Wins most first, whatever the pick share.
    expect(keystones.rows[0]!.key).toBe("8128");
    expect(keystones.most_picked).toBe("8112");
    expect(keystones.rows[0]!.vs.map((entry) => entry.slot).sort()).toEqual([
      "lane",
      "top",
    ]);
    const [build] = tables.builds;
    expect(build!.runes?.primary[0]).toBe(8128);
    const second = build!.steps.find((step) => step.decision === "item_2")!;
    expect(second.view).toBe("first_item:3100");
    expect(second.pick.ids).toEqual([4645]);
    expect(second.skipped).toBeUndefined();

    // A filter page that fails costs itself: named in the block, one warning.
    expect(tables.pages.failed).toEqual([
      { kind: "keystone", id: 8112, reason: "not_loaded" },
    ]);
    expect(parsed.warnings.at(-1)).toMatchObject({
      slot: "keystone",
      enemy_name: "Electrocute",
      message: "synthetic keystone page unavailable",
    });

    // Every other key is what the request without the block gets.
    const { win_tables: _block, sections_requested, warnings, ...rest } = raw;
    const { sections_requested: _asked, warnings: _w, ...before } = without;
    expect(sections_requested).toEqual(sections);
    expect(warnings).toHaveLength(2);
    expect(rest).toEqual(before);
  });

  test("the minimum pick rate of the request decides what can be a pick", async () => {
    const minShare = 0.2;
    const raw = await postRaw({ ...newClientPayload, min_share: minShare });
    const tables = parseLolmixResponse(raw)!.win_tables!;
    expect(tables.min_share).toBe(minShare);
    const rare: string[] = [];
    for (const table of tables.views.flatMap((view) => view.tables)) {
      for (const row of table.rows)
        // Not the share sent, which is rounded.
        expect(row.low_share, `${table.decision} ${row.key}`).toBe(
          row.n / table.games! < minShare,
        );
      const pick = table.rows.find((row) => row.key === table.pick);
      if (pick && table.pick_reason !== "no_row_above_floor")
        expect(pick.low_share, table.decision).toBe(false);
      rare.push(...table.rows.filter((r) => r.low_share).map((r) => r.key));
    }
    expect(rare.length).toBeGreaterThan(0);

    const endpoint = lolmixAnalyzeEndpoint(server.host, server.port)!;
    const refused = await fetch(endpoint, {
      method: "POST",
      body: JSON.stringify({ ...newClientPayload, min_share: 2 }),
      headers: { "Content-Type": "application/json" },
    });
    expect(refused.status).toBe(400);
  });

  test("a later item slot lists the row a build takes and says why it is not the table's", async () => {
    const raw = await postRaw(newClientPayload);
    const tables = parseLolmixResponse(raw)!.win_tables!;
    const [build] = tables.builds;
    const ctx = {
      dataset: undefined,
      enemies: [],
      championName: "",
      floor: 2000,
      minShare: 0.01,
    };
    const behind = (decision: LolmixWinDecision) => {
      const step = build!.steps.find((item) => item.decision === decision)!;
      return {
        step,
        table: lolmixWinTableOfStep(tables, step.view, decision, build, ctx)!,
      };
    };

    // The table's own pick is in the build already, and the item taken instead
    // has fewer games than the twelve rows a table lists.
    const third = behind("item_3");
    expect(third.step.pick.ids).toEqual([3089]);
    expect(third.step.skipped).toEqual({ key: "4645", reason: "held", by: [] });
    expect(third.table.rows.filter((row) => row.picked)).toMatchObject([
      { key: "3089" },
    ]);
    expect(third.table.note).toContain("already in the build");

    // The table's own pick is excluded by an item the build holds.
    const fourth = behind("item_4");
    expect(fourth.step.pick.ids).toEqual([3157]);
    expect(fourth.step.skipped).toEqual({
      key: "3078",
      reason: "excluded",
      by: [3100],
    });
    expect(fourth.table.note).toContain("does not allow it beside Item 3100");

    for (const step of tables.builds.flatMap((item) => item.steps)) {
      const listed = tables.views
        .find((view) => view.key === step.view)!
        .tables.find((table) => table.decision === step.decision)!
        .rows.map((row) => row.key);
      for (const row of [step.pick, ...step.close, step.most_picked])
        if (row) expect(listed, step.decision).toContain(row.key);
    }
  });

  test("the builds follow the items the player chose, and the parser reads all of it", async () => {
    const asked = withLolmixItemPath(request, {
      item_1: 3152,
      item_3: 4645,
      boots: 1,
    });
    if (!asked.ok) throw new Error(asked.message);
    const raw = await postRaw(asked.payload);
    const tables = parseLolmixResponse(raw)!.win_tables!;
    expectNothingLost(raw.win_tables, tables, "win_tables");
    expect(tables.item_path).toEqual(asked.payload.item_path);
    // The page of the chosen first item is the only one that is fetched.
    expect(tables.pages.first_items_wanted).toEqual([3152]);

    const [build] = tables.builds;
    const step = (decision: LolmixWinDecision) =>
      build!.steps.find((item) => item.decision === decision)!;
    expect(step("item_1")).toMatchObject({
      chosen: true,
      pick_reason: "chosen",
      pick: { ids: [3152] },
      instead_of: { ids: [3100] },
      // Its numbers are the keystone's, not those of the chosen item's games.
      instead_of_view: "keystone:8128",
    });
    for (const decision of ["starter", "boots", "item_2", "skill_order"])
      expect(step(decision as LolmixWinDecision).view, decision).toBe(
        "first_item:3152",
      );
    // The second slot leaves the item chosen for the third one alone.
    expect(step("item_2")).toMatchObject({
      chosen: false,
      reserved: ["4645"],
      skipped: { key: "4645", reason: "reserved" },
      pick: { ids: [3157] },
    });
    expect(step("item_3")).toMatchObject({
      chosen: true,
      pick: { ids: [4645] },
    });
    expect(build!.dropped_choices).toEqual([
      { decision: "boots", id: 1, reason: "no_row", by: [] },
    ]);
    // Runes and summoners are settled before an item is.
    expect(step("summoners").view).toBe("keystone:8128");

    const endpoint = lolmixAnalyzeEndpoint(server.host, server.port)!;
    const refused = await fetch(endpoint, {
      method: "POST",
      body: JSON.stringify({ ...newClientPayload, item_path: { item_9: 1 } }),
      headers: { "Content-Type": "application/json" },
    });
    expect(refused.status).toBe(400);
  });

  test("all items are listed whatever the slot, over all games and against the lobby", async () => {
    const raw = await postRaw(newClientPayload);
    const { items } = parseLolmixResponse(raw)!.win_tables!;
    expect(items!.enemies).toBe(2);
    expect(items!.rows.map((row) => row.key)).toEqual([
      "4645",
      "3100",
      "3157",
      "3152",
    ]);
    const [first] = items!.rows;
    expect(first!.lobby_n).toBe(4_000);
    // Second and third slot together.
    expect(first!.n).toBe(50_000);
    expect(first!.vs.map((entry) => entry.slot).sort()).toEqual([
      "lane",
      "top",
    ]);
    const lobby = items!.rows.map((row) => row.lobby_diff!);
    expect(lobby).toEqual([...lobby].sort((a, b) => b - a));
  });

  test("a support's block has its quest item, and the parser reads all of it", async () => {
    const support = buildLolmixAnalyzeRequest({
      minShare: 0.01,
      buildPick: { team: "ally", index: 0 },
      allyTeam: [pick("157", Role.Support)],
      opponentTeam: [pick("122", Role.Top), pick("238", Role.Middle)],
      allyTeamComp: new Map([[Role.Support, "157"]]),
      opponentTeamComp: new Map([
        [Role.Top, "122"],
        [Role.Middle, "238"],
      ]),
      dataset,
    });
    if (!support.ok) throw new Error(support.message);
    const raw = await postRaw(support.payload);
    const tables = parseLolmixResponse(raw)!.win_tables!;
    expectNothingLost(raw.win_tables, tables, "win_tables");

    expect(tables.notes).toContain("support_first_slot_is_quest_item");
    expect(tables.views.map((view) => view.key)).toContain("first_item:3876");
    const steps = tables.builds[0]!.steps;
    expect(steps.map((step) => step.decision)).toEqual([
      "summoners",
      "starter",
      "support_item",
      "item_1",
      "boots",
      "item_2",
      "item_3",
      "skill_order",
      "skill_start",
    ]);
    expect(
      steps.find((step) => step.decision === "support_item")!.pick.ids,
    ).toEqual([3876]);
  });

  test("the contract check notices a key the parser does not read", () => {
    expectNothingLost({ a: null, b: 1 }, { a: undefined, b: 1 }, "block");
    expect(() =>
      expectNothingLost({ a: null, b: 1 }, { b: 1 }, "block"),
    ).toThrow("block.a");
  });

  test("a response without the optional blocks still drives both cards from legacy sections", async () => {
    // An older server sends neither block, and both legacy rune pages; simulate
    // it by removing the blocks from this server's plan-aware response.
    const raw = await postRaw({ ...payload, sections: planAwareSections });
    delete raw.build_plan;
    delete raw.rune_recommendation;
    const parsed = parseLolmixResponse(raw)!;
    expect(parsed).toBeDefined();
    expect(parsed).not.toHaveProperty("build_plan");
    expect(parsed).not.toHaveProperty("rune_recommendation");
    expect(lolmixBuildView(parsed, viewDataset)?.source).toBe("fallback");
    const runes = lolmixRuneView(parsed, viewDataset)!;
    expect(runes.source).toBe("fallback");
    expect(runes.pages.map((page) => [page.id, page.label])).toEqual([
      ["pick", "Most played"],
      ["win", "Lolalytics highest win"],
    ]);
  });

  test("real server respects selected sections and surfaces field validation errors", async () => {
    const endpoint = lolmixAnalyzeEndpoint(server.host, server.port)!;
    const selected = await fetchLolmixRecommendations(endpoint, {
      ...payload,
      sections: ["summoners"],
    });
    expect(selected.status).toBe("success");
    if (selected.status === "success")
      expect(selected.data.sections_returned).toEqual(["summoners"]);
    const invalid = await fetchLolmixRecommendations(endpoint, {
      ...payload,
      my_champion_id: -1,
    });
    expect(invalid.status).toBe("validation-error");
    if (invalid.status === "validation-error") {
      expect(invalid.httpStatus).toBe(400);
      expect(invalid.error.details.length).toBeGreaterThan(0);
    }
  });

  test("rejects a future schema from both real health and recommendation responses", async () => {
    const future = await startServer(999);
    expect((await checkLolmixConnection(future)).status).toBe("error");
    const endpoint = lolmixAnalyzeEndpoint(future.host, future.port)!;
    const raw = await fetch(endpoint, {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { "Content-Type": "application/json" },
    });
    const body = (await raw.json()) as Record<string, unknown>;
    expect(body.schema_version).toBe(999);
    expect(parseLolmixResponse(body)).toBeUndefined();
    expect((await fetchLolmixRecommendations(endpoint, payload)).status).toBe(
      "unexpected-error",
    );
  }, 20_000);

  test("keeps loopback CORS origins and does not grant remote preview origins", async () => {
    const url = `http://${server.host}:${server.port}/health`;
    const local = await fetch(url, {
      headers: { Origin: "http://127.0.0.1:3000" },
    });
    expect(local.headers.get("Access-Control-Allow-Origin")).toBe(
      "http://127.0.0.1:3000",
    );
    const remote = await fetch(url, {
      headers: { Origin: "https://example.com" },
    });
    expect(remote.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });
});

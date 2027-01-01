"""Serve the real LoLMix HTTP/export stack with synthetic, offline analysis."""

from __future__ import annotations

import argparse
import json
import sys
import threading

from lolmix import server
from lolmix.core import analyze, export
from lolmix.core import runes as rune_data
from lolmix.core.types import CombinedEntry, CombinedReport, Entry


class Catalog:
    champions = {157: "Yasuo", 122: "Darius", 238: "Zed", 121: "Kha'Zix"}

    def has_champion_key(self, key: int) -> bool:
        return key in self.champions

    def champion_name(self, key: int) -> str:
        return self.champions[key]

    def champion_slug(self, key: int) -> str:
        return self.champions[key].lower().replace("'", "")

    def rune_name(self, rune_id: int) -> str:
        return rune_data.rune_name(rune_id)

    def item_name(self, item_id: int) -> str:
        return f"item:{item_id}"


def entry(
    entry_id: int, section: str, name: str, *, overall_pr: float = 0.42
) -> CombinedEntry:
    return CombinedEntry(
        id=entry_id,
        name=name,
        section=section,
        score=0.034,
        overall_wr=0.512,
        overall_pr=overall_pr,
        overall_delta=0.012,
        overall_n=1200,
        combined_wr=0.527,
        combined_pr=0.433,
        context_wr=0.541,
        context_delta=0.029,
        context_pr=0.39,
        context_coverage=0.67,
        min_delta=-0.02,
        max_delta=0.04,
        total_n_max=1600,
        per_matchup={
            "lane": Entry(4, "Flash + Ignite", 0.55, 0.4, 0.03, 0.01, 800),
            "jungle": None,
        },
    )


PICK_PAGE = ((8112, 8139, 8140, 8106), (9105, 8017), (5008, 5008, 5001))
WIN_PAGE = ((8128, 8126, 8140, 8106), (9105, 8017), (5008, 5008, 5001))


def rune_key(kind: str, page: tuple) -> str:
    primary, secondary, shards = page
    return rune_data.encode_rune_page(
        rune_data.RunePage(
            kind=kind,
            primary_path=1,
            secondary_path=0,
            primary=primary,
            secondary=secondary,
            shards=shards,
        )
    )


QUEST_ITEM = 3876


def raw_payload(n: int, *, summaries: bool, lane: str = "middle") -> dict:
    """A small Lolalytics-shaped page: rune stats, summary pages, spells, boots,
    the first two item slots and skills. A support's first slot is its quest item.
    """
    stats: dict[str, list] = {}
    for path in rune_data.RUNE_PATHS:
        for slot in path.slots:
            for rune_id in slot.rune_ids:
                if slot.key != "keystone":
                    stats[str(rune_id)] = [[1.0, 50.0, n // 100]] * 2
    for rune_id, pr in ((8139, 60.0), (8140, 70.0), (8106, 60.0), (8126, 20.0)):
        stats[str(rune_id)] = [[pr, 51.0, int(n * pr / 100)], [1.0, 50.0, n // 100]]
    for rune_id in (9105, 8017):
        stats[str(rune_id)] = [[1.0, 50.0, n // 100], [50.0, 51.0, n // 2]]
    stats["8112"] = [[70.0, 51.0, int(n * 0.7)], [0, 0, 0]]
    stats["8128"] = [[25.0, 52.0, n // 4], [0, 0, 0]]
    stats.update(
        {
            "5008": [[80.0, 51.0, int(n * 0.8)]],
            "5008f": [[90.0, 51.0, int(n * 0.9)]],
            "5001": [[60.0, 51.0, int(n * 0.6)]],
        }
    )
    raw: dict = {
        "header": {"n": n, "wr": 51.2},
        "runes": {"stats": stats},
        "spells": [
            ["4_14", 52.0, 60.0, n * 6 // 10],
            ["4_12", 50.0, 30.0, n * 3 // 10],
        ],
        "startSet": [
            ["1055_2003", 51.5, 70.0, n * 7 // 10],
            ["1054_2003", 50.5, 20.0, n * 2 // 10],
        ],
        "boots": [
            ["3020", 53.0, 60.0, n * 6 // 10, 14],
            ["3158", 51.0, 30.0, n * 3 // 10, 13],
        ],
        "item1": [
            ["3100", 54.0, 60.0, n * 6 // 10, 13],
            ["3152", 50.0, 40.0, n * 4 // 10, 12],
        ],
        "item2": [
            ["4645", 56.0, 20.0, n // 10, 22],
            ["3157", 52.0, 80.0, n * 4 // 10, 23],
        ],
        "skillOrder": [["QWE", 52.0, 90.0, n * 9 // 10], ["QEW", 50.0, 5.0, n // 20]],
        "skill6": [["121134", 52.0, 90.0, n * 9 // 10]],
    }
    if lane == "support":
        quest = [[QUEST_ITEM, 52.0, 60.0, n * 6 // 10], [3869, 50.0, 40.0, n * 4 // 10]]
        raw["supportItem"] = quest
        raw["item1"] = [[*row, 0] for row in quest]
    if summaries:
        raw["summary"] = {
            kind: {
                "runes": {
                    "n": n * share // 100,
                    "wr": wr,
                    "set": {"pri": list(pri), "sec": list(sec), "mod": list(mod)},
                }
            }
            for kind, (pri, sec, mod), share, wr in (
                ("pick", PICK_PAGE, 70, 51.0),
                ("win", WIN_PAGE, 25, 52.0),
            )
        }
    return raw


def synthetic_analysis(_catalog, _champion_id, lane, *_args, **_kwargs):
    report = CombinedReport(
        sections={
            "summoners": [
                entry(4, "summoners", "Flash + Ignite"),
                # Below the legacy pick floor: hidden from plan-unaware clients.
                entry(32, "summoners", "Flash + Ghost", overall_pr=0.004),
            ],
            "rune_page": [
                entry(1, "rune_page", rune_key("pick", PICK_PAGE)),
                entry(2, "rune_page", rune_key("win", WIN_PAGE)),
                entry(3, "rune_page", rune_key("optimal", PICK_PAGE)),
            ],
            "keystones": [
                entry(8112, "keystones", "Electrocute"),
                entry(8128, "keystones", "Dark Harvest"),
            ],
            "winning_items": [entry(3031, "winning_items", "Infinity Edge")],
        }
    )
    failures = [
        analyze.FailedFetch(
            "jungle", "Kha'Zix", ValueError("synthetic matchup unavailable")
        )
    ]
    overall_raw = raw_payload(200_000, summaries=True, lane=lane)
    # A player's item needs a row over all games, or with the keystone.
    overall_raw["item3"] = [["4645", 60.0, 100.0, 30_000, 26]]
    vs_raw = {
        "lane": raw_payload(20_000, summaries=False, lane=lane),
        "top": raw_payload(20_000, summaries=False, lane=lane),
    }
    return report, failures, overall_raw, vs_raw


def filter_page(*, lane, keystone=None, first_item=None, **_kwargs) -> dict:
    """Stands in for Lolalytics: the overall page of one keystone or first item.

    The later slots of a first-item page are chosen again by a build. In the
    third, 4645 wins most and is bought second already; 3089 is next, with fewer
    games than twelve other items. In the fourth, 3078 wins most and the game
    does not allow it beside 3100.
    """
    if keystone == 8112:
        raise ValueError("synthetic keystone page unavailable")
    n = 50_000 if keystone is not None else 30_000
    raw = raw_payload(n, summaries=False, lane=lane)
    raw["header"]["wr"] = 52.0
    for keystone_id in (8112, 8128):
        raw["runes"]["stats"][str(keystone_id)] = [[0, 0, 0]]
    raw["runes"]["stats"]["8128"] = [[100.0, 52.0, n]]
    if first_item is not None:
        raw["item1"] = [[str(first_item), 52.0, 100.0, n, 13]]
        raw["item2"] = [
            ["4645", 56.0, 20.0, 5_000, 22],
            ["3157", 52.0, 80.0, 20_000, 23],
        ]
        raw["item3"] = [
            ["4645", 65.0, 10.0, 6_000, 26],
            ["3089", 60.0, 4.0, 2_500, 27],
            *([str(7000 + i), 55.0, 7.0, 5_000, 26] for i in range(12)),
        ]
        raw["item4"] = [
            ["3078", 62.0, 40.0, 8_000, 31],
            ["3157", 57.0, 60.0, 12_000, 32],
        ]
    return raw


def synthetic_detail_pages(*args, **kwargs):
    """LoLMix's own fetch rounds and page checks, without the network."""
    return analyze.fetch_detail_pages(*args, fetch_fn=filter_page, **kwargs)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--schema-version", type=int, default=export.SCHEMA_VERSION)
    args = parser.parse_args()
    # A second instance tests the consumer's handling of a future API schema.
    export.SCHEMA_VERSION = args.schema_version
    httpd = server.create_server(
        "127.0.0.1",
        0,
        catalog=Catalog(),
        analyze_fn=synthetic_analysis,
        detail_pages_fn=synthetic_detail_pages,
    )
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    try:
        print(json.dumps({"host": "127.0.0.1", "port": httpd.server_port}), flush=True)
        # The owning Bun test closes this pipe to stop only its own server.
        sys.stdin.readline()
    finally:
        httpd.shutdown()
        httpd.server_close()
        thread.join(timeout=5)


if __name__ == "__main__":
    main()

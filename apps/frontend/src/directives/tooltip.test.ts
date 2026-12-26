/// <reference types="bun" />
import { afterEach, beforeAll, beforeEach, expect, test } from "bun:test";
import { importForBrowser } from "../testing/import-for-browser";
import type * as Fixture from "./tooltip.fixture";

let fixture: typeof Fixture;
let row: ReturnType<typeof Fixture.mountRow>;
beforeAll(async () => {
    fixture = await importForBrowser(`${import.meta.dir}/tooltip.fixture.ts`);
});
beforeEach(() => {
    row = fixture.mountRow();
});
afterEach(() => row.dispose());

const shown = () => Bun.sleep(5);

// The table row of a champion that is banned stays with "In Place" bans, but
// loses its standing. Content left over from an earlier hover then read a
// <Show> that was off, which threw in the middle of the update and left the
// line above the table as it was.
test("content of a tooltip that was left does not read a <Show> that turns off", async () => {
    row.enter();
    await shown();
    row.leave();

    expect(() => row.setStanding(undefined)).not.toThrow();
    expect(row.seen.line).toEqual([1, undefined]);

    // The row comes back and can be hovered again.
    row.setStanding(2);
    row.enter();
    await shown();
    expect(row.isTooltipVisible()).toBe(true);
    expect(row.seen.tooltip).toEqual([1, 2]);
});

test("the same goes for a pointer that only crossed the cell", () => {
    row.enter();
    row.leave();

    expect(() => row.setStanding(undefined)).not.toThrow();
    expect(row.seen.line).toEqual([1, undefined]);
});

test("a cell that goes away under the pointer takes its tooltip along", async () => {
    row.enter();
    await shown();
    expect(row.isTooltipVisible()).toBe(true);

    expect(() => row.setStanding(undefined)).not.toThrow();
    expect(row.isTooltipVisible()).toBe(false);
    expect(row.seen.line).toEqual([1, undefined]);
});

test("content follows the values while its tooltip is open, and not after", async () => {
    row.enter();
    await shown();
    row.setStanding(2);
    expect(row.seen.tooltip).toEqual([1, 2]);

    row.leave();
    row.setStanding(3);
    expect(row.seen.tooltip).toEqual([1, 2]);
});

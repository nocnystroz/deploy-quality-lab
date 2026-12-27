import { describe, expect, it } from "vitest";
import { isReviewDue, markRated, MIN_AGE_MS, recordUse, SNOOZE_MS, snooze, type ReviewState } from "./review-prompt";

const DAY = 24 * 60 * 60 * 1000;
const start = new Date(2026, 0, 1, 12).getTime();
const useOn = (...offsets: number[]) => offsets.reduce<ReviewState>((state, day) => recordUse(state, start + day * DAY), {});

describe("review prompt", () => {
  it("needs both 7 days since first use and 5 different days of use", () => {
    expect(isReviewDue({}, start)).toBe(false);
    expect(isReviewDue(useOn(0, 1, 2, 3, 4), start + 6 * DAY)).toBe(false);
    expect(isReviewDue(useOn(0, 1, 2, 3, 4), start + MIN_AGE_MS)).toBe(true);
    expect(isReviewDue(useOn(0, 1, 2, 3), start + 30 * DAY)).toBe(false);
  });
  it("counts a day once and keeps the first use", () => {
    const state = useOn(0, 0, 0, 1, 1);
    expect(state.days).toHaveLength(2);
    expect(state.firstUsedAt).toBe(start);
    expect(useOn(0, 1, 2, 3, 4, 5, 6).days).toHaveLength(5);
  });
  it("returns 30 days after closing and never after rating", () => {
    const due = useOn(0, 1, 2, 3, 4);
    const now = start + 10 * DAY;
    expect(isReviewDue(snooze(due, now), now + SNOOZE_MS - 1)).toBe(false);
    expect(isReviewDue(snooze(due, now), now + SNOOZE_MS)).toBe(true);
    expect(isReviewDue(markRated(due), now + 365 * DAY)).toBe(false);
  });
});

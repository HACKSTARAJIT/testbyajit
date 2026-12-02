import { describe, it, expect } from "vitest";
import { aggregateOccurrences, applyFilters, selectWeakest, tierForWrongCount, type RepeatedItem } from "@/lib/repeatedMistakes";

const item = (id: string, c: number | null, extra: Partial<RepeatedItem> = {}): RepeatedItem => ({
  question_id: id, question_text: id, subject_id: "math", chapter_id: "ch1", subject: "M", chapter: "C", test_name: "T",
  wrong_count: c, different_tests: 1, test_ids: ["t1"], first_wrong_at: "2026-11-01T00:00:00Z", last_wrong_at: "2026-11-20T00:00:00Z",
  mastered: false, practice_correct_count: 0, tier: c ? tierForWrongCount(c) : null, ...extra,
});
const base = { count: "all", subject: "all", chapter: "all", test: "all", sort: "highest" } as const;

describe("repeated mistakes", () => {
  it("classifies tiers", () => {
    expect([1, 2, 3, 4, 5, 6, 9].map(tierForWrongCount)).toEqual(["normal", "repeated", "repeated", "high", "high", "critical", "critical"]);
  });
  it("counts one occurrence per attempt and distinct tests", () => {
    const m = aggregateOccurrences([
      { question_id: "q", test_id: "a", attempt_id: "1", selected_option: "B", correct_option: "A", occurred_at: "2026-11-02" },
      { question_id: "q", test_id: "a", attempt_id: "2", selected_option: "C", correct_option: "A", occurred_at: "2026-11-01" },
      { question_id: "q", test_id: "b", attempt_id: "3", selected_option: "B", correct_option: "A", occurred_at: "2026-11-05" },
    ]).get("q")!;
    expect(m.count).toBe(3); expect(m.tests.size).toBe(2); expect(m.first).toBe("2026-11-01"); expect(m.last).toBe("2026-11-05");
  });
  it("critical filter shows only 6+", () => {
    const r = applyFilters([item("a", 6), item("b", 5), item("c", 8)], { ...base, count: "critical" });
    expect(r.map((x) => x.question_id)).toEqual(["c", "a"]);
  });
  it("subject + chapter + 4+ filters combine", () => {
    const r = applyFilters([item("a", 4), item("b", 4, { subject_id: "eng" }), item("c", 5, { chapter_id: "ch2" }), item("d", 2)],
      { ...base, count: "4plus", subject: "math", chapter: "ch1" });
    expect(r.map((x) => x.question_id)).toEqual(["a"]);
  });
  it("weakest practice orders critical, high, repeated and skips mastered/once", () => {
    const r = selectWeakest([item("r", 3), item("c", 7), item("h", 4), item("h5", 5), item("o", 1), item("m", 9, { mastered: true })], "all");
    expect(r.map((x) => x.question_id)).toEqual(["c", "h5", "h", "r"]);
  });
});

import { describe, expect, it } from "vitest";
import { formatQuestionTime, mergeQuestionTimings, QuestionTimingClock, readQuestionTimings, timingOverview } from "@/lib/questionTiming";

describe("active question timing", () => {
  it("accumulates 45 + 35 seconds across repeated visits using stable IDs", () => {
    let now = 0;
    const clock = new QuestionTimingClock({}, () => now);
    clock.activate("q26"); now = 45000; clock.activate("q27");
    now = 55000; clock.activate("q26"); now = 90000;
    expect(clock.checkpoint()).toEqual({ q26: { milliseconds: 80000, visits: 2 }, q27: { milliseconds: 10000, visits: 1 } });
    expect(formatQuestionTime(clock.milliseconds("q26"))).toBe("01:20");
  });
  it("excludes a 60-second pause and does not add a visit on resume", () => {
    let now = 0;
    const clock = new QuestionTimingClock({}, () => now);
    clock.activate("q1"); now = 30000; clock.stop(); now = 90000; clock.activate("q1"); now = 110000;
    expect(clock.checkpoint().q1).toEqual({ milliseconds: 50000, visits: 1 });
  });
  it("excludes 30 background seconds and includes the final active submission segment", () => {
    let now = 0;
    const clock = new QuestionTimingClock({}, () => now);
    clock.activate("q10"); now = 5000; clock.stop(); now = 35000; clock.activate("q10"); now = 42000; clock.stop();
    expect(clock.snapshot().q10.milliseconds).toBe(12000);
    now = 90000;
    expect(clock.snapshot().q10.milliseconds).toBe(12000);
  });
  it("does not reset or duplicate segments on answers, navigator, focus or periodic checkpoints", () => {
    let now = 0;
    const clock = new QuestionTimingClock({}, () => now);
    clock.activate("q1"); now = 5000; clock.checkpoint(); clock.activate("q1");
    now = 8000; clock.checkpoint(); clock.checkpoint(); now = 12000;
    expect(clock.checkpoint().q1).toEqual({ milliseconds: 12000, visits: 1 });
  });
  it("restores cumulative values without counting time away and isolates a fresh attempt", () => {
    let now = 100000;
    const saved = { q1: { milliseconds: 30000, visits: 2 } };
    const resumed = new QuestionTimingClock(saved, () => now);
    expect(resumed.milliseconds("q1")).toBe(30000);
    resumed.activate("q1"); now += 20000; resumed.stop();
    expect(resumed.snapshot().q1.milliseconds).toBe(50000);
    expect(saved.q1.milliseconds).toBe(30000);
    expect(new QuestionTimingClock().snapshot()).toEqual({});
  });
  it("loses no time and counts nothing twice during rapid consecutive navigation", () => {
    let now = 0;
    const clock = new QuestionTimingClock({}, () => now);
    for (let i = 0; i < 100; i++) { clock.activate(`q${i % 3}`); now += 10; clock.checkpoint(); }
    clock.stop();
    expect(Object.values(clock.snapshot()).reduce((sum, record) => sum + record.milliseconds, 0)).toBe(1000);
  });
  it("merges older cumulative checkpoints without reducing time or visits", () => {
    expect(mergeQuestionTimings({ q1: { milliseconds: 80000, visits: 2 } }, { q1: { milliseconds: 45000, visits: 1 } })).toEqual({ q1: { milliseconds: 80000, visits: 2 } });
  });
  it("excludes missing timing from averages but includes genuine recorded zero", () => {
    expect(timingOverview({ q1: { milliseconds: 10000, visits: 1 }, q2: { milliseconds: 0, visits: 1 } }, ["q1", "q2", "q3"]))
      .toEqual({ total: 10000, average: 5000, longest: 10000, shortest: 0, recorded: 2 });
    expect(timingOverview({}, ["q1"]).average).toBeNull();
    expect(readQuestionTimings({ q1: { milliseconds: -1, visits: 1 } })).toEqual({});
  });
  it("formats MM:SS below an hour and HH:MM:SS at an hour", () => {
    expect(formatQuestionTime(3599999)).toBe("59:59");
    expect(formatQuestionTime(3600000)).toBe("01:00:00");
  });
});
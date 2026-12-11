export type QuestionTiming = { milliseconds: number; visits: number };
export type QuestionTimings = Record<string, QuestionTiming>;

export function readQuestionTimings(value: unknown): QuestionTimings {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: QuestionTimings = {};
  for (const [id, record] of Object.entries(value)) {
    if (!record || typeof record !== "object") continue;
    const { milliseconds, visits } = record as Partial<QuestionTiming>;
    if (typeof milliseconds === "number" && Number.isFinite(milliseconds) && milliseconds >= 0 &&
        typeof visits === "number" && Number.isFinite(visits) && visits >= 0) {
      result[id] = { milliseconds, visits };
    }
  }
  return result;
}

export function mergeQuestionTimings(a: QuestionTimings, b: QuestionTimings): QuestionTimings {
  const merged = { ...a };
  for (const [id, record] of Object.entries(b)) {
    merged[id] = { milliseconds: Math.max(a[id]?.milliseconds ?? 0, record.milliseconds),
      visits: Math.max(a[id]?.visits ?? 0, record.visits) };
  }
  return merged;
}

export function formatQuestionTime(milliseconds: number) {
  const seconds = Math.floor(Math.max(0, milliseconds) / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const rest = String(seconds % 60).padStart(2, "0");
  return hours ? `${String(hours).padStart(2, "0")}:${minutes}:${rest}` : `${minutes}:${rest}`;
}

/** One monotonic segment at a time; checkpointing never creates another visit. */
export class QuestionTimingClock {
  private records: QuestionTimings;
  private active: { id: string; start: number } | null = null;
  private lastQuestion: string | null = null;
  private listeners = new Set<() => void>();
  constructor(initial: QuestionTimings = {}, private now = () => performance.now()) {
    this.records = readQuestionTimings(initial);
  }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  notify = () => { this.listeners.forEach((listener) => listener()); };
  restore(records: QuestionTimings) { this.records = mergeQuestionTimings(this.records, records); this.notify(); }
  activate(id: string) {
    if (this.active?.id === id) return;
    this.stop();
    const record = this.records[id] ?? { milliseconds: 0, visits: 0 };
    this.records[id] = { ...record, visits: record.visits + (this.lastQuestion !== id ? 1 : 0) };
    this.lastQuestion = id;
    this.active = { id, start: this.now() };
    this.notify();
  }
  stop() {
    this.checkpoint();
    this.active = null;
    this.notify();
  }
  checkpoint() {
    if (this.active) {
      const now = this.now();
      const record = this.records[this.active.id];
      this.records[this.active.id] = { ...record, milliseconds: record.milliseconds + Math.max(0, now - this.active.start) };
      this.active.start = now;
    }
    return this.snapshot();
  }
  snapshot(): QuestionTimings {
    return Object.fromEntries(Object.entries(this.records).map(([id, record]) => [id, { ...record }]));
  }
  milliseconds = (id: string) => (this.records[id]?.milliseconds ?? 0) +
    (this.active?.id === id ? Math.max(0, this.now() - this.active.start) : 0);
}

export function timingOverview(records: QuestionTimings, questionIds: string[]) {
  const values = questionIds.flatMap((id) => records[id] ? [records[id].milliseconds] : []);
  const total = values.reduce((sum, value) => sum + value, 0);
  return { total, average: values.length ? total / values.length : null,
    longest: values.length ? Math.max(...values) : null,
    shortest: values.length ? Math.min(...values) : null, recorded: values.length };
}
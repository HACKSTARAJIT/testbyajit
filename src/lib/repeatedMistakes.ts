import { hydrateQuestionMaterials } from './questionMaterials';
import { readQuestionContent, type QuestionContent, type SharedMaterial } from './questionContent';
import { supabase } from "@/integrations/supabase/client";
import type { PracticeQuestion } from "@/lib/revisionPractice";

/** Wrong Count = number of submitted App Test attempts in which the question was answered wrong. */
export type MistakeTier = "normal" | "repeated" | "high" | "critical";

export function tierForWrongCount(count: number): MistakeTier {
  if (count >= 6) return "critical";
  if (count >= 4) return "high";
  if (count >= 2) return "repeated";
  return "normal";
}

export const TIER_LABEL: Record<MistakeTier, string> = {
  normal: "Normal Mistake",
  repeated: "Repeated Mistake",
  high: "High Priority",
  critical: "Critical Mistake",
};

const TIER_RANK: Record<MistakeTier, number> = { critical: 3, high: 2, repeated: 1, normal: 0 };

export type Occurrence = {
  question_id: string;
  test_id: string;
  attempt_id: string;
  selected_option: string | null;
  correct_option: string | null;
  occurred_at: string;
};

export type RepeatedItem = {
  question_id: string;
  question_text: string | null;
  subject_id: string | null;
  chapter_id: string | null;
  subject: string;
  chapter: string;
  test_name: string;
  /** null ⇒ no verified history available for this mistake record. */
  wrong_count: number | null;
  different_tests: number;
  test_ids: string[];
  first_wrong_at: string | null;
  last_wrong_at: string | null;
  mastered: boolean;
  practice_correct_count: number;
  tier: MistakeTier | null;
};

/** Groups verified occurrences per question (one occurrence per attempt is enforced by the database). */
export function aggregateOccurrences(occ: Occurrence[]) {
  const map = new Map<string, { count: number; tests: Set<string>; first: string; last: string }>();
  for (const o of occ) {
    const cur = map.get(o.question_id);
    if (!cur) map.set(o.question_id, { count: 1, tests: new Set([o.test_id]), first: o.occurred_at, last: o.occurred_at });
    else {
      cur.count += 1;
      cur.tests.add(o.test_id);
      if (o.occurred_at < cur.first) cur.first = o.occurred_at;
      if (o.occurred_at > cur.last) cur.last = o.occurred_at;
    }
  }
  return map;
}

export type CountFilter = "all" | "once" | "2plus" | "4plus" | "critical" | "recent" | "mastered";
export type SortKey = "highest" | "lowest" | "recent" | "oldest" | "priority";
export type Filters = { count: CountFilter; subject: string; chapter: string; test: string; sort: SortKey };

export const RECENT_DAYS = 7;

export function applyFilters(items: RepeatedItem[], f: Filters, now = Date.now()): RepeatedItem[] {
  const out = items.filter((i) => {
    const c = i.wrong_count ?? 0;
    if (f.subject !== "all" && i.subject_id !== f.subject) return false;
    if (f.chapter !== "all" && i.chapter_id !== f.chapter) return false;
    if (f.test !== "all" && !i.test_ids.includes(f.test)) return false;
    switch (f.count) {
      case "once": return c === 1;
      case "2plus": return c >= 2;
      case "4plus": return c >= 4;
      case "critical": return c >= 6;
      case "recent": return !!i.last_wrong_at && now - new Date(i.last_wrong_at).getTime() <= RECENT_DAYS * 86400000;
      case "mastered": return i.mastered && c >= 2;
      default: return true;
    }
  });
  const t = (s: string | null) => (s ? new Date(s).getTime() : 0);
  const cmp: Record<SortKey, (a: RepeatedItem, b: RepeatedItem) => number> = {
    highest: (a, b) => (b.wrong_count ?? -1) - (a.wrong_count ?? -1) || t(b.last_wrong_at) - t(a.last_wrong_at),
    lowest: (a, b) => (a.wrong_count ?? Infinity) - (b.wrong_count ?? Infinity),
    recent: (a, b) => t(b.last_wrong_at) - t(a.last_wrong_at),
    oldest: (a, b) => (t(a.first_wrong_at) || Infinity) - (t(b.first_wrong_at) || Infinity),
    priority: (a, b) => priorityCompare(a, b),
  };
  return out.sort(cmp[f.sort]);
}

function priorityCompare(a: RepeatedItem, b: RepeatedItem) {
  const ra = a.tier ? TIER_RANK[a.tier] : -1;
  const rb = b.tier ? TIER_RANK[b.tier] : -1;
  return rb - ra || (b.wrong_count ?? 0) - (a.wrong_count ?? 0);
}

export type PracticeScope = "all" | "2plus" | "4plus" | "critical";

/** Weakest-first practice selection: Critical → High → Repeated, highest Wrong Count first. */
export function selectWeakest(items: RepeatedItem[], scope: PracticeScope): RepeatedItem[] {
  const min = scope === "critical" ? 6 : scope === "4plus" ? 4 : 2;
  return items
    .filter((i) => !i.mastered && (i.wrong_count ?? 0) >= min)
    .sort(priorityCompare);
}

export function summarize(items: RepeatedItem[]) {
  const c = (n: number) => items.filter((i) => (i.wrong_count ?? 0) >= n).length;
  return {
    repeated: c(2),
    high: items.filter((i) => i.tier === "high").length,
    critical: c(6),
    twoPlus: c(2),
    fourPlus: c(4),
  };
}

// ---------------- data loading (read-only) ----------------

async function fetchAll<T>(build: (from: number, to: number) => any): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build(from, from + 999);
    if (error) throw error;
    out.push(...((data as T[]) ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function loadRepeatedItems(userId: string): Promise<RepeatedItem[]> {
  const [occ, wq] = await Promise.all([
    fetchAll<Occurrence>((a, b) =>
      supabase.from("app_test_wrong_occurrences" as any)
        .select("question_id, test_id, attempt_id, selected_option, correct_option, occurred_at")
        .eq("user_id", userId).order("occurred_at").range(a, b)),
    fetchAll<any>((a, b) =>
      supabase.from("wrong_questions")
        .select("question_id, test_id, test_name, subject_id, chapter_id, question_text, mastery_status, practice_correct_count, created_at")
        .eq("user_id", userId).eq("source_type", "app_test").is("source_report_id", null)
        .not("question_id", "is", null).order("created_at").range(a, b)),
  ]);
  const agg = aggregateOccurrences(occ);
  const meta = new Map<string, any>();
  wq.forEach((r) => { if (!meta.has(r.question_id)) meta.set(r.question_id, r); });

  const qIds = [...new Set([...agg.keys(), ...meta.keys()])];
  const missingText = qIds.filter((id) => !meta.get(id)?.question_text);
  const testIds = new Set<string>();
  occ.forEach((o) => testIds.add(o.test_id));
  wq.forEach((r) => r.test_id && testIds.add(r.test_id));

  const [qRows, tRows, sRows, cRows] = await Promise.all([
    missingText.length ? chunked(missingText, (ids) => supabase.from("questions").select("id, question_text").in("id", ids)) : [],
    testIds.size ? chunked([...testIds], (ids) => supabase.from("tests").select("id, title, subject_id, chapter_id").in("id", ids)) : [],
    supabase.from("subjects").select("id, name").then((r) => r.data ?? []),
    supabase.from("chapters").select("id, name").then((r) => r.data ?? []),
  ]);
  const qText = new Map((qRows as any[]).map((q) => [q.id, q.question_text]));
  const tests = new Map((tRows as any[]).map((t) => [t.id, t]));
  const subjects = new Map((sRows as any[]).map((s) => [s.id, s.name]));
  const chapters = new Map((cRows as any[]).map((c) => [c.id, c.name]));
  const firstOccTest = new Map<string, string>();
  occ.forEach((o) => { if (!firstOccTest.has(o.question_id)) firstOccTest.set(o.question_id, o.test_id); });

  return qIds.map((id) => {
    const m = meta.get(id);
    const a = agg.get(id);
    const t = tests.get(m?.test_id ?? firstOccTest.get(id));
    const subject_id = m?.subject_id ?? t?.subject_id ?? null;
    const chapter_id = m?.chapter_id ?? t?.chapter_id ?? null;
    const count = a ? a.count : null;
    return {
      question_id: id,
      question_text: m?.question_text ?? qText.get(id) ?? null,
      subject_id, chapter_id,
      subject: subjects.get(subject_id) ?? "—",
      chapter: chapters.get(chapter_id) ?? "—",
      test_name: m?.test_name ?? t?.title ?? "App Test",
      wrong_count: count,
      different_tests: a ? a.tests.size : 0,
      test_ids: a ? [...a.tests] : m?.test_id ? [m.test_id] : [],
      first_wrong_at: a?.first ?? null,
      last_wrong_at: a?.last ?? null,
      mastered: m?.mastery_status === "mastered",
      practice_correct_count: m?.practice_correct_count ?? 0,
      tier: count ? tierForWrongCount(count) : null,
    } satisfies RepeatedItem;
  });
}

async function chunked(ids: string[], q: (ids: string[]) => any): Promise<any[]> {
  const out: any[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data } = await q(ids.slice(i, i + 200));
    out.push(...(data ?? []));
  }
  return out;
}

export type HistoryEntry = { attempt_id: string; test_id: string; at: string; result: "wrong" | "correct" | "skipped"; selected: string | null };

/** Full timeline of submitted attempts containing this question, from saved attempt answers. */
export async function loadQuestionHistory(userId: string, questionId: string) {
  const [{ data: q }, { data: attempts }, { data: occ }] = await Promise.all([
    supabase.from("questions").select("id, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, test_id").eq("id", questionId).maybeSingle(),
    supabase.from("test_attempts").select("id, test_id, answers, updated_at")
      .eq("user_id", userId).eq("status", "completed").not(`answers->>${questionId}`, "is", null).order("updated_at"),
    supabase.from("app_test_wrong_occurrences" as any).select("attempt_id, selected_option, occurred_at").eq("user_id", userId).eq("question_id", questionId),
  ]);
  const wrongAttempts = new Map(((occ as any[]) ?? []).map((o) => [o.attempt_id, o]));
  const timeline: HistoryEntry[] = ((attempts as any[]) ?? []).map((a) => {
    const sel = (a.answers as Record<string, string>)?.[questionId] ?? null;
    const result = wrongAttempts.has(a.id) ? "wrong" : !sel ? "skipped" : sel === q?.correct_option ? "correct" : "wrong";
    return { attempt_id: a.id, test_id: a.test_id, at: a.updated_at, result, selected: sel || null };
  });
  return { question: q as any, timeline };
}

export async function loadPracticeQuestions(ids: string[]): Promise<PracticeQuestion[]> {
  if (!ids.length) return [];
  const rows = await chunked(ids, (c) => supabase.from("questions")
    .select("id, question_text, option_a, option_b, option_c, option_d, correct_option, explanation, topic, content, group_id").in("id", c));
  const hydrated = await hydrateQuestionMaterials(rows);
  const byId = new Map(hydrated.map((q) => [q.id, q]));
  return ids.map((id) => byId.get(id)).filter(Boolean).map((q: any) => ({
    id: q.id, content: readQuestionContent(q.content), group_id: q.group_id, shared_material: q.shared_material, question_text: q.question_text, option_a: q.option_a, option_b: q.option_b,
    option_c: q.option_c, option_d: q.option_d, correct_answer: q.correct_option,
    explanation: q.explanation ?? null, chapter: null, topic: q.topic ?? null, previous_answer: null,
  }));
}

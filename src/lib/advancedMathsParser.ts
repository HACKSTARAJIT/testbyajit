import katex from 'katex';
import type { ParsedQuestion } from './mcqParser';

export type MathsQuestion = ParsedQuestion & {
  chapter: string; set: string; asked: string; exams: string; selected: boolean; sourceIssues: string[];
};
export const ADVANCED_MATHS_TEMPLATE = `1. [प्रश्न हिंदी में]

Asked: [Number] Times
Exams: [Exam Names]

A. [Option A]
B. [Option B]
C. [Option C]
D. [Option D]

Answer: [A/B/C/D]

Explanation: [Optional]`;
const letters = ['A', 'B', 'C', 'D'] as const;
const hindi = /[\u0900-\u097f]/;
export const emptyMathsQuestion = (): MathsQuestion => ({ question: '', option_a: '', option_b: '', option_c: '', option_d: '', correct_option: '', explanation: '', chapter: '', set: '', asked: '', exams: '', selected: true, sourceIssues: [] });
export function mathsIssues(q: MathsQuestion): string[] {
  const issues = [...q.sourceIssues];
  if (!q.question.trim()) issues.push('Missing question');
  if (!hindi.test(q.question)) issues.push('Missing Hindi question');
  for (const l of letters) if (!q[`option_${l.toLowerCase()}`].trim()) issues.push(`Missing option ${l}`);
  if (!letters.includes(q.correct_option as any)) issues.push('Missing or invalid answer');
  for (const text of [q.question, q.option_a, q.option_b, q.option_c, q.option_d]) {
    const prose = text.replace(/\\\((.*?)\\\)|\\\[(.*?)\\\]|\$\$.*?\$\$|\$[^$]+\$/gs, '');
    if ((prose.match(/[A-Za-z]{3,}/g) || []).some(word => !/^(?:sin|cos|tan|cot|sec|cosec|log|sqrt|frac|cm|mm|kg|km|ml|kms)$/i.test(word))) issues.push('Use Hindi-only question and options (maths symbols and units are allowed)');
  }
  for (const text of [q.question, q.option_a, q.option_b, q.option_c, q.option_d, q.explanation]) {
    const normalized = text.replace(/\\\(/g, '$').replace(/\\\)/g, '$').replace(/\\\[/g, '$$').replace(/\\\]/g, '$$');
    if ((normalized.match(/(?<!\\)\$/g) || []).length % 2) issues.push('Unbalanced mathematical delimiters');
    if ((text.match(/\\\(/g) || []).length !== (text.match(/\\\)/g) || []).length || (text.match(/\\\[/g) || []).length !== (text.match(/\\\]/g) || []).length) issues.push('Unbalanced mathematical delimiters');
    for (const m of text.matchAll(/\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|(?<!\\)\$([^$\n]+)\$/g)) {
      try { katex.renderToString(m[1] ?? m[2] ?? m[3] ?? m[4], { throwOnError: true, trust: false, strict: 'error' }); } catch { issues.push('Invalid mathematical notation'); }
    }
  }
  return [...new Set(issues)];
}
export const mathsKey = (q: MathsQuestion) => q.question.normalize('NFC').replace(/\s+/g, ' ').trim();
export function mathsStats(qs: MathsQuestion[]) {
  const counts = new Map<string, number>(); qs.forEach(q => counts.set(mathsKey(q), (counts.get(mathsKey(q)) || 0) + 1));
  const duplicates = qs.filter(q => mathsKey(q) && counts.get(mathsKey(q))! > 1);
  const ready = qs.filter(q => !mathsIssues(q).length && counts.get(mathsKey(q)) === 1);
  return { total: qs.length, parsed: ready.length, review: qs.length - ready.length, missingOptions: qs.filter(q => letters.some(l => !q[`option_${l.toLowerCase()}`].trim())).length, missingAnswers: qs.filter(q => !letters.includes(q.correct_option as any)).length, missingHindi: qs.filter(q => !hindi.test(q.question)).length, duplicates: duplicates.length, ready: ready.filter(q => q.selected).length };
}
export function parseAdvancedMaths(text: string): MathsQuestion[] {
  const result: MathsQuestion[] = []; let q: MathsQuestion | null = null;
  let target: keyof ParsedQuestion | null = null;
  const flush = () => { if (q) result.push(q); q = null; target = null; };
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const start = line.match(/^(?:Q(?:uestion)?\s*)?\d{1,5}[.)]\s*(.*)$/i);
    if (start) { flush(); q = { ...emptyMathsQuestion(), question: start[1] }; target = 'question'; continue; }
    if (!q) { q = { ...emptyMathsQuestion(), sourceIssues: ['Missing question number; verify this record manually'] }; target = 'question'; }
    const field = line.match(/^(Asked|Exams|Answer|Correct answer|Explanation|पूछा|परीक्षा|उत्तर|व्याख्या)\s*:\s*(.*)$/i);
    if (field) {
      const k = field[1].toLowerCase(), value = field[2]; target = null;
      if (/asked|पूछा/.test(k)) q.asked = value;
      else if (/exams|परीक्षा/.test(k)) q.exams = value;
      else if (/explanation|व्याख्या/.test(k)) { q.explanation = value; target = 'explanation'; }
      else { const answer = value.trim().toUpperCase(); q.correct_option = letters.includes(answer as any) ? answer as any : ''; }
      continue;
    }
    const opt = line.match(/^\(?([A-D])\)?[.):\-]\s*(.*)$/i);
    if (opt) { target = `option_${opt[1].toLowerCase()}` as keyof ParsedQuestion; if (q[target]) q.sourceIssues.push(`Repeated option ${opt[1].toUpperCase()}`); q[target] = opt[2] as never; continue; }
    if (target) q[target] = (q[target] ? q[target] + '\n' : '') + line as never;
    else q.sourceIssues.push(`Unmapped source line: ${line}`);
  }
  flush(); return result;
}

export function mathsImportQuestion(q: MathsQuestion): ParsedQuestion & { import_metadata: Record<string, string> } {
  if (mathsIssues(q).length) throw new Error('Fix the selected questions before importing');
  const { question, option_a, option_b, option_c, option_d, correct_option, explanation } = q;
  return { question, option_a, option_b, option_c, option_d, correct_option, explanation, import_metadata: { format: 'advanced_maths', chapter: q.chapter, set: q.set, asked_frequency: q.asked, exam_names: q.exams } };
}

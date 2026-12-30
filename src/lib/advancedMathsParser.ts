import katex from 'katex';
import type { ParsedQuestion } from './mcqParser';

export type MathsQuestion = ParsedQuestion & {
  chapter: string; set: string; asked: string; exams: string; selected: boolean; sourceIssues: string[];
};
const letters = ['A', 'B', 'C', 'D'] as const;
const hindi = /[\u0900-\u097f]/;
export const emptyMathsQuestion = (): MathsQuestion => ({ question: '', option_a: '', option_b: '', option_c: '', option_d: '', correct_option: '', explanation: '', chapter: '', set: '', asked: '', exams: '', selected: true, sourceIssues: [] });
export function mathsIssues(q: MathsQuestion): string[] {
  const issues = [...q.sourceIssues];
  if (!q.question.trim()) issues.push('Missing question');
  if (!hindi.test(q.question)) issues.push('Missing Hindi question');
  for (const l of letters) if (!q[`option_${l.toLowerCase()}`].trim()) issues.push(`Missing option ${l}`);
  if (!letters.includes(q.correct_option as any)) issues.push('Missing or invalid answer');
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
  const ready = qs.filter(q => !mathsIssues(q).length);
  return { total: qs.length, parsed: ready.length, review: qs.length - ready.length, missingAnswers: qs.filter(q => !letters.includes(q.correct_option as any)).length, missingHindi: qs.filter(q => !hindi.test(q.question)).length, duplicates: duplicates.length, ready: ready.filter(q => q.selected).length };
}
export function parseAdvancedMaths(text: string): MathsQuestion[] {
  const result: MathsQuestion[] = []; let chapter = '', set = '', q: MathsQuestion | null = null;
  let target: keyof ParsedQuestion | null = null;
  const flush = () => { if (q) result.push(q); q = null; target = null; };
  for (const raw of text.replace(/\r/g, '').split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const meta = line.match(/^(Chapter|अध्याय|Set|सेट)\s*:\s*(.*)$/i);
    if (meta) { flush(); if (/chapter|अध्याय/i.test(meta[1])) chapter = meta[2]; else set = meta[2]; continue; }
    const start = line.match(/^(?:Q(?:uestion)?\s*)?\d{1,5}[.)]\s*(.*)$/i);
    if (start) { flush(); q = { ...emptyMathsQuestion(), question: start[1], chapter, set }; target = 'question'; continue; }
    if (!q) { q = { ...emptyMathsQuestion(), chapter, set }; target = 'question'; }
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

// Parse inert HTML by semantic question containers; never execute scripts or flatten a website.
export function parseMathsHtml(html: string): MathsQuestion[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,nav,header,footer,.promotion,.advertisement,.timer,.question-palette,.controls,[lang="en"],.english,.en').forEach(e => e.remove());
  const text = (node: Element | null): string => {
    if (!node) return '';
    const copy = node.cloneNode(true) as Element;
    copy.querySelectorAll('.katex').forEach(el => { const tex = el.querySelector('annotation[encoding="application/x-tex"]'); if (tex) el.replaceWith(doc.createTextNode(`\\(${tex.textContent}\\)`)); });
    copy.querySelectorAll('sup').forEach(e => e.replaceWith(doc.createTextNode(`^{${e.textContent}}`)));
    copy.querySelectorAll('sub').forEach(e => e.replaceWith(doc.createTextNode(`_{${e.textContent}}`)));
    copy.querySelectorAll('br').forEach(e => e.replaceWith(doc.createTextNode('\n')));
    copy.querySelectorAll('tr').forEach(e => e.append(doc.createTextNode('\n')));
    copy.querySelectorAll('td,th').forEach(e => e.append(doc.createTextNode(' | ')));
    return copy.textContent?.trim() || '';
  };
  const containers = [...doc.querySelectorAll('[data-question],.question-card,.mcq,.question-item')].filter(e => !e.parentElement?.closest('[data-question],.question-card,.mcq,.question-item'));
  if (!containers.length) return [{ ...emptyMathsQuestion(), sourceIssues: ['Unrecognized HTML question structure. Use the documented template or manually transcribe; no website text was imported.'] }];
  return containers.map(el => {
    const pick = (selector: string) => text(el.querySelector(selector));
    const q = emptyMathsQuestion();
    q.question = pick('[data-field="question-hi"],.question-hi,.question-hindi,[lang="hi"].question-text,[data-field="question"],.question-text');
    q.chapter = el.getAttribute('data-chapter') || text(el.closest('[data-chapter]')?.querySelector('[data-field="chapter"]') || doc.querySelector('[data-field="chapter"],.chapter-name')) || el.closest('[data-chapter]')?.getAttribute('data-chapter') || '';
    q.set = el.getAttribute('data-set') || el.closest('[data-set]')?.getAttribute('data-set') || text(doc.querySelector('[data-field="set"],.set-name'));
    q.asked = pick('[data-field="asked"],.asked-frequency,.asked'); q.exams = pick('[data-field="exams"],.exam-names,.exams');
    for (const l of letters) {
      const option = el.querySelector(`[data-option="${l}"]`);
      q[`option_${l.toLowerCase()}`] = option ? text(option.querySelector('[lang="hi"],.hindi,.hi') || option) : pick(`.option-${l.toLowerCase()}`);
    }
    const answer = (el.getAttribute('data-answer') || pick('[data-field="answer"],.correct-answer,.answer')).replace(/^(?:Answer|उत्तर)\s*:\s*/i, '').trim().toUpperCase();
    q.correct_option = letters.includes(answer as any) ? answer as any : '';
    q.explanation = pick('[data-field="explanation-hi"],.explanation-hi,[data-field="explanation"],.explanation');
    if (el.querySelector('img,svg,canvas,math:not(:has(annotation))')) q.sourceIssues.push('Image, diagram or unsupported MathML requires manual transcription');
    if (el.querySelector('table')) q.sourceIssues.push('Table layout requires manual verification');
    return q;
  });
}
export function mathsImportQuestion(q: MathsQuestion): ParsedQuestion & { import_metadata: Record<string, string> } {
  if (mathsIssues(q).length) throw new Error('Fix the selected questions before importing');
  const { question, option_a, option_b, option_c, option_d, correct_option, explanation } = q;
  return { question, option_a, option_b, option_c, option_d, correct_option, explanation, import_metadata: { format: 'advanced_maths', chapter: q.chapter, set: q.set, asked_frequency: q.asked, exam_names: q.exams } };
}

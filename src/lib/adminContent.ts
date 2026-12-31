export const CONTENT_PAGE_SIZE = 30;
export type ContentQuestion = { id: string; question_text: string; option_a: string; option_b: string; option_c: string; option_d: string; correct_option: string; explanation: string | null; sort_order: number };
export function contentQuestionIssues(q: ContentQuestion) {
  const issues: string[] = [];
  if (!q.question_text.trim()) issues.push('Question text is required');
  for (const key of ['a', 'b', 'c', 'd'] as const) if (!q[`option_${key}`].trim()) issues.push(`Option ${key.toUpperCase()} is required`);
  if (!['A', 'B', 'C', 'D'].includes(q.correct_option.toUpperCase())) issues.push('Choose answer A, B, C or D');
  return issues;
}
export function moveContentQuestion(qs: ContentQuestion[], index: number, direction: -1 | 1) {
  const next = [...qs]; const target = index + direction;
  if (target < 0 || target >= qs.length) return next;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}
export function contentQuestionPayload(qs: ContentQuestion[]) {
  if (qs.some(q => contentQuestionIssues(q).length)) throw new Error('Complete every question before saving');
  if (new Set(qs.map(q => q.id)).size !== qs.length) throw new Error('Duplicate question IDs');
  return qs.map((q, position) => ({ id: q.id, question_text: q.question_text, option_a: q.option_a, option_b: q.option_b, option_c: q.option_c, option_d: q.option_d, correct_option: q.correct_option.toUpperCase(), explanation: q.explanation, position }));
}
export function contentRemoval(kind: 'tests' | 'pdfs') {
  return kind === 'tests' ? { is_published: false } : { archived_at: new Date().toISOString() };
}
export function contentFileName(path: string) { return path.split('/').pop() || path; }
export function contentSearch(value: string) { return value.replace(/[\\%_]/g, '\\$&'); }

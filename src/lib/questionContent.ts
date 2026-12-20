import { z } from 'zod';

export const OPTION_KEYS = ['A', 'B', 'C', 'D'] as const;
export const BLOCK_TYPES = ['text', 'math', 'table', 'image', 'graph'] as const;
const text = z.string().max(100000);
const tableSchema = z.object({
  type: z.literal('table'), headers: z.array(text).min(1).max(50),
  rows: z.array(z.array(text)).max(1000), caption: text.optional(),
  align: z.enum(['left', 'center', 'right']).optional(),
}).refine(t => t.rows.every(r => r.length === t.headers.length), 'Every table row must match the header column count');
const imageSchema = z.object({ type: z.literal('image'), src: text, alt: text.min(1), caption: text.optional() });
const graphSchema = z.object({ type: z.literal('graph'), kind: z.enum(['bar', 'line', 'pie']),
  title: text, labels: z.array(text).min(1).max(100),
  series: z.array(z.object({ name: text, values: z.array(z.number().finite()) })).min(1).max(8),
}).refine(g => g.series.every(s => s.values.length === g.labels.length) && (g.kind !== 'pie' || (g.series.length === 1 && g.series[0].values.every(v => v >= 0))), 'Graph series must match labels; pie charts need one non-negative series');
export type ContentBlock =
  | { type: "text"; text: string }
  | { type: "math"; latex: string }
  | { type: "table"; headers: string[]; rows: string[][]; caption?: string; align?: "left" | "center" | "right" }
  | { type: "image"; src: string; alt: string; caption?: string }
  | { type: "graph"; kind: "bar" | "line" | "pie"; title: string; labels: string[]; series: { name: string; values: number[] }[] };
export const blockSchema = z.union([
  z.object({ type: z.literal('text'), text }),
  z.object({ type: z.literal('math'), latex: text.min(1) }), tableSchema, imageSchema, graphSchema,
]) as unknown as z.ZodType<ContentBlock>;
export const blocksSchema = z.array(blockSchema).max(100);
export type QuestionContent = { v: 1; question: ContentBlock[]; options: Record<"A" | "B" | "C" | "D", ContentBlock[]>; explanation: ContentBlock[] };
export const questionContentSchema = z.object({
  v: z.literal(1), question: blocksSchema,
  options: z.object({ A: blocksSchema, B: blocksSchema, C: blocksSchema, D: blocksSchema }),
  explanation: blocksSchema,
}) as unknown as z.ZodType<QuestionContent>;
export type SharedMaterial = { id: string; title?: string | null; content: ContentBlock[] };
export function plainBlocks(value?: string | null): ContentBlock[] { return value ? [{ type: 'text', text: value }] : []; }
export function readQuestionContent(value: unknown): QuestionContent | null {
  const p = questionContentSchema.safeParse(value);
  return p.success ? p.data : null;
}
export function contentFromPlain(q: { question_text?: string; question?: string; option_a?: string | null; option_b?: string | null; option_c?: string | null; option_d?: string | null; explanation?: string | null }): QuestionContent {
  return { v: 1, question: plainBlocks(q.question_text ?? q.question), options: {
    A: plainBlocks(q.option_a), B: plainBlocks(q.option_b), C: plainBlocks(q.option_c), D: plainBlocks(q.option_d),
  }, explanation: plainBlocks(q.explanation) };
}
export function blocksText(blocks: ContentBlock[]): string {
  return blocks.map(b => b.type === 'text' ? b.text : b.type === 'math' ? `\\[${b.latex}\\]` : b.type === 'table' ? [b.headers.join(' | '), ...b.rows.map(r => r.join(' | '))].join('\n') : b.type === 'image' ? `[${b.alt}]` : `${b.title}\n${b.labels.join(', ')}`).join('\n\n');
}
export function validateContent(value: unknown): string[] {
  const p = questionContentSchema.safeParse(value);
  if (!p.success) return p.error.issues.map(i => `${i.path.join('.')}: ${i.message}`);
  const errors: string[] = [];
  if (!blocksText(p.data.question).trim()) errors.push('Question content is empty');
  OPTION_KEYS.forEach(k => { if (!blocksText(p.data.options[k]).trim()) errors.push(`Option ${k} is empty`); });
  [...p.data.question, ...OPTION_KEYS.flatMap(k => p.data.options[k]), ...p.data.explanation].forEach(b => {
    if (b.type === 'image' && !validMediaPath(b.src)) errors.push(`Upload or select the image for: ${b.alt}`);
  });
  return errors;
}
export function validMediaPath(path: string): boolean {
  return /^(draft|[0-9a-f-]{36})\/[A-Za-z0-9_./-]+\.(png|jpe?g|webp|gif|svg)$/i.test(path) && !path.includes('..');
}

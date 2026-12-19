import { BLOCK_TYPES, OPTION_KEYS, blockSchema, blocksSchema, blocksText, type ContentBlock, type QuestionContent } from './questionContent';
import type { ParsedQuestion } from './mcqParser';

// One contract owns parser labels AND generated copy instructions; do not duplicate in UI.
export const BULK_FORMAT = { version: 1, questionStart: 'QUESTION', questionEnd: 'END QUESTION', statement: 'QUESTION', type: 'TYPE', options: 'OPTIONS', answer: 'ANSWER', explanation: 'EXPLANATION', group: 'GROUP', sharedStart: 'SHARED MATERIAL', sharedEnd: 'END SHARED MATERIAL' } as const;
export type BulkGroup = { key: string; title: string; content: ContentBlock[] };
export type UniversalQuestion = ParsedQuestion & { content?: QuestionContent; group_key?: string };
export type BulkBatch = { questions: UniversalQuestion[]; groups: BulkGroup[]; universal: boolean };
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const marker = (s: string) => new RegExp(`^${escape(s)}\\s*:\\s*(.*)$`, 'i');

function cells(line: string): string[] { return line.trim().replace(/^\|/, '').replace(/\|$/, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|')); }
export function parseBlocks(raw: string): ContentBlock[] {
  const lines = raw.replace(/\r\n?/g, '\n').split('\n');
  const out: ContentBlock[] = [];
  let buffer: string[] = [];
  const flush = () => { const value = buffer.join('\n').trim(); if (value) out.push({ type: 'text', text: value }); buffer = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const math = line.match(/^MATH\s*:\s*(.*)$/i);
    const image = line.match(/^(?:IMAGE|DIAGRAM)\s*:\s*(.*)$/i);
    const table = line.match(/^TABLE(?:\s*\(IF ANY\))?\s*:\s*(.*)$/i);
    const graph = line.match(/^GRAPH\s*:\s*(.*)$/i);
    if (math) { flush(); out.push({ type: 'math', latex: math[1].trim() }); }
    else if (image) { flush(); const [src, alt, caption] = cells(image[1]); out.push({ type: 'image', src, alt: alt || 'Question illustration', ...(caption ? { caption } : {}) }); }
    else if (graph) {
      flush(); let value: unknown;
      try { value = JSON.parse(graph[1]); } catch { throw new Error('GRAPH must contain valid JSON on one line (kind, title, labels, series)'); }
      out.push(blockSchema.parse({ ...(value as object), type: 'graph' }));
    } else if (table) {
      flush(); const rows: string[][] = [];
      while (i + 1 < lines.length && /^\s*\|.*\|\s*$/.test(lines[i + 1])) rows.push(cells(lines[++i]));
      if (!rows.length) throw new Error('TABLE requires pipe rows: | Header | Header | followed by data rows');
      const headers = rows.shift()!;
      if (rows[0]?.every(c => /^:?-{3,}:?$/.test(c))) rows.shift();
      out.push(blockSchema.parse({ type: 'table', headers, rows, caption: table[1] || undefined }));
    } else buffer.push(line.replace(/^TEXT\s*:\s*/i, ''));
  }
  flush(); return blocksSchema.parse(out);
}

export function isUniversalFormat(text: string): boolean { return new RegExp(`^\\s*${BULK_FORMAT.questionStart}\\s+\\d+\\s*:\\s*$`, 'im').test(text); }
export function parseUniversalBatch(text: string): BulkBatch {
  const f = BULK_FORMAT;
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const questions: UniversalQuestion[] = []; const groups: BulkGroup[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) { i++; continue; }
    const shared = line.match(marker(f.sharedStart));
    if (shared) {
      if (!shared[1] || groups.some(g => g.key === shared[1])) throw new Error('Shared material needs a unique non-empty key');
      const content: string[] = []; i++;
      while (i < lines.length && lines[i].trim().toUpperCase() !== f.sharedEnd) content.push(lines[i++]);
      if (i === lines.length) throw new Error(`Missing ${f.sharedEnd}`);
      groups.push({ key: shared[1], title: shared[1], content: parseBlocks(content.join('\n')) }); i++; continue;
    }
    const start = line.match(new RegExp(`^${f.questionStart}\\s+(\\d+)\\s*:\\s*$`, 'i'));
    if (!start) throw new Error(`Unexpected line ${i + 1}: ${line}. Use QUESTION 1: and END QUESTION.`);
    const num = start[1]; i++;
    const fields: Record<string, string[]> = {}; let target = ''; let groupKey = ''; let ended = false;
    while (i < lines.length) {
      const raw = lines[i++]; const l = raw.trim();
      if (l.toUpperCase() === f.questionEnd) { ended = true; break; }
      if (new RegExp(`^${f.questionStart}\\s+\\d+\\s*:`, 'i').test(l)) throw new Error(`Question ${num}: missing ${f.questionEnd}`);
      if (marker(f.type).test(l) || marker(f.options).test(l)) continue;
      const gm = l.match(marker(f.group)); if (gm) { groupKey = gm[1]; continue; }
      const heading = [f.statement, f.answer, f.explanation].find(k => marker(k).test(l));
      const opt = l.match(/^([A-D])\.\s*(.*)$/);
      if (heading || opt) {
        target = heading ?? opt![1];
        if (target in fields) throw new Error(`Question ${num}: duplicate ${target}`);
        fields[target] = [heading ? l.match(marker(heading))![1] : opt![2]];
      } else if (target) fields[target].push(raw);
      else if (l) throw new Error(`Question ${num}: put content below QUESTION:`);
    }
    if (!ended) throw new Error(`Question ${num}: missing ${f.questionEnd}`);
    const answer = fields[f.answer]?.join('\n').trim().toUpperCase();
    if (!OPTION_KEYS.includes(answer as any)) throw new Error(`Question ${num}: ANSWER must be exactly A, B, C or D`);
    const content: QuestionContent = { v: 1, question: parseBlocks(fields[f.statement]?.join('\n') ?? ''), options: {
      A: parseBlocks(fields.A?.join('\n') ?? ''), B: parseBlocks(fields.B?.join('\n') ?? ''), C: parseBlocks(fields.C?.join('\n') ?? ''), D: parseBlocks(fields.D?.join('\n') ?? ''),
    }, explanation: parseBlocks(fields[f.explanation]?.join('\n') ?? '') };
    if (!content.question.length || OPTION_KEYS.some(k => !content.options[k].length)) throw new Error(`Question ${num}: statement and all four options are required`);
    questions.push({ question: blocksText(content.question), option_a: blocksText(content.options.A), option_b: blocksText(content.options.B), option_c: blocksText(content.options.C), option_d: blocksText(content.options.D), correct_option: answer as any, explanation: blocksText(content.explanation), content, ...(groupKey ? { group_key: groupKey } : {}) });
  }
  for (const q of questions) if (q.group_key && !groups.some(g => g.key === q.group_key)) throw new Error(`Unknown shared material: ${q.group_key}`);
  if (!questions.length) throw new Error('No universal questions found');
  return { questions, groups, universal: true };
}

export function getCopyTemplate(): string {
  const f = BULK_FORMAT;
  return `${f.sharedStart}: DI-1
Study the original data below.
TABLE: Original table title
| Year | Value |
| 2024 | 10 |
| 2025 | 20 |
${f.sharedEnd}

${f.questionStart} 1:
${f.type}: TEXT / TABLE / MATH / IMAGE
${f.group}: DI-1
${f.statement}:
Write the original question here.
MATH: \\frac{1}{2}+\\sqrt{9}
TABLE: Optional table (remove this block if not needed)
| Header 1 | Header 2 |
| Cell 1 | Cell 2 |
${f.options}:
${OPTION_KEYS.map(k => `${k}. Original option ${k}`).join('\n')}
${f.answer}: B
${f.explanation}:
Original explanation here.
${f.questionEnd}

${f.questionStart} 2:
${f.type}: TEXT
${f.statement}:
Write the next original question here.
${f.options}:
${OPTION_KEYS.map(k => `${k}. Original option ${k}`).join('\n')}
${f.answer}: A
${f.explanation}:
Original explanation here.
${f.questionEnd}`;
}
export function getAIPrompt(): string {
  const f = BULK_FORMAT;
  return `Format the source MCQs for PRACTICE WITH AJIT Universal Bulk Parser v${f.version}. Return ONLY the formatted batch. No code fences, commentary, HTML or new answers.
Preserve the original question wording, language, mathematical meaning, every option, option order and correct answer EXACTLY. Do not paraphrase, correct, invent, omit or translate them. If an answer or image is missing, ask me for it before outputting the batch; never guess.
Use the exact template below. Repeat ${f.questionStart} N: through ${f.questionEnd} for each question, with consecutive numbers. Required sections: ${f.statement}:, ${f.options}: with ${OPTION_KEYS.map(k => `${k}.`).join(', ')}, ${f.answer}: (one uppercase letter), ${f.explanation}: (may be empty). ${f.type}: is descriptive only. Do not add these reserved headings inside content. Preserve newlines.
Supported blocks: ${BLOCK_TYPES.join(', ')}. Put blocks in the original reading order below QUESTION, each option or EXPLANATION. Ordinary lines are text. Inline math uses $...$ or \\(...\\); standalone math uses MATH: followed by valid LaTeX on ONE line (fractions, roots, powers, equations, symbols). Never flatten formulas into approximate text.
TABLE: optional caption followed by pipe-delimited header and rows, each on its own line: | H1 | H2 |. All rows MUST have the same number of columns; keep every header, row, column, unit and value. Escape literal pipes as \\|. Optional Markdown separator row is accepted. For merged cells or complex source formatting use the original uploaded image instead of inventing table data.
IMAGE: question-media path | meaningful alt text | optional caption. DIAGRAM uses the same syntax. Only use actual image paths supplied by me (for example draft/abc.png); NEVER invent a URL, describe an unseen diagram as if verified, or embed HTML/SVG. If I have not supplied a path, ask for the image; it can be attached in the structured editor before saving.
GRAPH: {"kind":"bar","title":"Original title","labels":["2024","2025"],"series":[{"name":"Value","values":[10,20]}]}
GRAPH JSON must be one line. kind is bar, line or pie; every series matches labels, numbers are finite; pie has one non-negative series. Use supplied data only. For other graph types use the original image.
For a common passage/table/graph/image, declare ${f.sharedStart}: unique-key ONCE before the questions, put its blocks below, end with ${f.sharedEnd}. Related questions include ${f.group}: unique-key; unrelated questions omit GROUP. Never repeat or change shared source data. Remove example blocks and optional sections not present in the source.

EXACT BATCH TEMPLATE:
${getCopyTemplate()}`;
}

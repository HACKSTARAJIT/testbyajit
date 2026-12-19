import { useQuery } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, ResponsiveContainer, XAxis, YAxis, Tooltip } from 'recharts';
import { supabase } from '@/integrations/supabase/client';
import { blocksSchema, plainBlocks, validMediaPath, type ContentBlock } from '@/lib/questionContent';

function normalizeMath(text: string) { return text.replace(/\\\[([\s\S]*?)\\\]/g, (_, x) => `\n$$\n${x}\n$$\n`).replace(/\\\(([\s\S]*?)\\\)/g, (_, x) => `$${x}$`); }
function RichText({ text }: { text: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]} skipHtml components={{
    a: ({ children }) => <span>{children}</span>, img: ({ alt }) => <span>[Image: {alt || 'attach using the editor'}]</span>,
    table: ({ children }) => <div className="max-w-full overflow-x-auto" tabIndex={0} role="region" aria-label="Question table"><table className="w-full border-collapse text-left">{children}</table></div>,
    th: ({ children }) => <th className="border border-border bg-muted px-3 py-2">{children}</th>,
    td: ({ children }) => <td className="border border-border px-3 py-2">{children}</td>,
  }}>{normalizeMath(text)}</ReactMarkdown>;
}
function QuestionImage({ block }: { block: Extract<ContentBlock, { type: 'image' }> }) {
  const { data: url, isError } = useQuery({ queryKey: ['question-media-url', block.src], enabled: validMediaPath(block.src), staleTime: 240000,
    queryFn: async () => { const { data, error } = await supabase.storage.from('question-media').createSignedUrl(block.src, 300); if (error) throw error; return data.signedUrl; }, retry: false });
  return <figure className="min-w-0">{url ? <img src={url} alt={block.alt} className="max-h-[480px] max-w-full rounded-md object-contain" loading="lazy" /> : <p role="status" className="rounded border border-border p-3 text-sm text-muted-foreground">{!validMediaPath(block.src) ? 'Image needs attachment' : isError ? 'Image unavailable — check attachment access' : 'Loading image…'}: {block.alt}</p>}{block.caption && <figcaption className="mt-1 text-sm text-muted-foreground">{block.caption}</figcaption>}</figure>;
}
function Graph({ block }: { block: Extract<ContentBlock, { type: 'graph' }> }) {
  const colors = ['hsl(var(--primary))', 'hsl(var(--success))', 'hsl(var(--warning))', 'hsl(var(--destructive))'];
  const data = block.labels.map((name, i) => ({ name, ...Object.fromEntries(block.series.map((s, j) => [`s${j}`, s.values[i]])) }));
  const chart = block.kind === 'pie' ? <PieChart><Pie data={data} dataKey="s0" nameKey="name" outerRadius="75%">{data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}</Pie><Tooltip /></PieChart> : block.kind === 'line' ? <LineChart data={data}><XAxis dataKey="name" /><YAxis /><Tooltip />{block.series.map((s, j) => <Line key={j} name={s.name} dataKey={`s${j}`} stroke={colors[j % colors.length]} isAnimationActive={false} />)}</LineChart> : <BarChart data={data}><XAxis dataKey="name" /><YAxis /><Tooltip />{block.series.map((s, j) => <Bar key={j} name={s.name} dataKey={`s${j}`} fill={colors[j % colors.length]} isAnimationActive={false} />)}</BarChart>;
  return <figure className="w-full min-w-0"><figcaption className="mb-2 font-medium">{block.title}</figcaption><div className="h-60 w-full min-w-0" role="img" aria-label={block.title}><ResponsiveContainer width="100%" height="100%">{chart}</ResponsiveContainer></div><div className="max-w-full overflow-x-auto"><table className="w-full border-collapse text-sm"><caption className="sr-only">{block.title} — data</caption><thead><tr><th className="border p-2">Label</th>{block.series.map((s, i) => <th key={i} className="border p-2">{s.name}</th>)}</tr></thead><tbody>{block.labels.map((label, i) => <tr key={i}><td className="border p-2">{label}</td>{block.series.map((s, j) => <td key={j} className="border p-2">{s.values[i]}</td>)}</tr>)}</tbody></table></div></figure>;
}
export function QuestionContentRenderer({ blocks, fallback = '' }: { blocks?: unknown; fallback?: string | null }) {
  const parsed = blocksSchema.safeParse(blocks);
  const content = parsed.success && parsed.data.length ? parsed.data : plainBlocks(fallback);
  return <div className="question-rich-content min-w-0 max-w-full space-y-3 text-left">{blocks != null && !parsed.success && <p role="alert" className="text-sm text-destructive">This content needs review; showing saved text.</p>}{content.map((b, i) =>
    b.type === 'text' ? <RichText key={i} text={b.text} /> : b.type === 'math' ? <RichText key={i} text={`$$\n${b.latex}\n$$`} /> : b.type === 'image' ? <QuestionImage key={i} block={b} /> : b.type === 'graph' ? <Graph key={i} block={b} /> :
    <div key={i} className="max-w-full overflow-x-auto rounded border border-border" role="region" aria-label={b.caption || 'Question table'} tabIndex={0}><table className="w-full border-collapse" style={{ textAlign: b.align || 'left' }}>{b.caption && <caption className="p-2 text-sm font-medium">{b.caption}</caption>}<thead><tr>{b.headers.map((h, j) => <th key={j} scope="col" className="border border-border bg-muted px-3 py-2"><RichText text={h} /></th>)}</tr></thead><tbody>{b.rows.map((r, j) => <tr key={j}>{r.map((cell, k) => <td key={k} className="border border-border px-3 py-2"><RichText text={cell} /></td>)}</tr>)}</tbody></table></div>
  )}</div>;
}

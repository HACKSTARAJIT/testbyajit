import katex from 'katex';
import 'katex/dist/katex.min.css';

// Ordinary legacy text stays untouched. Only explicit TeX delimiters are rendered.
export function MathsText({ text }: { text: string }) {
  const pattern = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]|\$\$([\s\S]*?)\$\$|(?<!\\)\$([^$\n]+)\$/g;
  const parts = []; let end = 0;
  for (const m of text.matchAll(pattern)) {
    parts.push(text.slice(end, m.index));
    try { parts.push(<span key={m.index} className="inline-block max-w-full overflow-x-auto align-middle" dangerouslySetInnerHTML={{ __html: katex.renderToString(m[1] ?? m[2] ?? m[3] ?? m[4], { throwOnError: true, trust: false, strict: 'error', displayMode: Boolean(m[2] ?? m[3]) }) }} />); }
    catch { parts.push(m[0]); }
    end = m.index! + m[0].length;
  }
  parts.push(text.slice(end)); return <>{parts}</>;
}

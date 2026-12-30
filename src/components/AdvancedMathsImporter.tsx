import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { extractTextFromFile } from '@/lib/extractText';
import { emptyMathsQuestion, mathsIssues, mathsKey, mathsStats, mathsImportQuestion, parseAdvancedMaths, parseMathsHtml, type MathsQuestion } from '@/lib/advancedMathsParser';
import type { ParsedQuestion } from '@/lib/mcqParser';
import { MathsText } from './MathsText';
import { toast } from 'sonner';

export function AdvancedMathsImporter({ onConfirm }: { onConfirm: (questions: ParsedQuestion[], chapter: string, set: string) => void }) {
  const [raw, setRaw] = useState(''); const [html, setHtml] = useState(false); const [busy, setBusy] = useState(false);
  const [questions, setQuestions] = useState<MathsQuestion[] | null>(null);
  const update = (i: number, field: keyof MathsQuestion, value: string | boolean) => setQuestions(prev => prev!.map((q, n) => n === i ? { ...q, [field]: value } : q));
  const stats = mathsStats(questions || []);
  const selected = questions?.filter(q => q.selected) || [];
  const ready = selected.length > 0 && selected.every(q => mathsIssues(q).length === 0);
  const duplicateSelection = new Set(selected.map(mathsKey)).size !== selected.length;
  const importSelected = () => {
    if (!ready || duplicateSelection) return;
    const groups = new Set(selected.map(q => JSON.stringify([q.chapter, q.set])));
    if (groups.size !== 1) return toast.error('Select one chapter and set per test. Other records remain in this preview.');
    onConfirm(selected.map(mathsImportQuestion), selected[0].chapter, selected[0].set);
  };
  const file = async (f?: File) => {
    if (!f) return; setBusy(true);
    try {
      const isHtml = /\.html?$/i.test(f.name);
      setRaw(isHtml ? await f.text() : await extractTextFromFile(f)); setHtml(isHtml); setQuestions(null);
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not read file'); }
    finally { setBusy(false); }
  };
  return <Card><CardContent className="space-y-4 p-4 sm:p-6">
    <h2 className="text-lg font-semibold">Advanced Maths Format</h2>
    <p className="text-sm text-muted-foreground">Hindi-only imports. Original answers and mathematical expressions are never guessed. Select one chapter/set per test; optional metadata is retained on every question.</p>
    <Label htmlFor="maths-file">Upload TXT / DOCX / PDF / HTML</Label>
    <Input id="maths-file" type="file" accept=".txt,.docx,.pdf,.html,.htm" disabled={busy} onChange={e => file(e.target.files?.[0])} />
    <Label htmlFor="maths-source">Paste Advanced Maths text</Label>
    <Textarea id="maths-source" className="min-h-[240px]" value={raw} onChange={e => { setRaw(e.target.value); setHtml(false); }} placeholder={'Chapter: अध्याय का नाम\nSet: 1\n\n1. हिन्दी प्रश्न\nAsked: (optional)\nExams: (optional)\nA. विकल्प\nB. विकल्प\nC. विकल्प\nD. विकल्प\nAnswer: A\nExplanation: (optional)'} />
    <details className="rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-medium">HTML structure and maths notation</summary><p className="my-2">Use explicit Hindi fields. Unrecognized layouts stay in review, not imported as website text. Numeric and symbolic options are supported. TeX uses \(…\), \[…\], $…$ or $$…$$.</p><pre className="overflow-auto whitespace-pre-wrap text-xs">{'<section data-question data-chapter="अध्याय" data-set="1" data-answer="A">\n  <div data-field="question-hi">हिन्दी प्रश्न</div>\n  <span data-field="asked">5 Times</span>\n  <span data-field="exams">RRB NTPC</span>\n  <div data-option="A">…</div>\n  <div data-option="B">…</div>\n  <div data-option="C">…</div>\n  <div data-option="D">…</div>\n  <div data-field="explanation-hi">…</div>\n</section>'}</pre></details>
    <Button disabled={busy || !raw.trim()} onClick={() => { const qs = html ? parseMathsHtml(raw) : parseAdvancedMaths(raw); setQuestions(qs); if (!qs.length) toast.error('No records detected. Check the documented structure.'); }}>Detect Maths Questions & Preview</Button>
    {questions && <>
      <div className="flex flex-wrap gap-2" aria-label="Import statistics">{Object.entries({ 'Total detected': stats.total, 'Successfully parsed': stats.parsed, 'Requiring review': stats.review, 'Missing answers': stats.missingAnswers, 'Missing Hindi': stats.missingHindi, 'Duplicate questions': stats.duplicates, 'Import-ready selected': stats.ready }).map(([label, value]) => <Badge key={label} variant="outline">{label}: {value}</Badge>)}</div>
      {questions.map((q, i) => <section key={i} aria-label={`Maths question ${i + 1}`} className="space-y-3 rounded-xl border p-3">
        <div className="flex items-center justify-between gap-2"><Label className="flex items-center gap-2"><Checkbox checked={q.selected} onCheckedChange={v => update(i, 'selected', v === true)} />Select question {i + 1}</Label><Button variant="ghost" onClick={() => setQuestions(prev => prev!.filter((_, n) => n !== i))}>Delete question {i + 1}</Button></div>
        <div className="grid gap-3 sm:grid-cols-2">{(['chapter', 'set', 'asked', 'exams'] as const).map(field => <div key={field}><Label htmlFor={`maths-${i}-${field}`}>{({ chapter: 'Chapter', set: 'Set', asked: 'Asked frequency', exams: 'Exam names' })[field]}</Label><Input id={`maths-${i}-${field}`} value={q[field]} onChange={e => update(i, field, e.target.value)} /></div>)}</div>
        <Label htmlFor={`maths-${i}-question`}>Hindi question</Label><Textarea id={`maths-${i}-question`} value={q.question} onChange={e => update(i, 'question', e.target.value)} />
        <div className="whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3"><MathsText text={q.question} /></div>
        {(['A','B','C','D'] as const).map(l => { const field = `option_${l.toLowerCase()}` as keyof ParsedQuestion; return <div key={l}><Label htmlFor={`maths-${i}-${l}`}>Option {l}</Label><Textarea id={`maths-${i}-${l}`} value={q[field]} onChange={e => update(i, field, e.target.value)} /><div className="break-words"><MathsText text={q[field]} /></div></div>; })}
        <fieldset><legend className="text-sm font-medium">Correct answer: {q.correct_option || 'Missing'}</legend><div className="flex gap-2">{['A','B','C','D'].map(l => <Button key={l} variant={q.correct_option === l ? 'default' : 'outline'} aria-pressed={q.correct_option === l} aria-label={`Correct answer ${l}`} onClick={() => update(i, 'correct_option', l)}>{l}</Button>)}</div></fieldset>
        <Label htmlFor={`maths-${i}-explanation`}>Explanation</Label><Textarea id={`maths-${i}-explanation`} value={q.explanation} onChange={e => update(i, 'explanation', e.target.value)} /><div className="whitespace-pre-wrap break-words"><MathsText text={q.explanation} /></div>
        {mathsIssues(q).map(issue => <p key={issue} className="text-sm text-destructive">{issue}</p>)}
        {q.sourceIssues.length > 0 && <Label className="flex items-center gap-2"><Checkbox onCheckedChange={v => { if (v) setQuestions(prev => prev!.map((old,n) => n === i ? { ...old, sourceIssues: [] } : old)); }} />I manually verified and corrected all source warnings</Label>}
      </section>)}
      <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => setQuestions(prev => [...prev!, emptyMathsQuestion()])}>Add question for manual review</Button><Button variant="outline" onClick={() => setQuestions(prev => prev!.map(q => ({ ...q, selected: false })))}>Deselect all</Button><Button variant="outline" onClick={() => setQuestions(prev => prev!.map(q => ({ ...q, selected: !mathsIssues(q).length })))}>Select complete questions</Button></div>
      {duplicateSelection && <p className="text-sm text-destructive">Duplicate selected questions: deselect or delete duplicate records before confirmation.</p>}
      <Button disabled={!ready || duplicateSelection} onClick={importSelected}>Confirm selected questions & Continue to test setup</Button>
    </>}
  </CardContent></Card>;
}

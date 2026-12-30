import { useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { emptyMathsQuestion, mathsIssues, mathsKey, mathsStats, mathsImportQuestion, parseAdvancedMaths, ADVANCED_MATHS_TEMPLATE, type MathsQuestion } from '@/lib/advancedMathsParser';
import type { ParsedQuestion } from '@/lib/mcqParser';
import { MathsText } from './MathsText';
import { toast } from 'sonner';

export function AdvancedMathsImporter({ onConfirm, selectors, batchReady = true }: { onConfirm: (questions: ParsedQuestion[]) => void; selectors?: ReactNode; batchReady?: boolean }) {
  const [raw, setRaw] = useState('');
  const [questions, setQuestions] = useState<MathsQuestion[] | null>(null);
  const update = (i: number, field: keyof MathsQuestion, value: string | boolean) => setQuestions(prev => prev!.map((q, n) => n === i ? { ...q, [field]: value } : q));
  const stats = mathsStats(questions || []);
  const selected = questions?.filter(q => q.selected) || [];
  const ready = selected.length > 0 && selected.every(q => mathsIssues(q).length === 0);
  const duplicateSelection = new Set(selected.map(mathsKey)).size !== selected.length;
  const importSelected = () => {
    if (!ready || duplicateSelection) return;
    if (!batchReady) return toast.error('Select a subject and chapter first');
    onConfirm(selected.map(mathsImportQuestion));
  };
  const validate = () => {
    const qs = parseAdvancedMaths(raw); setQuestions(qs);
    if (!qs.length) toast.error('No records detected. Start each question with its number.');
    else if (mathsStats(qs).review || mathsStats(qs).duplicates) toast.error('Some questions need manual review. See the preview below.');
    else toast.success(`${qs.length} questions validated. Review before confirming import.`);
  };
  return <Card><CardContent className="space-y-4 p-4 sm:p-6">
    <h2 className="text-lg font-semibold">Advanced Maths Format</h2>
    <p className="text-sm text-muted-foreground">Select the subject, chapter and optional set for the whole batch. Paste numbered Hindi questions; numeric options and maths symbols are allowed. Asked frequency and exam names are optional and saved separately. Answers are never guessed.</p>
    {selectors}
    <Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(ADVANCED_MATHS_TEMPLATE); toast.success('Format copied successfully'); } catch { toast.error('Clipboard unavailable. Select and copy the template below.'); } }}>Copy Format</Button>
    <details className="rounded-lg border p-3 text-sm"><summary className="cursor-pointer font-medium">Format guide</summary><p className="my-2">Order: numbered Hindi question, Asked, Exams, options A–D, Answer, optional Explanation. Leave unavailable metadata empty. Do not include Chapter or Set in the text. Use \(…\), \[...\], $…$ or $$…$$ for TeX maths.</p><pre className="whitespace-pre-wrap break-words text-xs">{ADVANCED_MATHS_TEMPLATE}</pre></details>
    <Label htmlFor="maths-source">Paste Advanced Maths text</Label>
    <Textarea id="maths-source" className="min-h-[280px]" value={raw} onChange={e => { setRaw(e.target.value); setQuestions(null); }} placeholder={ADVANCED_MATHS_TEMPLATE} />
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => { setRaw(''); setQuestions(null); }}>Clear Text</Button>
      <Button variant="outline" disabled={!raw.trim()} onClick={validate}>Validate Format</Button>
      <Button disabled={!raw.trim()} onClick={() => { setQuestions(parseAdvancedMaths(raw)); }}>Preview Questions</Button>
    </div>
    {questions && <>
      <div className="flex flex-wrap gap-2" aria-label="Import statistics">{Object.entries({ 'Total detected': stats.total, 'Successfully parsed': stats.parsed, 'Requiring review': stats.review, 'Missing options': stats.missingOptions, 'Missing answers': stats.missingAnswers, 'Missing Hindi': stats.missingHindi, 'Duplicate questions': stats.duplicates, 'Import-ready selected': stats.ready }).map(([label, value]) => <Badge key={label} variant="outline">{label}: {value}</Badge>)}</div>
      {questions.map((q, i) => <section key={i} aria-label={`Maths question ${i + 1}`} className="space-y-3 rounded-xl border p-3">
        <div className="flex items-center justify-between gap-2"><Label className="flex items-center gap-2"><Checkbox checked={q.selected} onCheckedChange={v => update(i, 'selected', v === true)} />Select question {i + 1}</Label><Button variant="ghost" onClick={() => setQuestions(prev => prev!.filter((_, n) => n !== i))}>Delete question {i + 1}</Button></div>
        <div className="grid gap-3 sm:grid-cols-2">{(['asked', 'exams'] as const).map(field => <div key={field}><Label htmlFor={`maths-${i}-${field}`}>{({ chapter: 'Chapter', set: 'Set', asked: 'Asked frequency', exams: 'Exam names' })[field]}</Label><Input id={`maths-${i}-${field}`} value={q[field]} onChange={e => update(i, field, e.target.value)} /></div>)}</div>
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
      <Button disabled={!ready || duplicateSelection || !batchReady} onClick={importSelected}>Confirm Import</Button>
    </>}
  </CardContent></Card>;
}

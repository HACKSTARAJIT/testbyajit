import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { parseAdvancedMaths, parseMathsHtml, mathsIssues, mathsStats, mathsImportQuestion } from '@/lib/advancedMathsParser';
import { parseMCQs } from '@/lib/mcqParser';
import { MathsText } from '@/components/MathsText';
import { AdvancedMathsImporter } from '@/components/AdvancedMathsImporter';
import { vi } from 'vitest';
vi.mock('@/lib/extractText', () => ({ extractTextFromFile: vi.fn() }));
const source = String.raw`Chapter: बीजगणित
Set: 2
1. समीकरण \(x^2+5x+6=0\) का मूल क्या है?
Asked: 5 Times
Exams: RRB NTPC, RRB JE
A. -2
B. 2
C. 3
D. 4
Answer: A
Explanation: मूल \(-2\) है।`;
describe('Advanced Maths import rules', () => {
 it('preserves original Hindi, symbols, metadata, answers and explanation', () => {
  const q = parseAdvancedMaths(source)[0]; expect(mathsIssues(q)).toEqual([]); expect(q.correct_option).toBe('A'); expect(q.option_a).toBe('-2'); expect(q.chapter).toBe('बीजगणित'); expect(q.set).toBe('2'); expect(q.asked).toBe('5 Times'); expect(q.exams).toBe('RRB NTPC, RRB JE'); expect(q.question).toContain(String.raw`\(x^2+5x+6=0\)`);
  expect(mathsImportQuestion(q).import_metadata).toEqual({format:'advanced_maths',chapter:'बीजगणित',set:'2',asked_frequency:'5 Times',exam_names:'RRB NTPC, RRB JE'});
 });
 it('retains incomplete questions instead of discarding them; never guesses answers', () => {
  const qs = parseAdvancedMaths('1. अधूरा प्रश्न\nA. 1\n2. हिन्दी प्रश्न\nA. 1\nB. 2\nC. 3\nD. 4\nAnswer: 2'); expect(qs).toHaveLength(2); expect(qs[1].correct_option).toBe(''); expect(mathsStats(qs).missingAnswers).toBe(2); expect(() => mathsImportQuestion(qs[0])).toThrow();
 });
 it('does not invent optional metadata and flags missing Hindi', () => {
  const q = parseAdvancedMaths('1. What is 2+2?\nA. 4\nB. 5\nC. 6\nD. 7\nAnswer: A')[0]; expect(q.asked).toBe(''); expect(q.exams).toBe(''); expect(mathsIssues(q)).toContain('Missing Hindi question');
 });
 it('detects duplicates, invalid notation and missing fourth option', () => {
  const q = parseAdvancedMaths(source)[0]; expect(mathsStats([q,q]).duplicates).toBe(2); expect(mathsIssues({...q,option_d:''})).toContain('Missing option D'); expect(mathsIssues({...q,question:String.raw`हिन्दी \(\frac{2}\)`})).toContain('Invalid mathematical notation');
 });
 it('extracts structural HTML without English, navigation, timers or scripts', () => {
  const html = `<nav>BUY NOW</nav><script>alert(1)</script><div class="timer">99</div><section data-question data-chapter="बीजगणित" data-set="2" data-answer="C"><div data-field="question-hi">हिन्दी 2<sup>3</sup> कितना है?</div><div lang="en">English question</div><div data-field="asked">7 Times</div><div data-field="exams">SSC</div>${['A','B','C','D'].map((l,i) => `<div data-option="${l}"><span lang="hi">${i+6}</span><span lang="en">English option</span></div>`).join('')}<div data-field="explanation-hi">उत्तर 8</div></section>`;
  const q = parseMathsHtml(html)[0]; expect(q.question).toBe('हिन्दी 2^{3} कितना है?'); expect(q.option_c).toBe('8'); expect(q.correct_option).toBe('C'); expect(q.asked).toBe('7 Times'); expect(JSON.stringify(q)).not.toMatch(/BUY NOW|English|alert|99/);
 });
 it('flags unknown HTML and retains English-only records for review', () => {
  expect(parseMathsHtml('<nav>Site</nav><main>Unknown</main>')[0].sourceIssues[0]).toMatch(/Unrecognized/); expect(mathsIssues(parseMathsHtml('<div data-question><p class="question-text" lang="en">English only</p></div>')[0])).toContain('Missing Hindi question');
 });
 it('preserves TeX annotations rather than duplicated rendered glyphs', () => {
  const q = parseMathsHtml(String.raw`<div data-question><div data-field="question-hi">हिन्दी <span class="katex"><span>garbled</span><annotation encoding="application/x-tex">\frac{3}{5}</annotation></span></div></div>`)[0]; expect(q.question).toBe(String.raw`हिन्दी \(\frac{3}{5}\)`);
 });
 it('standard parser remains independently compatible', () => {
  const q = parseMCQs('1. Capital of India?\nA. Mumbai\nB. Delhi\nC. Chennai\nD. Kolkata\nAnswer: B')[0]; expect(q.correct_option).toBe('B'); expect(q.question).toBe('Capital of India?'); expect(q).not.toHaveProperty('asked');
 });
 it('renders valid maths and preserves plain legacy text', () => {
  const {container} = render(<MathsText text={String.raw`हिन्दी \(\sqrt{144}=12\)`}/>); expect(container.querySelector('.katex')).not.toBeNull(); expect(container.textContent).toContain('हिन्दी');
 });
 it('supports manual correction, selection and explicit confirmation', () => {
  const confirm = vi.fn(); render(<AdvancedMathsImporter onConfirm={confirm}/>);
  fireEvent.change(screen.getByLabelText('Paste Advanced Maths text'),{target:{value:source.replace('Answer: A','Answer: ?')}}); fireEvent.click(screen.getByRole('button',{name:'Detect Maths Questions & Preview'}));
  const next = screen.getByRole('button',{name:'Confirm selected questions & Continue to test setup'}); expect(next).toBeDisabled(); fireEvent.click(screen.getByRole('button',{name:'Correct answer C'})); expect(next).toBeEnabled(); fireEvent.click(next); expect(confirm.mock.calls[0][0][0].correct_option).toBe('C');
 });
});

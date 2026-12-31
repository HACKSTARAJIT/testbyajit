import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { parseAdvancedMaths, ADVANCED_MATHS_TEMPLATE, mathsIssues, mathsStats, mathsImportQuestion } from '@/lib/advancedMathsParser';
import { parseMCQs } from '@/lib/mcqParser';
import { MathsText } from '@/components/MathsText';
import { AdvancedMathsImporter } from '@/components/AdvancedMathsImporter';
import { vi } from 'vitest';
vi.mock('@/lib/extractText', () => ({ extractTextFromFile: vi.fn() }));
const source = String.raw`1. समीकरण \(x^2+5x+6=0\) का मूल क्या है?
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
  const q = parseAdvancedMaths(source)[0]; expect(mathsIssues(q)).toEqual([]); expect(q.correct_option).toBe('A'); expect(q.option_a).toBe('-2'); expect(q.chapter).toBe(''); expect(q.set).toBe(''); expect(q.asked).toBe('5 Times'); expect(q.exams).toBe('RRB NTPC, RRB JE'); expect(q.question).toContain(String.raw`\(x^2+5x+6=0\)`);
  expect(mathsImportQuestion(q).import_metadata).toEqual({format:'advanced_maths',chapter:'',set:'',asked_frequency:'5 Times',exam_names:'RRB NTPC, RRB JE'});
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
 it('keeps consecutive numbered questions separate with optional fields absent', () => {
  const qs = parseAdvancedMaths(source + '\n\n2. हिन्दी प्रश्न\nA. ₹1\nB. ₹2\nC. ₹3\nD. ₹4\nAnswer: D');
  expect(qs).toHaveLength(2); expect(qs[1].asked).toBe(''); expect(qs[1].exams).toBe(''); expect(qs[1].explanation).toBe(''); expect(qs[1].correct_option).toBe('D'); expect(qs[0].explanation).not.toContain('हिन्दी प्रश्न');
 });
 it('copies the exact blank template without chapter or set', async () => {
  const writeText = vi.fn().mockResolvedValue(undefined); Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  render(<AdvancedMathsImporter onConfirm={vi.fn()}/>); fireEvent.click(screen.getByRole('button', {name:'Copy Format'}));
  expect(writeText).toHaveBeenCalledWith('1. [प्रश्न हिंदी में]\n\nAsked: [Number] Times\nExams: [Exam Names]\n\nA. [Option A]\nB. [Option B]\nC. [Option C]\nD. [Option D]\n\nAnswer: [A/B/C/D]\n\nExplanation: [Optional]'); expect(ADVANCED_MATHS_TEMPLATE).not.toMatch(/Chapter|Set/);
 });
 it('flags English prose in options while retaining numeric and algebraic values', () => {
  const q = parseAdvancedMaths(source)[0]; expect(mathsIssues({...q, option_a:'None of these'})).toContain('Use Hindi-only question and options (maths symbols and units are allowed)'); expect(mathsIssues({...q, option_a:'x² + 3 cm'})).toEqual([]);
 });
 it('standard parser remains independently compatible', () => {
  const q = parseMCQs('1. Capital of India?\nA. Mumbai\nB. Delhi\nC. Chennai\nD. Kolkata\nAnswer: B')[0]; expect(q.correct_option).toBe('B'); expect(q.question).toBe('Capital of India?'); expect(q).not.toHaveProperty('asked');
 });
 it('renders valid maths and preserves plain legacy text', () => {
  const {container} = render(<MathsText text={String.raw`हिन्दी \(\sqrt{144}=12\)`}/>); expect(container.querySelector('.katex')).not.toBeNull(); expect(container.textContent).toContain('हिन्दी');
 });
 it('supports manual correction, selection and explicit confirmation', () => {
  const confirm = vi.fn(); render(<AdvancedMathsImporter onConfirm={confirm}/>);
  fireEvent.change(screen.getByLabelText('Paste Advanced Maths text'),{target:{value:source.replace('Answer: A','Answer: ?')}}); fireEvent.click(screen.getByRole('button',{name:'Preview Questions'}));
  const next = screen.getByRole('button',{name:'Confirm Import'}); expect(next).toBeDisabled(); fireEvent.click(screen.getByRole('button',{name:'Correct answer C'})); expect(next).toBeEnabled(); fireEvent.click(next); expect(confirm.mock.calls[0][0][0].correct_option).toBe('C');
 });
});

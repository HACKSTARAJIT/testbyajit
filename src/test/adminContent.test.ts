import { describe, expect, it } from 'vitest';
import { contentQuestionPayload, contentRemoval, moveContentQuestion, contentSearch, type ContentQuestion } from '@/lib/adminContent';
const q: ContentQuestion = { id:'q1',question_text:'हिन्दी प्रश्न',option_a:'1',option_b:'2',option_c:'3',option_d:'4',correct_option:'b',explanation:'उत्तर',sort_order:5 };
describe('Admin content safety rules', () => {
  it('removes tests from active listings without requesting deletion of records', () => {
    expect(contentRemoval('tests')).toEqual({is_published:false});
  });
  it('archives PDFs without altering file paths or reading progress', () => {
    const payload = contentRemoval('pdfs'); expect(Object.keys(payload)).toEqual(['archived_at']); expect(Number.isFinite(Date.parse((payload as any).archived_at))).toBe(true);
  });
  it('preserves question IDs and original maths when reordering', () => {
    const next = moveContentQuestion([q,{...q,id:'q2'}],1,-1);
    expect(next.map(q=>q.id)).toEqual(['q2','q1']);
    const payload=contentQuestionPayload(next);expect(payload[1].id).toBe('q1');expect(payload[1].position).toBe(1);expect(payload[1].question_text).toBe(q.question_text);expect(payload[1].correct_option).toBe('B');expect(payload[1]).not.toHaveProperty('test_id');
  });
  it('blocks incomplete or duplicate question payloads rather than guessing', () => {
    expect(()=>contentQuestionPayload([{...q,option_d:''}])).toThrow('Complete every question');expect(()=>contentQuestionPayload([q,q])).toThrow('Duplicate question IDs');
  });
  it('leaves edge reorders unchanged', () => {expect(moveContentQuestion([q],0,-1)).toEqual([q]);});
  it('escapes literal search wildcards', () => {expect(contentSearch('50%_')).toBe('50\\%\\_');});
});
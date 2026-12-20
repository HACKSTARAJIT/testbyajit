import { supabase } from '@/integrations/supabase/client';
import { blocksSchema, validateContent, type ContentBlock } from './questionContent';
import { type BulkGroup, type UniversalQuestion } from './universalQuestionFormat';
export async function saveUniversalPilot(test: { title: string; subject_id: string; chapter_id?: string; test_part?: string; duration_minutes: number; total_marks: number; per_question_marks: number }, questions: UniversalQuestion[], groups: BulkGroup[]): Promise<string> {
  if (!questions.length || questions.length > 10000) throw new Error('Pilot requires 1 to 10000 questions');
  for (const [i, q] of questions.entries()) {
    const errors = validateContent(q.content);
    if (!['A','B','C','D'].includes(q.correct_option)) errors.push('Answer required');
    if (q.group_key && !groups.some(g => g.key === q.group_key)) errors.push('Unknown shared material');
    if (errors.length) throw new Error(`Question ${i + 1}: ${errors.join('; ')}`);
  }
  for (const g of groups) if (!g.key.trim() || !blocksSchema.safeParse(g.content).success || !g.content.length) throw new Error(`Invalid shared material: ${g.key}`);
  if (new Set(groups.map(g => g.key)).size !== groups.length) throw new Error('Shared material keys must be unique');
  const id = crypto.randomUUID(); const media = new Map<string, string>();
  const copyBlocks = async (blocks: ContentBlock[]): Promise<ContentBlock[]> => {
    const result: ContentBlock[] = [];
    for (const b of blocks) {
      if (b.type !== 'image') { result.push(b); continue; }
      if (!media.has(b.src)) {
        const path = `${id}/${crypto.randomUUID()}.${b.src.split('.').pop()}`;
        const { error } = await supabase.storage.from('question-media').copy(b.src, path);
        if (error) throw new Error(`Image could not be attached: ${b.alt}. ${error.message}`);
        media.set(b.src, path);
      }
      result.push({ ...b, src: media.get(b.src)! });
    }
    return result;
  };
  try {
    const copiedGroups: BulkGroup[] = [];
    for (const g of groups) copiedGroups.push({ ...g, content: await copyBlocks(g.content) });
    const copiedQuestions: UniversalQuestion[] = [];
    for (const q of questions) {
      const c = q.content!;
      copiedQuestions.push({ ...q, content: { ...c, question: await copyBlocks(c.question), options: { A: await copyBlocks(c.options.A), B: await copyBlocks(c.options.B), C: await copyBlocks(c.options.C), D: await copyBlocks(c.options.D) }, explanation: await copyBlocks(c.explanation) } });
    }
    const { error } = await supabase.rpc('save_universal_pilot', { _test_id: id, _test: test, _questions: copiedQuestions, _groups: copiedGroups } as any);
    if (error) throw new Error(error.message);
    return id;
  } catch (error) {
    const paths = [...media.values()];
    if (paths.length) await supabase.storage.from('question-media').remove(paths);
    throw error;
  }
}

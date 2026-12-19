import { supabase } from '@/integrations/supabase/client';
import { blocksSchema, type SharedMaterial } from './questionContent';
export async function hydrateQuestionMaterials<T extends { group_id?: string | null }>(questions: T[]): Promise<(T & { shared_material?: SharedMaterial | null })[]> {
  const ids = [...new Set(questions.map(q => q.group_id).filter(Boolean))] as string[];
  if (!ids.length) return questions;
  const groups = new Map<string, SharedMaterial>();
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await supabase.from('question_groups').select('id,title,content').in('id', ids.slice(i, i + 100));
    if (error) throw new Error(`Shared material could not load: ${error.message}`);
    for (const g of data ?? []) { const parsed = blocksSchema.safeParse(g.content); if (!parsed.success) throw new Error(`Invalid shared material: ${g.title || g.id}`); groups.set(g.id, { id: g.id, title: g.title, content: parsed.data }); }
  }
  return questions.map(q => ({ ...q, shared_material: q.group_id ? groups.get(q.group_id) ?? null : null }));
}

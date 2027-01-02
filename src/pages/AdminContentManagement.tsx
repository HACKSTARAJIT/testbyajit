import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { PageHeader } from '@/components/ui/page-header';
import { ArrowLeft, ArrowUp, ArrowDown, BookOpen, ChevronRight, ClipboardList, FileText, FolderOpen, Loader2, Pencil, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { uploadFile } from '@/lib/storage';
import { CONTENT_PAGE_SIZE, contentQuestionIssues, contentQuestionPayload, moveContentQuestion, contentRemoval, contentFileName, contentSearch, type ContentQuestion } from '@/lib/adminContent';

type Catalog = { id: string; name: string; name_hi?: string; subject_id?: string };
type Kind = 'tests' | 'pdfs';
const kindLabel = (kind: Kind) => kind === 'tests' ? 'Tests Management' : 'PDFs Management';
async function allRows<T>(makeQuery: (offset: number) => any): Promise<T[]> {
  const rows: T[] = []; let offset = 0;
  for (;;) { const {data, error} = await makeQuery(offset); if (error) throw error; if (!data?.length) return rows; rows.push(...data); offset += data.length; }
}
function Failure({ error }: { error: any }) { return <p role="alert" className="rounded-lg border border-destructive/40 p-4 text-sm text-destructive">Could not load content: {error.message}</p>; }

export default function AdminContentManagement() {
  const [params, setParams] = useSearchParams();
  const kind = params.get('kind') === 'pdfs' ? 'pdfs' : params.get('kind') === 'tests' ? 'tests' : null;
  const subjectId = params.get('subject') || ''; const chapterId = params.get('chapter') || '';
  const search = params.get('search') || ''; const page = Math.max(0, Number(params.get('page')) || 0);
  const editId = params.get('edit') || ''; const [removing, setRemoving] = useState<any>(null);
  const cache = useQueryClient();
  const go = (changes: Record<string,string | null>) => setParams(prev => { const next = new URLSearchParams(prev); for (const [k,v] of Object.entries(changes)) v ? next.set(k,v) : next.delete(k); return next; });
  const catalog = useQuery({ queryKey:['admin-content','catalog'], queryFn: async () => {
    const [subjects, chapters] = await Promise.all([
      allRows<Catalog>(offset => supabase.from('subjects').select('id,name,name_hi').order('name').order('id').range(offset,offset+199)),
      allRows<Catalog>(offset => supabase.from('chapters').select('id,name,name_hi,subject_id').order('sort_order').order('id').range(offset,offset+199)),
    ]); return {subjects,chapters};
  }});
  const subject = catalog.data?.subjects.find(s => s.id === subjectId);
  const chapter = chapterId === 'general' ? {name:'General / Unassigned'} : catalog.data?.chapters.find(c => c.id === chapterId && c.subject_id === subjectId);
  const chapters = useQuery({queryKey:['admin-content','chapters',kind,subjectId], enabled:Boolean(kind && subjectId && !chapterId), queryFn: async () => {
    const [items,general] = await Promise.all([
      allRows<any>(offset => supabase.from('chapters').select('id,name,name_hi,tests(count),pdfs(count)').eq('subject_id',subjectId).order('sort_order').order('id').range(offset,offset+199)),
      supabase.from(kind!).select('id',{count:'exact',head:true}).eq('subject_id',subjectId).is('chapter_id',null),
    ]); if (general.error) throw general.error; return [...items.map(c => ({...c,count:c[kind!]?.[0]?.count || 0})),{id:'general',name:'General / Unassigned',count:general.count || 0}];
  }});
  const listing = useQuery({queryKey:['admin-content','list',kind,subjectId,chapterId,search,page], enabled:Boolean(kind && subjectId && chapterId), queryFn: async () => {
    let q: any = kind === 'tests' ? supabase.from('tests').select('id,title,description,is_published,created_at,questions(count)',{count:'exact'}) : supabase.from('pdfs').select('id,title,description,file_path,created_at,archived_at,subject_id,chapter_id',{count:'exact'});
    q = q.eq('subject_id',subjectId); q = chapterId === 'general' ? q.is('chapter_id',null) : q.eq('chapter_id',chapterId);
    if (search.trim()) q = q.ilike('title',`%${contentSearch(search.trim())}%`);
    const {data,error,count} = await q.order('created_at',{ascending:false}).order('id').range(page*CONTENT_PAGE_SIZE,(page+1)*CONTENT_PAGE_SIZE-1);
    if (error) throw error; return {rows:data || [],count:count || 0};
  }});
  const refresh = async () => { await cache.invalidateQueries({queryKey:['admin-content']}); await cache.invalidateQueries({queryKey:['admin-content-editor']}); };
  const removal = useMutation({mutationFn: async () => {
    const {error} = await supabase.from(kind!).update(contentRemoval(kind!) as any).eq('id',removing.id).select('id').single(); if (error) throw error;
  },onSuccess:async () => {toast.success(kind === 'tests' ? 'Test removed from active listings; history retained' : 'PDF archived; file and reading progress retained');setRemoving(null);await refresh();},onError:(e:any) => toast.error(e.message)});
  const back = () => { if (chapterId) go({chapter:null,edit:null,search:null,page:null}); else if(subjectId) go({subject:null,search:null,page:null}); else go({kind:null,search:null,page:null}); };
  const visibleSubjects = (catalog.data?.subjects || []).filter(s => [s.name,s.name_hi].some(n => n?.toLowerCase().includes(search.toLowerCase())));
  const visibleChapters = (chapters.data || []).filter(c => [c.name,c.name_hi].some(n => n?.toLowerCase().includes(search.toLowerCase())));
  return <div className="space-y-5">
    <PageHeader eyebrow="Administration" title="Content Management" description="Organize existing tests and PDFs without deleting student history." />
    <nav aria-label="Content breadcrumb" className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
      <Link className="min-h-11 content-center underline-offset-4 hover:underline" to="/admin">Admin Dashboard</Link><ChevronRight className="h-4 w-4" />
      <Button variant="link" className="h-auto min-h-11 px-1" onClick={() => go({kind:null,subject:null,chapter:null,edit:null,search:null,page:null})}>Content Management</Button>
      {kind && <><ChevronRight className="h-4 w-4" /><Button variant="link" className="h-auto min-h-11 px-1" onClick={() => go({subject:null,chapter:null,edit:null,search:null,page:null})}>{kindLabel(kind)}</Button></>}
      {subject && <><ChevronRight className="h-4 w-4" /><Button variant="link" className="h-auto min-h-11 whitespace-normal px-1 text-left" onClick={() => go({chapter:null,edit:null,search:null,page:null})}>{subject.name}</Button></>}
      {chapter && <><ChevronRight className="h-4 w-4" /><span className="break-words">{chapter.name}</span></>}
    </nav>
    {kind ? <Button variant="outline" onClick={back}><ArrowLeft className="h-4 w-4" />Back</Button> : <Button asChild variant="outline"><Link to="/admin"><ArrowLeft className="h-4 w-4" />Back to Admin Dashboard</Link></Button>}
    {!kind ? <div className="grid gap-4 sm:grid-cols-2">{(['tests','pdfs'] as Kind[]).map(k => <Card key={k}><CardContent className="p-5"><Button variant="ghost" className="h-auto min-h-24 w-full justify-start gap-4 whitespace-normal text-left" onClick={() => go({kind:k,search:null,page:null})}>{k==='tests'?<ClipboardList className="h-7 w-7 shrink-0 text-primary"/>:<FileText className="h-7 w-7 shrink-0 text-primary"/>}<span><span className="block text-lg font-semibold">{kindLabel(k)}</span><span className="text-sm text-muted-foreground">Subject → Chapter → {k==='tests'?'Test':'PDF'}</span></span></Button></CardContent></Card>)}</div> : <>
      <div className="relative"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground"/><Input className="pl-9" aria-label={chapterId ? `Search ${kind}` : subjectId ? 'Search chapters' : 'Search subjects'} placeholder={chapterId?`Search ${kind} by title…`:subjectId?'Search chapters…':'Search subjects…'} value={search} onChange={e => go({search:e.target.value,page:null})}/></div>
      {catalog.isLoading || (subjectId && !chapterId && chapters.isLoading) || (chapterId && listing.isLoading) ? <p role="status" className="flex items-center gap-2"><Loader2 className="h-4 w-4 animate-spin"/>Loading content…</p> : catalog.error ? <Failure error={catalog.error}/> : chapters.error ? <Failure error={chapters.error}/> : listing.error ? <Failure error={listing.error}/> : subjectId && !subject ? <p role="alert">Subject not found. Go back and select an existing subject.</p> : chapterId && !chapter ? <p role="alert">Chapter not found in this subject.</p> : !subjectId ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{visibleSubjects.map(s => <Button key={s.id} variant="outline" className="h-auto min-h-20 justify-start gap-3 whitespace-normal p-4 text-left" onClick={() => go({subject:s.id,search:null,page:null})}><BookOpen className="h-5 w-5 shrink-0 text-primary"/><span><span className="block font-semibold">{s.name}</span>{s.name_hi && <span className="text-xs text-muted-foreground">{s.name_hi}</span>}</span></Button>)}{!visibleSubjects.length && <p>No matching subjects.</p>}</div> : !chapterId ? <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{visibleChapters.map(c => <Button key={c.id} variant="outline" className="h-auto min-h-20 justify-start gap-3 whitespace-normal p-4 text-left" onClick={() => go({chapter:c.id,search:null,page:null})}><FolderOpen className="h-5 w-5 shrink-0 text-primary"/><span><span className="block font-semibold">{c.name}</span><span className="text-xs text-muted-foreground">{c.count} {kind}</span></span></Button>)}{!visibleChapters.length && <p>No matching chapters.</p>}</div> : <div className="space-y-3">
        <p className="text-sm text-muted-foreground">{listing.data?.count || 0} {kind} · {chapter.name}</p>
        {listing.data?.rows.map((item:any) => <Card key={item.id}><CardContent className="flex flex-wrap items-center justify-between gap-3 p-4"><div className="min-w-0 flex-1 basis-48"><h2 className="break-words font-semibold">{item.title}</h2><div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground"><span>{new Date(item.created_at).toLocaleDateString()}</span>{kind==='tests'?<><span>{item.questions?.[0]?.count || 0} questions</span><Badge variant={item.is_published?'default':'secondary'}>{item.is_published?'Published':'Unpublished'}</Badge></>:<><span className="break-all">{contentFileName(item.file_path)}</span>{item.archived_at && <Badge variant="secondary">Archived</Badge>}</>}</div></div><div className="flex shrink-0 gap-2"><Button variant="outline" onClick={() => go({edit:item.id})} aria-label={`Edit ${item.title}`}><Pencil className="h-4 w-4"/>Edit</Button><Button variant="outline" onClick={() => setRemoving(item)} disabled={kind==='pdfs' && Boolean(item.archived_at)} aria-label={`Delete ${item.title}`}><Trash2 className="h-4 w-4 text-destructive"/>Delete</Button></div></CardContent></Card>)}
        {!listing.data?.rows.length && <p className="rounded-lg border p-6 text-sm text-muted-foreground">No matching {kind} in this chapter.</p>}
        <div className="flex items-center justify-between gap-2"><Button variant="outline" disabled={!page} onClick={() => go({page:String(page-1)})}>Previous page</Button><span className="text-sm">Page {page+1}</span><Button variant="outline" disabled={(page+1)*CONTENT_PAGE_SIZE >= (listing.data?.count || 0)} onClick={() => go({page:String(page+1)})}>Next page</Button></div>
      </div>}
    </>}
    <Dialog open={Boolean(removing)} onOpenChange={open => {if(!open && !removal.isPending)setRemoving(null);}}><DialogContent><DialogHeader><DialogTitle>{kind==='tests'?'Remove test from active listings?':'Archive PDF?'}</DialogTitle><DialogDescription className="break-words">{removing?.title}</DialogDescription></DialogHeader>{kind==='tests'?<p className="text-sm">This unpublishes the test. Questions, attempts, scores, mistakes and analytics are not deleted. You can republish it from Edit. It will no longer be available as a published test.</p>:<p className="break-words text-sm">File: {removing && contentFileName(removing.file_path)}. This archives the PDF from student listings. The actual storage file and all reading progress are retained; no files or folders are deleted. You can restore it from Edit.</p>}<DialogFooter><Button variant="outline" disabled={removal.isPending} onClick={() => setRemoving(null)}>Cancel</Button><Button variant="destructive" disabled={removal.isPending} onClick={() => removal.mutate()}>{removal.isPending?<Loader2 className="h-4 w-4 animate-spin"/>:null}{kind==='tests'?'Confirm removal':'Confirm archive'}</Button></DialogFooter></DialogContent></Dialog>
    {kind && editId && <ContentEditor key={`${kind}-${editId}`} kind={kind} id={editId} catalog={catalog.data} onClose={() => go({edit:null})} onSaved={refresh}/>}
  </div>;
}

function ContentEditor({kind,id,catalog,onClose,onSaved}:{kind:Kind;id:string;catalog?:{subjects:Catalog[];chapters:Catalog[]};onClose:()=>void;onSaved:()=>Promise<void>}) {
  const data = useQuery({queryKey:['admin-content-editor',kind,id],queryFn:async () => {
    const {data:item,error} = await supabase.from(kind).select('*').eq('id',id).single(); if(error)throw error;
    const questions = kind==='tests'? await allRows<ContentQuestion>(offset => supabase.from('questions').select('id,question_text,option_a,option_b,option_c,option_d,correct_option,explanation,sort_order').eq('test_id',id).order('sort_order').order('id').range(offset,offset+199)) : [];
    return {item,questions};
  }});
  return <Dialog open onOpenChange={open => {if(!open)onClose();}}><DialogContent className="max-h-[90dvh] max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{kind==='tests'?'Edit Test':'Edit PDF'}</DialogTitle><DialogDescription>Edit this record only. Historical records and original files are retained.</DialogDescription></DialogHeader>{data.isFetching?<p role="status">Loading editor…</p>:data.error?<Failure error={data.error}/>:data.data?<ContentEditForm kind={kind} initial={data.data} catalog={catalog} onClose={onClose} onSaved={onSaved}/>:null}</DialogContent></Dialog>;
}
function ContentEditForm({kind,initial,catalog,onClose,onSaved}:{kind:Kind;initial:{item:any;questions:ContentQuestion[]};catalog?:{subjects:Catalog[];chapters:Catalog[]};onClose:()=>void;onSaved:()=>Promise<void>}) {
  const [form,setForm] = useState({...initial.item}); const [questions,setQuestions] = useState(initial.questions); const [file,setFile] = useState<File|null>(null);
  const [uploadedPath,setUploadedPath] = useState<string|null>(null);
  const set = (key:string,value:any) => setForm((prev:any)=>({...prev,[key]:value}));
  const updateQ = (index:number,key:string,value:string) => setQuestions(prev=>prev.map((q,i)=>i===index?{...q,[key]:value}:q));
  const save = useMutation({mutationFn:async () => {
    if(!form.title.trim())throw new Error('Title is required');
    if(kind==='tests') {
      const {error} = await supabase.rpc('admin_save_content_test',{p_test_id:form.id,p_title:form.title,p_description:form.description || '',p_published:form.is_published,p_questions:contentQuestionPayload(questions)}); if(error)throw error;
    } else {
      if(!form.subject_id)throw new Error('Select a subject');
      if(form.chapter_id && !catalog?.chapters.some(c=>c.id===form.chapter_id && c.subject_id===form.subject_id))throw new Error('Choose a chapter belonging to the selected subject');
      let path=uploadedPath || form.file_path;
      if(file && !uploadedPath){path=await uploadFile(file);setUploadedPath(path);}
      const {error}=await supabase.from('pdfs').update({title:form.title.trim(),description:form.description || null,subject_id:form.subject_id,chapter_id:form.chapter_id || null,file_path:path,archived_at:form.archived_at}).eq('id',form.id).select('id').single(); if(error)throw error;
    }
  },onSuccess:async()=>{toast.success('Changes saved successfully');await onSaved();onClose();},onError:(e:any)=>toast.error(e.message)});
  return <div className="space-y-4">
    <div><Label htmlFor="content-title">Title</Label><Input id="content-title" value={form.title} onChange={e=>set('title',e.target.value)}/></div>
    <div><Label htmlFor="content-description">Description</Label><Textarea id="content-description" value={form.description || ''} onChange={e=>set('description',e.target.value)}/></div>
    {kind==='tests'?<>
      <div className="flex items-center justify-between rounded-lg border p-3"><Label htmlFor="content-published">Published</Label><Switch id="content-published" checked={form.is_published} onCheckedChange={v=>set('is_published',v)}/></div>
      <p className="text-sm text-muted-foreground">{questions.length} questions. Edit or reorder existing questions; IDs are preserved. Save applies all changes together. Attempts, scores and mistake records are not changed.</p>
      {questions.map((q,index)=><section key={q.id} aria-label={`Edit question ${index+1}`} className="space-y-3 rounded-lg border p-3"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Question {index+1}</h3><div className="flex gap-1"><Button variant="outline" size="icon" aria-label={`Move question ${index+1} up`} disabled={index===0} onClick={()=>setQuestions(prev=>moveContentQuestion(prev,index,-1))}><ArrowUp className="h-4 w-4"/></Button><Button variant="outline" size="icon" aria-label={`Move question ${index+1} down`} disabled={index===questions.length-1} onClick={()=>setQuestions(prev=>moveContentQuestion(prev,index,1))}><ArrowDown className="h-4 w-4"/></Button></div></div><Label htmlFor={`content-q-${q.id}`}>Question text</Label><Textarea id={`content-q-${q.id}`} value={q.question_text} onChange={e=>updateQ(index,'question_text',e.target.value)}/><div className="grid gap-2 sm:grid-cols-2">{(['a','b','c','d'] as const).map(key=><div key={key}><Label htmlFor={`content-${q.id}-${key}`}>Option {key.toUpperCase()}</Label><Textarea id={`content-${q.id}-${key}`} value={q[`option_${key}`]} onChange={e=>updateQ(index,`option_${key}`,e.target.value)}/></div>)}</div><Label>Correct answer</Label><Select value={q.correct_option.toUpperCase()} onValueChange={v=>updateQ(index,'correct_option',v)}><SelectTrigger aria-label={`Question ${index+1} correct answer`}><SelectValue placeholder="Select answer"/></SelectTrigger><SelectContent>{['A','B','C','D'].map(letter=><SelectItem key={letter} value={letter}>{letter}</SelectItem>)}</SelectContent></Select><Label htmlFor={`content-explanation-${q.id}`}>Explanation</Label><Textarea id={`content-explanation-${q.id}`} value={q.explanation || ''} onChange={e=>updateQ(index,'explanation',e.target.value)}/>{contentQuestionIssues(q).map(issue=><p key={issue} className="text-xs text-destructive">{issue}</p>)}</section>)}
    </>:<>
      <div className="grid gap-3 sm:grid-cols-2"><div><Label>Subject</Label><Select value={form.subject_id || ''} onValueChange={v=>{set('subject_id',v);set('chapter_id',null);}}><SelectTrigger aria-label="PDF subject"><SelectValue placeholder="Select subject"/></SelectTrigger><SelectContent>{catalog?.subjects.map(s=><SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div><div><Label>Chapter</Label><Select value={form.chapter_id || 'general'} onValueChange={v=>set('chapter_id',v==='general'?null:v)}><SelectTrigger aria-label="PDF chapter"><SelectValue placeholder="General / Unassigned"/></SelectTrigger><SelectContent><SelectItem value="general">General / Unassigned</SelectItem>{catalog?.chapters.filter(c=>c.subject_id===form.subject_id).map(c=><SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent></Select></div></div>
      <div className="flex items-center justify-between rounded-lg border p-3"><Label htmlFor="content-pdf-visible">Visible to students</Label><Switch id="content-pdf-visible" checked={!form.archived_at} onCheckedChange={v=>set('archived_at',v?null:new Date().toISOString())}/></div>
      <p className="break-all text-xs text-muted-foreground">Current file: {contentFileName(form.file_path)}</p><Label htmlFor="content-replacement">Replace PDF (optional)</Label><Input id="content-replacement" type="file" accept=".pdf,application/pdf" onChange={e=>{const next=e.target.files?.[0] || null;if(next && !/\.pdf$/i.test(next.name)){toast.error('Select a PDF file');return;}setFile(next);setUploadedPath(null);}}/><p className="text-xs text-muted-foreground">Replacement uploads a new file and preserves the original file and this PDF’s record ID. No existing file is overwritten or deleted.</p>
    </>}
    <DialogFooter className="sticky bottom-0 border-t bg-background py-3"><Button variant="outline" disabled={save.isPending} onClick={onClose}>Cancel</Button><Button disabled={save.isPending} onClick={()=>save.mutate()}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin"/>}Save Changes</Button></DialogFooter>
  </div>;
}

import { memo, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { Brain, Send, Square, Copy, RotateCcw, Trash2, Clock3, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { askTeacher, teacherOperation, readTeacherSession, TEACHER_ACTIONS, type TeacherAction, type TeacherMessage, type TeacherExercise } from '@/lib/aiTeacher';
import { QuestionTimingClock, formatQuestionTime, readQuestionTimings } from '@/lib/questionTiming';

const Markdown = memo(({text}:{text:string})=><div className="teacher-markdown text-sm leading-7"><ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}
 components={{a:({children})=><span>{children}</span>,img:({alt})=><span>{alt || 'Diagram'}</span>}}>{text.replace(/\\\(/g,'$').replace(/\\\)/g,'$').replace(/\\\[/g,'$$').replace(/\\\]/g,'$$')}</ReactMarkdown></div>);
function Exercise({exercise}:{exercise:TeacherExercise}) {
 const [selected,setSelected]=useState<number|null>(null),[revealed,setRevealed]=useState(false);
 return <div className="space-y-3 border-t border-border pt-3"><Markdown text={exercise.question}/>
  <div className="grid gap-2">{exercise.options.map((option,index)=><Button key={index} variant={selected===index?'default':'outline'}
    className="h-auto min-h-11 justify-start whitespace-normal text-left" disabled={revealed} aria-pressed={selected===index} onClick={()=>setSelected(index)}>
    {String.fromCharCode(65+index)}. {option}</Button>)}</div>
  {!revealed?<div className="flex flex-wrap gap-2"><Button size="sm" disabled={selected===null} onClick={()=>setRevealed(true)}>Check answer</Button><Button size="sm" variant="ghost" onClick={()=>setRevealed(true)}>Show solution</Button></div>:
   <div className="space-y-2"><p className="text-sm font-semibold">{selected===null?'Solution':selected===exercise.answer?'Correct':'Try this concept again'} · Answer {String.fromCharCode(65+exercise.answer)}</p><Markdown text={exercise.explanation}/></div>}
 </div>;
}
export function AITeacherDrawer({open,onOpenChange,attemptId,questionId,questionNumber,subject,userId,active,ready}: {
 open:boolean;onOpenChange:(open:boolean)=>void;attemptId:string;questionId:string;questionNumber:number;subject?:string|null;userId?:string;active:boolean;ready:()=>Promise<boolean>;
}) {
 const context=useMemo(()=>({attemptId,questionId}),[attemptId,questionId]);
 const [messages,setMessages]=useState<TeacherMessage[]>([]),[draft,setDraft]=useState(''),[partial,setPartial]=useState('');
 const [loading,setLoading]=useState(false),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const [requestCount,setRequestCount]=useState(0),[copied,setCopied]=useState<string|null>(null);
 const [lastInput,setLastInput]=useState<{action?:TeacherAction;message?:string}|null>(null);
 const request=useRef<AbortController|null>(null),sending=useRef(false),end=useRef<HTMLDivElement>(null);
 const cacheKey=`ai-learning:${userId??'signed-out'}:${attemptId}:${questionId}`;
 const clock=useMemo(()=>{
  let records={};try {records=readQuestionTimings(JSON.parse(localStorage.getItem(cacheKey)??'null'));}catch{/* optional local cache */}
  return new QuestionTimingClock(records);
 },[cacheKey]);
 const learningMs=useSyncExternalStore(clock.subscribe,()=>Math.floor(clock.milliseconds(questionId)/1000)*1000);
 const saveLearning=()=>{
  const records=clock.checkpoint();try {localStorage.setItem(cacheKey,JSON.stringify(records));}catch{/* Cloud remains available */}
  const ms=Math.floor(records[questionId]?.milliseconds??0);
  if (userId) void teacherOperation(context,'checkpoint',ms).catch(()=>setError('Learning time could not be saved. Reopen AI Help to retry.'));
 };
 const saveRef=useRef(saveLearning);saveRef.current=saveLearning;
 const load=async()=>{
  setLoading(true);setError('');
  try {if (!userId) throw new Error('Sign in to use AI Teacher.');if (!await ready()) throw new Error('Your test progress could not be saved. Please try again.');
   const session=readTeacherSession(await teacherOperation(context,'load'));
   clock.restore({[questionId]:{milliseconds:session.learningMs,visits:0}});
   setMessages(session.messages);setRequestCount(session.requestCount??0);setLoaded(true);
  }catch(e){setError(e instanceof Error?e.message:'Could not load AI Teacher.');}finally{setLoading(false);}
 };
 const loadRef=useRef(load);loadRef.current=load;
 useEffect(()=>{
  if (!open || !active) {clock.stop();return;}
  void loadRef.current();
  const foreground=()=>{if(document.visibilityState==='visible') clock.activate(questionId);else {clock.stop();saveRef.current();}};
  foreground();const tick=setInterval(()=>clock.notify(),1000),save=setInterval(()=>saveRef.current(),8000);
  document.addEventListener('visibilitychange',foreground);
  return()=>{clock.stop();saveRef.current();request.current?.abort();clearInterval(tick);clearInterval(save);document.removeEventListener('visibilitychange',foreground);};
 },[open,active,clock,questionId]);
 const changeRef=useRef(onOpenChange);changeRef.current=onOpenChange;
 useEffect(()=>{
  if(!open) return;
  window.history.pushState({...window.history.state,aiTeacherOverlay:true},'',window.location.href);
  const back=()=>changeRef.current(false);window.addEventListener('popstate',back);
  return()=>{window.removeEventListener('popstate',back);if(window.history.state?.aiTeacherOverlay) window.history.back();};
 },[open]);
 useEffect(()=>{end.current?.scrollIntoView({block:'end',behavior:'auto'});},[messages,partial,error]);
 const send=async(input:{action?:TeacherAction;message?:string})=>{
  if(sending.current || !loaded || !active) return;
  sending.current=true;setBusy(true);setError('');setPartial('');setLastInput(input);setDraft('');
  const controller=new AbortController();request.current=controller;
  const userMessage:TeacherMessage={id:crypto.randomUUID(),role:'user',content:input.message??TEACHER_ACTIONS[input.action??'basics']};
  setMessages(current=>[...current,userMessage]);let streamed='',received=false;
  try {await askTeacher(context,input,controller.signal,event=>{
   if(event.type==='delta'&&event.text){streamed+=event.text;setPartial(streamed);}
   if(event.type==='message'&&event.message){received=true;const message=event.message;setMessages(current=>[...current,message]);setPartial('');}
   if(event.type==='error') setError(event.error??'AI response failed.');
  });setRequestCount(count=>count+1);
  }catch(e){if(controller.signal.aborted)setError('Generation stopped.');else setError(e instanceof Error?e.message:'AI response failed.');
   if(streamed&&!received){setMessages(current=>[...current,{id:crypto.randomUUID(),role:'assistant',content:streamed,stopped:true}]);setPartial('');}
  }finally{sending.current=false;setBusy(false);request.current=null;}
 };
 const clear=async()=>{
  if(busy)return;setLoading(true);try{await teacherOperation(context,'clear');setMessages([]);setPartial('');setError('');setLastInput(null);}catch(e){setError(e instanceof Error?e.message:'Could not clear conversation.');}finally{setLoading(false);}
 };
 return <Sheet open={open} onOpenChange={onOpenChange}><SheetContent side="right" className="teacher-drawer flex w-full max-w-full flex-col gap-0 p-0 sm:max-w-[500px]" onOpenAutoFocus={event=>event.preventDefault()}>
  <div className="teacher-head shrink-0 border-b border-border px-4 pb-3 pt-5 pr-14">
   <p className="text-[10px] font-semibold uppercase tracking-wide text-primary">PRACTICE WITH AJIT</p>
   <SheetTitle className="mt-1 flex items-center gap-2"><Brain className="h-5 w-5 text-primary"/>AI Teacher</SheetTitle>
   <SheetDescription className="mt-1 text-xs">Question {questionNumber}{subject?` · ${subject}`:''}</SheetDescription>
   <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs"><span role="timer" aria-label="AI learning time" className="flex items-center gap-1.5 text-primary"><Clock3 className="h-4 w-4"/>AI Learning Time <strong className="tabular-nums">{formatQuestionTime(learningMs)}</strong></span><span className="text-muted-foreground">{requestCount} requests</span></div>
  </div>
  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4">
   <div className="mb-5 flex flex-wrap gap-2">{Object.entries(TEACHER_ACTIONS).map(([action,label])=><Button key={action} size="sm" variant="outline" className="h-auto min-h-11 whitespace-normal border-primary/35 bg-primary/5 text-left text-xs hover:bg-primary/15 hover:text-foreground" disabled={busy||loading||!loaded} onClick={()=>void send({action:action as TeacherAction})}>{label}</Button>)}</div>
   {loading&&<p role="status" className="text-sm text-muted-foreground">Loading this question’s conversation…</p>}
   <div aria-label="Teacher conversation" className="space-y-5">{messages.map(message=><article key={message.id} className={message.role==='user'?'ml-6 rounded-md border border-border bg-card p-3':'teacher-answer min-w-0 pb-2'}>
    <p className={message.role==='user'?"mb-2 text-[11px] font-semibold uppercase text-muted-foreground":"mb-2 text-[11px] font-semibold uppercase text-primary"}>{message.role==='user'?'You':'AI Teacher'}</p><Markdown text={message.content}/>
    {message.exercise&&<Exercise exercise={message.exercise}/>}
    {message.stopped&&<p className="mt-2 text-xs text-muted-foreground">Partial response</p>}
    {message.role==='assistant'&&<Button variant="ghost" size="sm" aria-label="Copy response" title="Copy response" className="mt-2 min-h-11" onClick={()=>{void navigator.clipboard.writeText(message.content).then(()=>setCopied(message.id)).catch(()=>setError('Could not copy the response.'));}}><Copy className="h-3.5 w-3.5"/>{copied===message.id?'Copied':'Copy'}</Button>}
   </article>)}</div>
   {busy&&<div role="status" className="mt-4"><p className="mb-2 text-xs text-primary">AI Teacher is thinking…</p>{partial&&<Markdown text={partial}/>}</div>}
   {error&&<div role="alert" className="mt-4 space-y-2 border-l-2 border-destructive pl-3"><p className="break-words text-sm text-destructive">{error}</p><Button variant="outline" size="sm" disabled={busy||loading} onClick={()=>void (!loaded?load():lastInput?send(lastInput):load())}><RotateCcw className="h-4 w-4"/>Retry</Button></div>}
   <div ref={end}/>
  </div>
  <div className="shrink-0 space-y-2 border-t border-border bg-card px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
   <form className="flex items-end gap-2" onSubmit={event=>{event.preventDefault();if(draft.trim())void send({message:draft.trim()});}}>
    <textarea aria-label="Ask AI Teacher" placeholder="Ask your AI Teacher anything about this question…" value={draft} maxLength={2000} rows={2} onChange={event=>setDraft(event.target.value)}
     className="min-h-11 min-w-0 flex-1 resize-none rounded-md border border-input bg-background p-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"/>
    {busy?<Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0" aria-label="Stop generation" title="Stop generation" onClick={()=>request.current?.abort()}><Square className="h-4 w-4"/></Button>:
     <Button type="submit" size="icon" className="h-11 w-11 shrink-0" aria-label="Send message" title="Send message" disabled={!draft.trim()||!loaded||loading}><Send className="h-4 w-4"/></Button>}
   </form>
   <div className="flex items-center justify-between gap-1"><Button variant="ghost" className="h-auto min-h-11 min-w-0 whitespace-normal px-1 text-left text-xs" onClick={()=>onOpenChange(false)}><ArrowLeft className="h-4 w-4 shrink-0"/>Close AI Help &amp; Return to Test</Button>
    <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label="Clear conversation" title="Clear conversation" disabled={busy||loading||!loaded} onClick={()=>void clear()}><Trash2 className="h-4 w-4"/></Button></div>
  </div>
 </SheetContent></Sheet>;
}

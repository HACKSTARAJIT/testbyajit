import { supabase } from '@/integrations/supabase/client';
import { z } from 'zod';
export { TEACHER_ACTIONS } from '../../supabase/functions/_shared/teacherPolicy';
export type TeacherAction = 'hint'|'basics'|'steps'|'advanced'|'shortcut'|'alternative'|'similar';
export type TeacherExercise = {question:string;options:string[];answer:number;explanation:string};
export type TeacherMessage = {id:string;role:'user'|'assistant';content:string;exercise?:TeacherExercise;stopped?:boolean};
export type TeacherContext = {attemptId:string;questionId:string};
const Exercise = z.object({question:z.string(),options:z.array(z.string()).length(4),answer:z.number().int().min(0).max(3),explanation:z.string()});
const Message = z.object({id:z.string(),role:z.enum(['user','assistant']),content:z.string(),exercise:Exercise.optional(),stopped:z.boolean().optional()});
export const TeacherSession = z.object({messages:z.array(Message),learningMs:z.number().nonnegative(),requestCount:z.number().optional()});
export function readTeacherSession(value:unknown):{messages:TeacherMessage[];learningMs:number;requestCount:number} {
 const session=TeacherSession.parse(value);
 return {learningMs:session.learningMs??0,requestCount:session.requestCount??0,messages:session.messages.map(message=>{
  if(typeof message.id!=='string'||!message.role||typeof message.content!=='string')throw new Error('Invalid teacher conversation.');
  const e=message.exercise;
  const exercise=e&&typeof e.question==='string'&&e.options&&typeof e.answer==='number'&&typeof e.explanation==='string'
   ?{question:e.question,options:e.options,answer:e.answer,explanation:e.explanation}:undefined;
  return {id:message.id,role:message.role,content:message.content,exercise,stopped:message.stopped};
 })};
}
export async function teacherOperation(context:TeacherContext, operation:'load'|'clear'|'checkpoint', learningMs?:number) {
 const {data,error} = await supabase.functions.invoke('ai-teacher',{body:{...context,operation,learningMs:learningMs===undefined?undefined:Math.floor(learningMs)}});
 if (error) {
  let message='AI Teacher is unavailable. Your test remains unchanged.';
  if ('context' in error && error.context instanceof Response) {const body=await error.context.json().catch(()=>null); if (typeof body?.error==='string') message=body.error;}
  throw new Error(message);
 }
 if (data?.error) throw new Error(data.error);
 return data;
}
export async function askTeacher(context:TeacherContext, input:{action?:TeacherAction;message?:string}, signal:AbortSignal,
 onEvent:(event:{type:string;text?:string;error?:string;message?:TeacherMessage})=>void) {
 const {data:{session}}=await supabase.auth.getSession();
 if (!session) throw new Error('Sign in to use AI Teacher.');
 const response=await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-teacher`,{method:'POST',signal,
  headers:{'Content-Type':'application/json',Authorization:`Bearer ${session.access_token}`,apikey:import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY},
  body:JSON.stringify({...context,...input,operation:'ask',requestId:crypto.randomUUID()})});
 if (!response.ok) {const body=await response.json().catch(()=>null); throw new Error(body?.error??'AI Teacher could not complete your request.');}
 if (!response.body) throw new Error('AI Teacher returned no response.');
 const reader=response.body.getReader(),decoder=new TextDecoder(); let buffer='',finished=false;
 const parse=(line:string)=>{if (!line.startsWith('data:')) return; const event=JSON.parse(line.slice(5));
  if (event.type==='message') event.message=Message.parse(event.message);
  if (event.type==='done') finished=true; onEvent(event);};
 try {while (true) {const {done,value}=await reader.read(); buffer+=decoder.decode(value,{stream:!done});
   const lines=buffer.split('\n');buffer=lines.pop()??'';for (const line of lines) parse(line);
   if (done) {if (buffer) parse(buffer);break;}}
  if (!finished) throw new Error('The response was interrupted. Your partial explanation is preserved.');
 } finally {reader.releaseLock();}
}

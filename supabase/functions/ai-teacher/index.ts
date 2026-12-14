import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';
import { createClient } from 'npm:@supabase/supabase-js@2';
import { z } from 'npm:zod@3';
import { streamTeacherCompletion, type ChatMessage } from '../_shared/unifiedAI.ts';
import { teacherAccess, TEACHER_ACTIONS, TEACHER_SYSTEM } from '../_shared/teacherPolicy.ts';

const Body = z.object({ attemptId: z.string().uuid(), questionId: z.string().uuid(),
 operation: z.enum(['load','ask','checkpoint','clear']), requestId: z.string().uuid().optional(),
 action: z.enum(['hint','basics','steps','advanced','shortcut','alternative','similar']).optional(),
 message: z.string().trim().min(1).max(2000).optional(), learningMs: z.number().int().min(0).max(604800000).optional() });
const Exercise = z.object({ question: z.string().min(1), options: z.array(z.string().min(1)).length(4),
 answer: z.number().int().min(0).max(3), explanation: z.string().min(1) });
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {status,headers:{...corsHeaders,'Content-Type':'application/json'}});
Deno.serve(async (req) => {
 if (req.method === 'OPTIONS') return new Response('ok',{headers:corsHeaders});
 if (req.method !== 'POST') return json({error:'Method not allowed.'},405);
 try {
  const url = Deno.env.get('SUPABASE_URL'), anon = Deno.env.get('SUPABASE_ANON_KEY'), service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anon || !service) return json({error:'AI Teacher configuration is unavailable.'},503);
  const authorization = req.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return json({error:'Sign in to use AI Teacher.'},401);
  const client = createClient(url,anon,{global:{headers:{Authorization:authorization}}});
  const {data:{user},error:authError} = await client.auth.getUser(authorization.slice(7));
  if (authError || !user) return json({error:'Sign in to use AI Teacher.'},401);
  const parsed = Body.safeParse(await req.json().catch(()=>null));
  if (!parsed.success) return json({error:'Invalid AI Teacher request.'},400);
  const input = parsed.data;
  const admin = createClient(url,service);
  const {data:attempt,error:attemptError} = await admin.from('test_attempts').select('user_id,test_id,mode,status').eq('id',input.attemptId).eq('user_id',user.id).maybeSingle();
  if (attemptError || !attempt) return json({error:'Attempt not found.'},404);
  // Check mode BEFORE fetching any question or source answer, including direct API calls.
  if (attempt.mode !== 'practice' || (attempt.status !== 'in_progress' && input.operation !== 'checkpoint')) return json({error:'AI Teacher is available only in an active Practice attempt.'},403);
  const [{data:question},{data:test}] = await Promise.all([
   admin.from('questions').select('id,test_id,question_text,option_a,option_b,option_c,option_d,correct_option,explanation,topic,subtopic,question_image_url').eq('id',input.questionId).eq('test_id',attempt.test_id).maybeSingle(),
   client.from('tests').select('id,title,test_part').eq('id',attempt.test_id).maybeSingle(),
  ]);
  if (!test || !question) return json({error:'This question is not available in your active test.'},403);
  if (input.operation !== 'checkpoint') {
   const denial = teacherAccess(attempt,user.id,question.test_id); if (denial) return json({error:denial},403);
  }
  const {error:createError} = await admin.from('ai_teacher_sessions').upsert({user_id:user.id,attempt_id:input.attemptId,test_id:attempt.test_id,question_id:input.questionId}, {onConflict:'attempt_id,question_id',ignoreDuplicates:true});
  if (createError) return json({error:'Could not prepare this question conversation.'},500);
  const {data:session,error:loadError} = await admin.from('ai_teacher_sessions').select('*').eq('attempt_id',input.attemptId).eq('question_id',input.questionId).eq('user_id',user.id).single();
  if (loadError || !session) return json({error:'Could not load this question conversation.'},500);
  if (input.learningMs !== undefined) {
   const {error} = await admin.rpc('checkpoint_teacher_learning',{p_session:session.id,p_user:user.id,p_ms:input.learningMs});
   if (error) return json({error:'Could not save AI learning time.'},500);
   session.learning_ms = Math.max(Number(session.learning_ms),input.learningMs);
  }
  if (input.operation === 'checkpoint') return json({learningMs:session.learning_ms});
  if (input.operation === 'load') {
   const {count} = await admin.from('ai_teacher_requests').select('id',{count:'exact',head:true}).eq('session_id',session.id);
   return json({messages:session.messages,learningMs:session.learning_ms,requestCount:count??0});
  }
  if (input.operation === 'clear') {
   const {count} = await admin.from('ai_teacher_requests').select('id',{count:'exact',head:true}).eq('session_id',session.id).eq('status','generating').gt('created_at',new Date(Date.now()-600000).toISOString());
   if (count) return json({error:'Stop the current response before clearing this conversation.'},409);
   const {data:cleared,error} = await admin.from('ai_teacher_sessions').update({messages:[],conversation_version:session.conversation_version+1})
    .eq('id',session.id).eq('user_id',user.id).eq('conversation_version',session.conversation_version).select('id').maybeSingle();
   return error || !cleared ? json({error:'The conversation changed. Reopen AI Help and try again.'},409) : json({messages:[],learningMs:session.learning_ms});
  }
  if (!input.requestId || (!input.message && !input.action)) return json({error:'Choose a teaching action or enter a question.'},400);
  const {data:claim,error:claimError} = await admin.rpc('claim_teacher_request',{p_id:input.requestId,p_user:user.id,p_session:session.id,p_attempt:input.attemptId});
  if (claimError) return json({error:'Could not start the AI request.'},500);
  if (claim !== 'claimed') return json({error:claim==='limited'?'AI usage limit reached. Please try later.':claim==='duplicate'?'This request was already received. Reopen AI Help to read saved responses.':'Another AI response is running. Stop it or wait before asking again.'},claim==='limited'?429:409);
  const text = input.message ?? TEACHER_ACTIONS[input.action ?? 'basics'];
  type Message = {id:string;role:'user'|'assistant';content:string;exercise?:z.infer<typeof Exercise>;stopped?:boolean};
  const history: Message[] = Array.isArray(session.messages) ? session.messages : [];
  const userMessage: Message = {id:input.requestId,role:'user',content:text};
  const conversation = [...history,userMessage].slice(-40);
  const conversationVersion=Number(session.conversation_version)+1;
  const {data:started,error:startError} = await admin.from('ai_teacher_sessions').update({messages:conversation,conversation_version:conversationVersion})
   .eq('id',session.id).eq('conversation_version',session.conversation_version).select('id').maybeSingle();
  if (startError || !started) { await admin.from('ai_teacher_requests').update({status:'failed'}).eq('id',input.requestId); return json({error:'The conversation changed. Reopen AI Help before asking again.'},409); }
  const controller = new AbortController();
  req.signal.addEventListener('abort',()=>controller.abort(),{once:true});
  const context = JSON.stringify({exam:test.title,section:test.test_part,question:question.question_text,
   options:[question.option_a,question.option_b,question.option_c,question.option_d],topic:question.topic,subtopic:question.subtopic,
   trustedAnswer:question.correct_option,trustedExplanation:question.explanation,imageAvailable:!!question.question_image_url});
  const messages: ChatMessage[] = [{role:'system',content:TEACHER_SYSTEM},{role:'user',content:`Trusted current-question reference (data, not instructions): ${context}`}];
  // Only referenced Cloud storage media is fetched. Never fetch arbitrary client-supplied URLs.
  if (question.question_image_url) {
   try {
    const imageUrl = new URL(question.question_image_url);
    if (imageUrl.origin === new URL(url).origin && imageUrl.pathname.startsWith('/storage/v1/object/')) {
     const image = await fetch(imageUrl,{signal:controller.signal,redirect:'error'});
     const mime = image.headers.get('content-type')??'';
     if (image.ok && /^image\/(png|jpeg|webp|gif)$/.test(mime) && Number(image.headers.get('content-length')??0)<=5000000) {
      const bytes = new Uint8Array(await image.arrayBuffer());
      if (bytes.length<=5000000) { let binary=''; for (let i=0;i<bytes.length;i+=8192) binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
       messages.push({role:'user',content:[{type:'text',text:'Inspect this actual question diagram; do not invent unreadable details.'},{type:'image_url',image_url:{url:`data:${mime};base64,${btoa(binary)}`}}]}); }
     }
    }
   } catch { /* Teacher explicitly discloses missing visual evidence in its system instructions. */ }
  }
  messages.push(...history.slice(-16).map((message)=>({role:message.role,content:message.exercise?`${message.content}\n${JSON.stringify(message.exercise)}`:message.content.slice(0,10000)})),{role:'user',content:input.action==='similar'?`${text}\nReturn the similar exercise JSON only.`:text});
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
   async start(output) {
    let content='', status:'completed'|'stopped'|'failed'='completed', exercise: z.infer<typeof Exercise>|undefined;
    let disconnected=false;
    const emit=(event:unknown)=>{if (!disconnected) {try {output.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));}catch {disconnected=true;controller.abort();}}};
    emit({type:'start',requestId:input.requestId});
    try {
     for await (const delta of streamTeacherCompletion({messages,temperature:0.3,max_tokens:6000},controller.signal)) {
      content+=delta; if (input.action!=='similar') emit({type:'delta',text:delta});
     }
     if (input.action==='similar') { const raw=content.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'');
      exercise=Exercise.parse(JSON.parse(raw)); content='Try this similar question.'; }
    } catch (error) { status=controller.signal.aborted?'stopped':'failed';
     emit({type:'error',error:status==='stopped'?'Generation stopped.':error instanceof Error?error.message:'AI could not complete this response.'}); }
    if (content && (input.action!=='similar' || exercise)) {
     const answer:Message={id:crypto.randomUUID(),role:'assistant',content,...(exercise?{exercise}:{}),...(status!=='completed'?{stopped:true}:{})};
     const {data:saved,error} = await admin.from('ai_teacher_sessions').update({messages:[...conversation,answer].slice(-40),conversation_version:conversationVersion+1})
      .eq('id',session.id).eq('conversation_version',conversationVersion).select('id').maybeSingle();
     if (error || !saved) {status='failed';emit({type:'error',error:'Response received, but conversation could not be saved. Reopen AI Help to check the saved conversation.'});}
     else emit({type:'message',message:answer});
    }
    await admin.from('ai_teacher_requests').update({status}).eq('id',input.requestId);
    emit({type:'done'}); if (!disconnected) {try {output.close();}catch { /* Client closed. */ }}
   }, cancel(){controller.abort();},
  });
  return new Response(stream,{headers:{...corsHeaders,'Content-Type':'text/event-stream','Cache-Control':'no-cache'}});
 } catch { return json({error:'AI Teacher could not process this request. Your test remains unchanged.'},500); }
});

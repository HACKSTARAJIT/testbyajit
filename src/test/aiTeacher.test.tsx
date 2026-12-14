import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import { teacherAccess } from '../../supabase/functions/_shared/teacherPolicy';
import { TestEngine } from '@/components/TestEngine';
import { AITeacherDrawer } from '@/components/test-ui/AITeacherDrawer';
import { teacherOperation, askTeacher } from '@/lib/aiTeacher';
vi.mock('@/integrations/supabase/client',()=>({supabase:{from:vi.fn()}}));
vi.mock('@/components/test-ui/TopAccuracyRanking',()=>({TopAccuracyRanking:()=>null}));
vi.mock('@/components/test-ui/RepeatMistakePanel',()=>({RepeatMistakePanel:()=>null}));
vi.mock('@/lib/aiTeacher',async importOriginal=>({...await importOriginal<typeof import('@/lib/aiTeacher')>(),teacherOperation:vi.fn(),askTeacher:vi.fn()}));
const practice={user_id:'owner',test_id:'test',mode:'practice',status:'in_progress'};
afterEach(()=>{cleanup();localStorage.clear();vi.restoreAllMocks();});
describe('AI Teacher server access rules',()=>{
 it('allows the owner of an active Practice attempt for a question in that test',()=>expect(teacherAccess(practice,'owner','test')).toBeNull());
 it('rejects an Exam attempt even for its owner',()=>expect(teacherAccess({...practice,mode:'exam'},'owner','test')).toMatch(/Practice/));
 it('rejects completed Practice attempts',()=>expect(teacherAccess({...practice,status:'completed'},'owner','test')).toMatch(/active/));
 it('rejects another user’s attempt',()=>expect(teacherAccess(practice,'stranger','test')).toBe('Attempt not found.'));
 it('rejects a question from another test',()=>expect(teacherAccess(practice,'owner','other-test')).toMatch(/does not belong/));
 it('rejects nonexistent attempts',()=>expect(teacherAccess(null,'owner','test')).toBe('Attempt not found.'));
});
const questions=[1,2].map(n=>({id:`q${n}`,question_text:`Question content ${n}`,option_a:'Alpha',option_b:'Beta',option_c:'Gamma',option_d:'Delta',correct_option:'A'}));
function engine(mode:'practice'|'exam') {return <MemoryRouter><TestEngine test={{id:'test',title:'Teacher test'}} questions={questions} mode={mode} userId="owner" isPreview saveAttempt={false} autoRecord={false} onExit={vi.fn()}/></MemoryRouter>;}
describe('AI Teacher live test integration',()=>{
 it('excludes background time from learning and saves only active drawer segments',async()=>{
  let now=0;vi.spyOn(performance,'now').mockImplementation(()=>now);
  const visibility=vi.spyOn(document,'visibilityState','get').mockReturnValue('visible');
  Element.prototype.scrollIntoView=vi.fn();
  vi.mocked(teacherOperation).mockImplementation(async()=>({messages:[],learningMs:0,requestCount:0}));
  const props={attemptId:'attempt',questionId:'q1',questionNumber:1,userId:'owner',active:true,ready:async()=>true,onOpenChange:vi.fn()};
  const {rerender}=render(<AITeacherDrawer {...props} open/>);
  await waitFor(()=>expect(screen.getByRole('button',{name:'Give Me a Hint'})).toBeEnabled());
  now=5000;visibility.mockReturnValue('hidden');fireEvent(document,new Event('visibilitychange'));
  expect(screen.getByRole('timer',{name:'AI learning time'})).toHaveTextContent('00:05');
  now=35000;visibility.mockReturnValue('visible');fireEvent(document,new Event('visibilitychange'));
  now=45000;rerender(<AITeacherDrawer {...props} open={false}/>);
  expect(vi.mocked(teacherOperation).mock.calls.some(([,operation,ms])=>operation==='checkpoint'&&ms===15000)).toBe(true);
 });
 it('stops generation explicitly and preserves its partial explanation',async()=>{
  Element.prototype.scrollIntoView=vi.fn();
  vi.mocked(teacherOperation).mockImplementation(async()=>({messages:[],learningMs:0,requestCount:0}));
  vi.mocked(askTeacher).mockImplementation(async(_context,_input,signal,event)=>{
   event({type:'delta',text:'Partial conceptual explanation'});
   await new Promise<void>((_resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('Stopped')),{once:true}));
  });
  render(<AITeacherDrawer open attemptId="attempt" questionId="q1" questionNumber={1} userId="owner" active ready={async()=>true} onOpenChange={vi.fn()}/>);
  await waitFor(()=>expect(screen.getByRole('button',{name:'Give Me a Hint'})).toBeEnabled());
  fireEvent.click(screen.getByRole('button',{name:'Give Me a Hint'}));
  await screen.findByText('Partial conceptual explanation');
  fireEvent.click(screen.getByRole('button',{name:'Stop generation'}));
  await waitFor(()=>expect(screen.queryByRole('button',{name:'Stop generation'})).not.toBeInTheDocument());
  expect(screen.getByText('Partial conceptual explanation')).toBeInTheDocument();
  expect(screen.getByText('Partial response')).toBeInTheDocument();
 });
 it('is unavailable in Exam Mode without changing the countdown',async()=>{
  render(engine('exam'));
  await waitFor(()=>expect(screen.queryByRole('dialog',{name:'Waiting for test session'})).not.toBeInTheDocument());
  expect(screen.queryByRole('button',{name:'AI Help'})).not.toBeInTheDocument();
  expect(screen.getByRole('timer',{name:'Time remaining'})).toBeInTheDocument();
  expect(askTeacher).not.toHaveBeenCalled();
 });
 it('preserves the question, selected answer and marks, separates learning time, and restores question-specific teaching',async()=>{
  let now=0;vi.spyOn(performance,'now').mockImplementation(()=>now);
  window.scrollTo=vi.fn();Element.prototype.scrollIntoView=vi.fn();
  vi.mocked(teacherOperation).mockImplementation(async(context,operation)=>operation==='load'?{messages:context.questionId==='q1'?[{id:'prior',role:'assistant',content:'Saved explanation for first question'}]:[],learningMs:0,requestCount:1}:{learningMs:25000});
  vi.mocked(askTeacher).mockImplementation(async(_context,_input,_signal,event)=>{event({type:'delta',text:'A patient explanation'});event({type:'message',message:{id:'answer',role:'assistant',content:'A patient explanation'}});event({type:'done'});});
  render(engine('practice'));
  await waitFor(()=>expect(screen.queryByRole('dialog',{name:'Waiting for test session'})).not.toBeInTheDocument());
  now=7000;fireEvent.click(screen.getByRole('button',{name:'B Beta'}));
  fireEvent.click(screen.getByRole('button',{name:'Review & Mark'}));
  fireEvent.click(screen.getByRole('button',{name:'AI Help'}));
  const drawer=within(await screen.findByRole('dialog',{name:'AI Teacher'}));
  await drawer.findByText('Saved explanation for first question');
  now=32000;
  fireEvent.click(drawer.getByRole('button',{name:'Explain from Basics'}));
  await drawer.findByText('A patient explanation');
  expect(vi.mocked(askTeacher).mock.calls.at(-1)?.[0].questionId).toBe('q1');
  fireEvent.click(drawer.getByRole('button',{name:'Close AI Help & Return to Test'}));
  await waitFor(()=>expect(screen.queryByRole('dialog',{name:'AI Teacher'})).not.toBeInTheDocument());
  expect(screen.getByRole('timer',{name:'Question time'})).toHaveTextContent('00:07');
  expect(screen.getByRole('button',{name:'B Beta'})).toBeDisabled();
  expect(screen.getByRole('button',{name:'Mark for Review'})).toHaveAttribute('aria-pressed','true');
  expect(vi.mocked(teacherOperation).mock.calls.some(([context,operation,ms])=>context.questionId==='q1'&&operation==='checkpoint'&&ms===25000)).toBe(true);
  now=35000;fireEvent.click(screen.getByRole('button',{name:'Next'}));
  fireEvent.click(screen.getByRole('button',{name:'AI Help'}));
  await waitFor(()=>expect(vi.mocked(teacherOperation).mock.calls.some(([context,operation])=>context.questionId==='q2'&&operation==='load')).toBe(true));
  expect(screen.queryByText('Saved explanation for first question')).not.toBeInTheDocument();
 });
});

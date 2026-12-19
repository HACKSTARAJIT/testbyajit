import { OPTION_KEYS, type QuestionContent } from '@/lib/questionContent';
import { ContentBlockEditor } from './ContentBlockEditor';
export function StructuredQuestionEditor({ value, onChange, testId }: { value: QuestionContent; onChange: (value: QuestionContent) => void; testId?: string }) {
  return <div className="space-y-3"><ContentBlockEditor label="Question" value={value.question} testId={testId} onChange={question => onChange({ ...value, question })} />{OPTION_KEYS.map(k => <ContentBlockEditor key={k} label={`Option ${k}`} value={value.options[k]} testId={testId} onChange={blocks => onChange({ ...value, options: { ...value.options, [k]: blocks } })} />)}<ContentBlockEditor label="Explanation" value={value.explanation} testId={testId} onChange={explanation => onChange({ ...value, explanation })} /></div>;
}

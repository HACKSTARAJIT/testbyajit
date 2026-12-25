# Imperial Jewel test-screen redesign

## Scope and implementation

The shared test palette is mounted only while a test surface or test route is active. PRACTICE WITH AJIT remains the brand. Home, Dashboard, Subjects, Library, mock catalogues and analytics retain the global application palette.

Routes/surfaces covered by the shared presentation layer:
- `/test/:id`: introduction, Practice, Exam, result, selected-attempt Solution Mode, history, loading/error and confirmations.
- `/revise`, `/revise/:testId`, `/mock-auto-test/:reportId`: existing TestEngine presentations.
- `/app-test-mistakes/subject/:subjectId/chapter/:chapterId/test/:testId`: existing PracticeRunner, including start, pause, resume and result screens.
- Active PracticeRunner surfaces on repeated-mistake and mock-mistake practice pages inherit the same palette; their catalogue screens are not redesigned.
- AI Teacher and all test-related portals inherit body-scoped tokens; amethyst is applied locally to teaching controls, not to the entire test page.

Main files: `PremiumTestUI.tsx`, `imperial-jewel.css`, `TestEngine.tsx`, `PracticeRunner.tsx`, `AITeacherDrawer.tsx`, `QuestionTimeIntelligence.tsx`, `SubmitTestDialog.tsx`, `ExitTestDialog.tsx`, `AppLayout.tsx`, `tailwind.config.ts`. Royal navy stylesheet replaced by centralized warm dark HSL tokens. Gold primary; emerald correct/answered; ruby wrong; amber review; copper secondary. Inherited blue/cyan gradients, rings and shadows overridden only in the test scope. Existing Noto Sans Devanagari font retained. Existing sound/answer effects retained.

## Verification

- 81 tests / 15 files passed, including existing timing, AI access, separate learning-time, answer preservation, solution filtering and Exam safety checks plus an exit-confirmation regression test.
- Live browser: a real 30-question paper at 360, 375, 390, 412, 430, 768, 1024, 1366 and 1920px. Both timers and Next visible; no horizontal document overflow. Fixed a 1px mobile overflow by reducing the Questions button spacing.
- Exam selection stayed neutral; Review & Mark and navigator jumping preserved the chosen answer. Exit confirmation cancelled without losing the response.
- Fresh Practice displayed existing correctness feedback. AI Teacher opened in the same page; closing preserved the answer. No paid generation was requested.
- A completed real attempt opened read-only with summary and original solution filters at 390px. The browser blocked all mutation requests during these visual checks, so no existing user history was changed by them.
- Returning to `/tests` removed Imperial Jewel scope and restored the application theme.
- Browser reported no runtime errors. Build OK after final UI changes.
- Screenshots inspected for mobile/desktop Exam and mobile AI Teacher.

## Limits

These checks do not certify physical Android keyboard/safe-area behavior, every image/diagram/math question, real live AI streaming/provider responses, or a new live persisted mistake-practice pause/resume/submission. Those paths retain existing logic and have automated regression coverage where available. Result styling is applied through the shared scope; a new real submission was deliberately not made on the owner's account.

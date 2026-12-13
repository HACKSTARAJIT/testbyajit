# Architecture rules
- Keep answer celebrations event-only in the shared presentation layer, using the engines' existing correctness result; navigation, restored answers and solution views must not replay effects or write records.
- Keep personal task tracking in dedicated tracker tables and routes, using the existing auth client and query cache; isolation prevents accidental changes to exam and study records.
- Enforce tracker task ownership with a composite list/user foreign key and row-level policies; client filters alone do not protect private data.
- Keep CGL timetable tasks separate from personal tasks and legacy generated planner rows; legacy regeneration can delete planner records.
- Store reviewed external results in imported_mock_reports with manual_external provenance and structured manual_details; one score history prevents counting imported question containers as extra mocks.
- Reference existing mistake records in spaced schedules and submit attempts through owner-checked, idempotent transactional RPCs; scheduler mastery must not alter legacy mistake mastery.
- Use configured timezone calendar dates for revision and wake-to-wake preparation dates for overnight timetables; actual Study Time remains the recorded calendar-day total, never estimated task time.
- Scope shared catalog/configuration reads to protected app roles and storage reads to referenced resources; only enabled intro media is anonymous, so unpublished files and private mistake images stay isolated.
- Deliver branding media through the owner-checked branding-url function with short-lived links, not client storage read policies; server checks preserve enabled intro playback without exposing unpublished files.
- Keep Solution Mode filters controlled by the existing test engine over submitted-answer snapshots and original session indices; shared navigation stays read-only and cannot change live test modes.
- Derive App Test Wrong Count only from app_test_wrong_occurrences, written by the test_attempts completion trigger (unique per attempt/question); reviews and mistake practice can never add wrong occurrences.
- Keep the submission confirmation presentational and delegate saving to the existing engine; automatic Exam submission bypasses only the dialog, never persistence.
- Define both application palettes in global HSL tokens and reuse the shared shell and test UI; consistent surfaces must not introduce a second engine or record writes.

- Apply the Royal CBT theme only through the active TestEngine opt-in class and explicitly themed portals; shared result, solution and mistake screens must retain their existing presentation.
- Keep active question milliseconds in the existing attempt snapshot, with a monotonic single-segment clock and serialized cumulative checkpoints; the same state supplies live display and selected-attempt analysis without a second engine.
- Hold a browser session lock per attempt while timing, and cache only cumulative durations (never segment timestamps); this prevents same-browser double counting and excludes time between sessions.
- Keep AI Teacher in the mounted Practice engine, validating owner, active mode and question membership on the server; isolated teacher sessions and native streams reuse the provider registry without exposing Exam answers.
- Pause the existing question clock while the teacher is open and use the same monotonic clock class for separate learning checkpoints; assistance never changes scores, answers or the overall timer.

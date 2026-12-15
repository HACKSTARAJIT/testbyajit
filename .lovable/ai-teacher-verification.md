# AI Teacher verification

## Implemented
- Practice-only, in-place Royal drawer; no navigation or second test engine.
- Native streaming via existing configured provider registry; source question/context loaded server-side after ownership, mode and question/test membership checks.
- Hints, basics, steps, advanced concepts, shortcuts, alternative methods, follow-up chat and interactive similar exercises.
- Private per-attempt/question conversations, request counts, duplicate/rate guards, separate learning milliseconds and versioned conversation writes.
- Existing question clock stops during the drawer; overall Practice stopwatch is unchanged. Clear Chat never deletes answers or timing.
- Markdown/math rendering, explicit Stop, partial responses, Copy, Retry, safe-area composer and browser-back overlay handling. Generated links cannot navigate the user out of the test.

## Verified with real signed-in disposable accounts
- Real published four-question CHEMISTRY paper: basics, Hindi follow-up and similar exercise completed through configured providers.
- Three user/assistant pairs and exercise read back through the UI and server load; version 6, six saved messages.
- Question-solving display stayed 00:01 throughout ~51 seconds of teaching. Completed saved snapshot later recorded Q1 2205ms separately from AI learning 62697ms.
- Answer B and review mark remained after closing, reopening and a fresh browser-session Resume.
- Separate Q2 conversation empty; browser Back closed the drawer at the same URL. Duplicate request returned 409.
- Clear Chat removed only messages; learning time and test answer remained. Submission produced existing Question Time Analysis; completed-attempt teaching returned 403.
- Exam UI had no AI Help; direct Exam, foreign/missing attempt and anonymous requests returned 403/404/401.
- A second real test account could read no rows for the first account's teacher session and direct access returned 404.
- Simulated provider 503 preserved Q2, selected B, review mark and URL, with error/Retry inside the drawer.
- Drawer widths 360,375,390,412,430,927,1920 had no document overflow; mobile and desktop screenshots inspected.
- Full suite: 80 tests passed. Added deterministic background-learning exclusion and explicit Stop/partial-preservation tests.
- Latest preview build: build OK; no runtime errors in central live flow.

## Limitations
- Physical Android keyboard/system-back/safe-area behavior not tested on a device.
- Image/diagram interpretation and every teaching action were not individually exercised live; provider access is restricted to referenced Cloud media, with missing-image disclosure.
- Rate-cap exhaustion and mandatory submission while an overlay is actively generating were not driven live; Practice has no mandatory countdown, and Exam rejects the overlay.
- No unrelated admin publishing, historical preparation/privacy or paid-AI workflows were tested in this request.

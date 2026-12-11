import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { mergeQuestionTimings, QuestionTimingClock, readQuestionTimings, type QuestionTimings } from "@/lib/questionTiming";

export function useQuestionTiming({ sessionId, userId, questionId, enabled, initial, onCheckpoint }: {
  sessionId: string; userId?: string; questionId?: string; enabled: boolean;
  initial?: unknown; onCheckpoint: () => void;
}) {
  const cacheKey = `question-timing:${userId ?? "preview"}:${sessionId}`;
  const clock = useMemo(() => {
    let cached: QuestionTimings = {};
    if (enabled) {
      try { cached = readQuestionTimings(JSON.parse(localStorage.getItem(cacheKey) ?? "null")); } catch { /* Storage can be disabled. */ }
    }
    return new QuestionTimingClock(mergeQuestionTimings(readQuestionTimings(initial), cached));
    // The session identity, not answer changes or navigation, creates the clock.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey]);
  const [lockSession, setLockSession] = useState<string | null>(null);
  const hasLock = lockSession === sessionId;
  const callback = useRef(onCheckpoint);
  callback.current = onCheckpoint;
  const cache = () => {
    const records = clock.checkpoint();
    try { localStorage.setItem(cacheKey, JSON.stringify(records)); } catch { /* Cloud checkpoints remain available. */ }
    return records;
  };
  const cacheRef = useRef(cache);
  cacheRef.current = cache;

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let release: (() => void) | undefined;
    const controller = new AbortController();
    if (navigator.locks) {
      void navigator.locks.request(cacheKey, { signal: controller.signal }, async () => {
        if (disposed) return;
        try { clock.restore(readQuestionTimings(JSON.parse(localStorage.getItem(cacheKey) ?? "null"))); } catch { /* Cloud snapshot remains available. */ }
        setLockSession(sessionId);
        await new Promise<void>((resolve) => { release = resolve; });
      }).catch(() => { /* Unmounted while waiting for another tab. */ });
    } else {
      // Lease fallback for browsers without Web Locks. Ownership is rechecked before every tick.
      const owner = crypto.randomUUID();
      const leaseKey = `${cacheKey}:lease`;
      const claim = () => {
        try {
          const lease = JSON.parse(localStorage.getItem(leaseKey) ?? "null");
          if (!lease || lease.owner === owner || Date.now() - lease.at > 4000) {
            localStorage.setItem(leaseKey, JSON.stringify({ owner, at: Date.now() }));
            setLockSession(sessionId);
          } else { clock.stop(); setLockSession(null); }
        } catch { setLockSession(sessionId); }
      };
      claim();
      const interval = setInterval(claim, 1000);
      release = () => {
        clearInterval(interval);
        try {
          const lease = JSON.parse(localStorage.getItem(leaseKey) ?? "null");
          if (lease?.owner === owner) localStorage.removeItem(leaseKey);
        } catch { /* Disabled storage. */ }
      };
    }
    return () => { disposed = true; clock.stop(); cache(); controller.abort(); release?.(); };
    // Keep ownership until unmount/session change, including the final submission save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheKey, sessionId]);

  useLayoutEffect(() => {
    if (!enabled || !hasLock || !questionId) { clock.stop(); return; }
    if (document.visibilityState === "visible") clock.activate(questionId);
    return () => { clock.stop(); cacheRef.current(); };
  }, [clock, questionId, enabled, hasLock]);

  useEffect(() => {
    if (!enabled || !hasLock) return;
    // A navigation checkpoint includes the question just left and the new visit.
    cacheRef.current();
    callback.current();
  }, [questionId, enabled, hasLock]);

  useEffect(() => {
    if (!enabled || !hasLock) return;
    const checkpoint = () => { cacheRef.current(); callback.current(); };
    const visibility = () => {
      if (document.visibilityState !== "visible") { clock.stop(); checkpoint(); }
      else if (questionId) clock.activate(questionId);
    };
    const pagehide = () => { clock.stop(); checkpoint(); };
    const tick = setInterval(() => clock.notify(), 1000);
    const save = setInterval(checkpoint, 8000);
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", pagehide);
    return () => {
      clearInterval(tick); clearInterval(save);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", pagehide);
    };
  }, [clock, enabled, hasLock, questionId]);

  return { clock, hasLock, snapshot: cache, stop: () => { clock.stop(); return cache(); },
    clearCache: () => { try { localStorage.removeItem(cacheKey); } catch { /* Disabled storage. */ } } };
}
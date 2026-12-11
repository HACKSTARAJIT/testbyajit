import { act, cleanup, fireEvent, render, screen, within, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { TestEngine } from "@/components/TestEngine";
import { QuestionTimeAnalysis } from "@/components/test-ui/QuestionTimeIntelligence";
import { supabase } from "@/integrations/supabase/client";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/components/test-ui/TopAccuracyRanking", () => ({ TopAccuracyRanking: () => null }));
vi.mock("@/components/test-ui/RepeatMistakePanel", () => ({ RepeatMistakePanel: () => null }));
const questions = [1, 2, 3].map((n) => ({ id: `q${n}`, question_text: `Content ${n}`, option_a: "Alpha", option_b: "Beta", option_c: "Gamma", option_d: "Delta", correct_option: "A" }));
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe("question time integration", () => {
  it("uses the same cumulative state for the live Exam timer and final question analysis without feedback leaks", async () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    window.scrollTo = vi.fn();
    render(<MemoryRouter><TestEngine test={{ id: "test", title: "Timed exam" }} questions={questions} mode="exam" isPreview saveAttempt={false} autoRecord={false} onExit={vi.fn()} /></MemoryRouter>);
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "Waiting for test session" })).not.toBeInTheDocument());
    expect(screen.getByRole("timer", { name: "Question time" })).toHaveTextContent("00:00");
    expect(screen.getByRole("timer", { name: "Time remaining" })).toBeInTheDocument();
    now = 30000;
    fireEvent.click(screen.getByRole("button", { name: "A Alpha" }));
    expect(screen.queryByText("Correct!")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    now = 35000;
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    now = 50000;
    fireEvent.click(screen.getByRole("button", { name: "Review & Mark" }));
    expect(screen.getByRole("timer", { name: "Question time" })).toHaveTextContent("00:45");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    now = 52000;
    fireEvent.click(screen.getByRole("button", { name: "Submit Test" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit Test" }));
    const analysis = within(await screen.findByRole("region", { name: "Question Time Analysis" }));
    const q1 = within(analysis.getByText("Q1", { selector: "td" }).closest("tr") as HTMLElement);
    expect(q1.getByText("00:45")).toBeInTheDocument();
    expect(q1.getByText("2")).toBeInTheDocument();
    expect(analysis.getByText("Q3", { selector: "td" }).closest("tr")).toHaveTextContent("00:02");
  });
  it("uses the exact selected attempt for answer filters, missing data and sorting", () => {
    render(<QuestionTimeAnalysis questions={questions} answers={{ q1: "B", q2: "A" }} records={{ q1: { milliseconds: 80000, visits: 2 }, q2: { milliseconds: 0, visits: 1 } }} section="Maths" />);
    fireEvent.click(screen.getByRole("button", { name: "Incorrect" }));
    expect(screen.getAllByRole("row")).toHaveLength(2);
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Q1MathsIncorrect01:202");
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Sort question times" }), { target: { value: "lowest" } });
    expect(screen.getAllByRole("row")[1]).toHaveTextContent("Q2");
    expect(screen.getAllByRole("row")[3]).toHaveTextContent("Unavailable");
  });
  it("checkpoints the final active question into the exact saved attempt before completion", async () => {
    let now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    const writes: Array<{ payload: any; id: string }> = [];
    const chain: any = { insert: vi.fn(() => chain), select: vi.fn(() => chain), single: vi.fn(async () => ({ data: { id: "saved-attempt" }, error: null })),
      update: vi.fn((payload) => ({ eq: async (_key: string, id: string) => { writes.push({ payload, id }); return { error: null }; } })),
      eq: vi.fn(() => chain), order: vi.fn(async () => ({ data: [], error: null })) };
    vi.mocked(supabase.from).mockReturnValue(chain);
    render(<MemoryRouter><TestEngine test={{ id: "test", title: "Save timing" }} questions={questions} mode="practice" userId="user" autoRecord={false} onExit={vi.fn()}
      resume={{ attemptId: "saved-attempt", current_index: 2, answers: {}, marked: {}, question_timings: { q1: { milliseconds: 45000, visits: 1 } } }} /></MemoryRouter>);
    await waitFor(() => expect(writes.length).toBeGreaterThan(0));
    now = 7000;
    fireEvent.click(screen.getByRole("button", { name: "Submit Test" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit Test" }));
    await screen.findByRole("region", { name: "Question Time Analysis" });
    const completed = writes.find((write) => write.payload.status === "completed");
    expect(completed?.id).toBe("saved-attempt");
    expect(completed?.payload.question_timings).toEqual({ q1: { milliseconds: 45000, visits: 1 }, q3: { milliseconds: 7000, visits: 1 } });
    expect(writes[writes.length - 1].payload.status).toBe("completed");
  });
});
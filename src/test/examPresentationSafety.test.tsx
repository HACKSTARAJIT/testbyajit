import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { TestEngine } from "@/components/TestEngine";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/components/test-ui/TopAccuracyRanking", () => ({ TopAccuracyRanking: () => null }));
vi.mock("@/components/test-ui/RepeatMistakePanel", () => ({ RepeatMistakePanel: () => null }));
afterEach(cleanup);
const questions = [{ id: "q1", question_text: "Real rule check", option_a: "First", option_b: "Second", option_c: "Third", option_d: "Fourth", correct_option: "A", explanation: "Saved explanation" }];

describe("Submission and Exam safety", () => {
  it("keeps Exam responses neutral until explicit submission and preserves the saved choice when cancelling", async () => {
    window.scrollTo = vi.fn();
    const onSubmit = vi.fn();
    render(<MemoryRouter><TestEngine test={{ id: "t", title: "Exam safety", duration_minutes: 30 }} questions={questions} mode="exam" userId="test-user" isPreview saveAttempt={false} autoRecord={false} onSubmit={onSubmit} onExit={vi.fn()} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "B Second" }));
    expect(screen.getByRole("button", { name: "B Second" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByText("Saved explanation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Submit Test" }));
    expect(onSubmit).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Continue test" }));
    expect(screen.getByRole("button", { name: "B Second" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Submit Test" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Submit Test" }));
    await screen.findByRole("button", { name: "View Solution" });
    expect(onSubmit).toHaveBeenCalledTimes(0); // Preview intentionally never records.
    fireEvent.click(screen.getByRole("button", { name: "View Solution" }));
    expect(screen.getByText("Saved explanation")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "B. Second. Your answer · Incorrect" })).toBeDisabled();
  });
});
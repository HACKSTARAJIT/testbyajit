import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { TestEngine } from "@/components/TestEngine";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
vi.mock("@/components/test-ui/TopAccuracyRanking", () => ({ TopAccuracyRanking: () => null }));
vi.mock("@/components/test-ui/RepeatMistakePanel", () => ({ RepeatMistakePanel: () => null }));
afterEach(cleanup);

describe("Royal CBT state preservation", () => {
  it("preserves an Exam response and review flag across navigator, reading and focus controls", () => {
    window.scrollTo = vi.fn();
    render(<MemoryRouter><TestEngine test={{ id: "test", title: "CBT", duration_minutes: 30 }}
      questions={[1, 2].map((n) => ({ id: `q${n}`, question_text: `Content ${n}`, option_a: "Alpha", option_b: "Beta", option_c: "Gamma", option_d: "Delta", correct_option: "A" }))}
      mode="exam" isPreview saveAttempt={false} autoRecord={false} onExit={vi.fn()} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "A Alpha" }));
    fireEvent.click(screen.getByRole("button", { name: "Review & Mark" }));
    fireEvent.click(screen.getByRole("button", { name: "Open question navigator" }));
    const nav = within(screen.getByRole("dialog"));
    expect(nav.getByRole("button", { name: "Answered 1" })).toBeInTheDocument();
    expect(nav.getByRole("button", { name: "Review 1" })).toBeInTheDocument();
    fireEvent.click(nav.getByRole("button", { name: "Question 2, unvisited" }));
    fireEvent.click(nav.getByRole("button", { name: "Question 1, answered and marked" }));
    fireEvent.click(nav.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "More test controls" }));
    const tools = within(screen.getByRole("dialog"));
    fireEvent.click(tools.getByRole("button", { name: "Increase question text size" }));
    fireEvent.click(tools.getByRole("button", { name: "Focus Mode" }));
    fireEvent.click(tools.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("button", { name: "A Alpha" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Content 1")).toBeInTheDocument();
    expect(screen.getByText("🚩 Marked for Review")).toBeInTheDocument();
    expect(screen.queryByText("Correct!")).not.toBeInTheDocument();
    expect(screen.queryByText("Incorrect")).not.toBeInTheDocument();
  });
});
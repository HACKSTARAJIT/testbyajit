import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { TestEngine } from "@/components/TestEngine";

vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: vi.fn() } }));
afterEach(cleanup);

describe("Exit confirmation", () => {
  it("leaves a live test only after Exit Test is confirmed and keeps the answer when continuing", () => {
    const onExit = vi.fn();
    render(<MemoryRouter><TestEngine test={{ id: "t", title: "Exit", duration_minutes: 30 }}
      questions={[{ id: "q1", question_text: "Content", option_a: "Alpha", option_b: "Beta", option_c: "Gamma", option_d: "Delta", correct_option: "A" }]}
      mode="exam" isPreview saveAttempt={false} autoRecord={false} onExit={onExit} /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "B Beta" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Exit test" })[0]);
    expect(onExit).not.toHaveBeenCalled();
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Continue Test" }));
    expect(onExit).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "B Beta" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getAllByRole("button", { name: "Exit test" })[0]);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Exit Test" }));
    expect(onExit).toHaveBeenCalledTimes(1);
    expect(document.body).toHaveClass("imperial-jewel");
  });
});

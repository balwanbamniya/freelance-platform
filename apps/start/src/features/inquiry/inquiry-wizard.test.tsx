import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { InquirySuccessPage } from "./inquiry-success-page";
import { type InquirySubmitter, InquiryWizard } from "./inquiry-wizard";
import type { InquiryVerificationProps } from "./turnstile-widget";

function TestVerification({ onToken, resetSignal }: InquiryVerificationProps) {
  useEffect(() => {
    onToken(`test-turnstile-token-${resetSignal}`);
    return () => onToken(undefined);
  }, [onToken, resetSignal]);

  return <p aria-live="polite">Verification complete.</p>;
}

function renderWizard(submitter?: InquirySubmitter) {
  const effectiveSubmitter = submitter ?? vi.fn<InquirySubmitter>().mockResolvedValue(undefined);

  return render(
    <MemoryRouter initialEntries={["/inquiry"]}>
      <Routes>
        <Route
          path="/inquiry"
          element={<InquiryWizard submitter={effectiveSubmitter} Verification={TestVerification} />}
        />
        <Route path="/inquiry/success" Component={InquirySuccessPage} />
      </Routes>
    </MemoryRouter>,
  );
}

async function completeBrief(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole("button", { name: "Web application" }));
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.click(screen.getByRole("button", { name: "User accounts" }));
  await user.click(screen.getByRole("button", { name: "Client dashboard" }));
  await user.click(screen.getByRole("button", { name: "Workflow automation" }));
  await user.click(screen.getByRole("button", { name: "Data migration" }));
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.click(screen.getByRole("button", { name: "Analytics" }));
  await user.click(screen.getByRole("button", { name: "CRM" }));
  await user.click(screen.getByRole("radio", { name: "I need design support" }));
  await user.click(
    screen.getByRole("checkbox", {
      name: "People need to sign in or have different access levels",
    }),
  );
  await user.selectOptions(screen.getByLabelText("Working budget"), "5k-10k");
  await user.selectOptions(screen.getByLabelText("Ideal timeline"), "under-two-weeks");
  await user.click(screen.getByRole("button", { name: "Continue" }));
  await user.type(screen.getByLabelText("Your name"), "Ada Lovelace");
  await user.type(screen.getByLabelText("Email"), "ADA@EXAMPLE.COM");
  await user.type(
    screen.getByLabelText("What would make this project successful?"),
    "A focused dashboard that makes the team’s daily workflow faster.",
  );
  await user.type(screen.getByLabelText("Existing website (optional)"), "https://example.com");
  await user.click(screen.getByRole("button", { name: "Continue" }));
}

describe("inquiry wizard", () => {
  it("associates an initial grouped-field error and moves focus to it", async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "What kind of project is this?" })).toHaveAttribute(
      "aria-describedby",
      "inquiry-projectType-error",
    );
    expect(document.activeElement).toHaveAttribute("id", "inquiry-projectType");
  });

  it("uses project branches, preserves answers when moving back, and explains the deterministic score", async () => {
    const user = userEvent.setup();
    renderWizard();

    await completeBrief(user);

    expect(screen.getByRole("heading", { name: "high complexity" })).toBeInTheDocument();
    expect(
      screen.getByText("Data migration needs discovery and careful validation."),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue to next steps" }));

    expect(
      await screen.findByRole("heading", { name: "Thanks, Ada Lovelace." }),
    ).toBeInTheDocument();
  });

  it("announces validation errors and supports keyboard selection", async () => {
    const user = userEvent.setup();
    renderWizard();

    await user.tab();
    await user.keyboard(" ");
    expect(screen.getByRole("button", { name: "Website" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    await user.click(screen.getByRole("button", { name: "Continue" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one requirement.");
    expect(document.activeElement).toHaveAttribute("id", "inquiry-requirements");
  });

  it("keeps entered answers available after a failed final submission", async () => {
    const user = userEvent.setup();
    const submitter = vi.fn<InquirySubmitter>().mockRejectedValue(new Error("offline"));
    renderWizard(submitter);

    await completeBrief(user);
    await user.click(screen.getByRole("button", { name: "Continue to next steps" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Your answers are still here");
    expect(submitter).toHaveBeenCalledWith(
      expect.objectContaining({ email: "ada@example.com" }),
      "test-turnstile-token-0",
    );
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByDisplayValue("Ada Lovelace")).toBeInTheDocument();
  });
});

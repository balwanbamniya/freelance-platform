import { ThemeProvider } from "@clientflow/ui";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { AppShell } from "../components/app-shell";
import { HomePage } from "../features/home/home-page";
import { InquiryPage } from "../features/inquiry/inquiry-page";
import { InquirySuccessPage } from "../features/inquiry/inquiry-success-page";
import { NotFoundPage } from "../features/not-found/not-found-page";

function renderApp(initialEntry: string) {
  return render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route Component={AppShell}>
            <Route path="start" Component={HomePage} />
            <Route path="inquiry" Component={InquiryPage} />
            <Route path="inquiry/success" Component={InquirySuccessPage} />
            <Route path="*" Component={NotFoundPage} />
          </Route>
        </Routes>
      </MemoryRouter>
    </ThemeProvider>,
  );
}

describe("start application shell", () => {
  it("renders the accessible foundation route", () => {
    renderApp("/start");

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByText("ClientFlow")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "A clear first step for your next project." }),
    ).toBeInTheDocument();
  });

  it("renders the fallback and lets a visitor return home", async () => {
    const user = userEvent.setup();
    renderApp("/synthetic-missing-route");

    expect(screen.getByRole("heading", { name: "This page does not exist" })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Return home" }));
    expect(
      screen.getByRole("heading", { name: "A clear first step for your next project." }),
    ).toBeInTheDocument();
  });
});

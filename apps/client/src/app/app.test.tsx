import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it } from "vitest";
import { AppShell } from "../components/app-shell";
import { HomePage } from "../features/home/home-page";
import { NotFoundPage } from "../features/not-found/not-found-page";

function renderApp(initialEntry: string) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route Component={AppShell}>
          <Route index Component={HomePage} />
          <Route path="*" Component={NotFoundPage} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe("client application shell", () => {
  it("renders the accessible foundation route", () => {
    renderApp("/");

    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(screen.getByText("ClientFlow")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Client app scaffold" })).toBeInTheDocument();
  });

  it("renders the fallback and lets a client return home", async () => {
    const user = userEvent.setup();
    renderApp("/synthetic-missing-route");

    expect(screen.getByRole("heading", { name: "This page does not exist" })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Return home" }));
    expect(screen.getByRole("heading", { name: "Client app scaffold" })).toBeInTheDocument();
  });
});

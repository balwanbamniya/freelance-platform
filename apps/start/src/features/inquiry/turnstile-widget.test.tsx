import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TurnstileWidget } from "./turnstile-widget";

type RenderOptions = {
  action: string;
  appearance: string;
  callback(token: string): void;
  "error-callback"(): void;
  "expired-callback"(): void;
};

afterEach(() => {
  delete window.turnstile;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Turnstile widget", () => {
  it("renders explicitly, reports lifecycle state, resets, and cleans up", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    let options: RenderOptions | undefined;
    const remove = vi.fn();
    const reset = vi.fn();
    window.turnstile = {
      remove,
      render: vi.fn((_container, value) => {
        options = value;
        return "widget-id";
      }),
      reset,
    };
    const onToken = vi.fn();
    const view = render(<TurnstileWidget onToken={onToken} resetSignal={0} />);

    await waitFor(() => expect(window.turnstile?.render).toHaveBeenCalledTimes(1));
    expect(options).toMatchObject({ action: "inquiry_submit", appearance: "interaction-only" });

    act(() => options?.callback("verified-token"));
    expect(onToken).toHaveBeenLastCalledWith("verified-token");
    expect(screen.getByText("Verification complete.")).toBeInTheDocument();

    act(() => options?.["expired-callback"]());
    expect(onToken).toHaveBeenLastCalledWith(undefined);
    expect(screen.getByText(/Verification expired/)).toBeInTheDocument();

    act(() => options?.["error-callback"]());
    expect(screen.getByText(/could not finish/)).toBeInTheDocument();

    view.rerender(<TurnstileWidget onToken={onToken} resetSignal={1} />);
    expect(reset).toHaveBeenCalledWith("widget-id");
    expect(screen.getByText("Verification is ready to run again.")).toBeInTheDocument();

    view.unmount();
    expect(remove).toHaveBeenCalledWith("widget-id");
  });

  it("announces unavailable configuration without producing a token", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "");
    window.turnstile = {
      remove: vi.fn(),
      render: vi.fn(() => "widget-id"),
      reset: vi.fn(),
    };
    const onToken = vi.fn();
    render(<TurnstileWidget onToken={onToken} resetSignal={0} />);

    expect(await screen.findByText(/Verification is unavailable/)).toBeInTheDocument();
    expect(onToken).toHaveBeenCalledWith(undefined);
  });

  it("retries loading the script after a failed attempt", async () => {
    vi.stubEnv("VITE_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    const onToken = vi.fn();
    const first = render(<TurnstileWidget onToken={onToken} resetSignal={0} />);
    const failed = document.getElementById("clientflow-turnstile-script");
    act(() => {
      failed?.dispatchEvent(new Event("error"));
    });
    expect(await screen.findByText(/Verification is unavailable/)).toBeInTheDocument();
    first.unmount();

    render(<TurnstileWidget onToken={onToken} resetSignal={0} />);
    const retried = document.getElementById("clientflow-turnstile-script");
    expect(retried).not.toBeNull();
    expect(retried).not.toBe(failed);
    window.turnstile = { remove: vi.fn(), render: vi.fn(() => "widget-id"), reset: vi.fn() };
    act(() => {
      retried?.dispatchEvent(new Event("load"));
    });
    await waitFor(() => expect(window.turnstile?.render).toHaveBeenCalledTimes(1));
  });
});

import { useEffect, useRef, useState } from "react";

const scriptId = "clientflow-turnstile-script";
const scriptUrl = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileWidgetId = string;

type TurnstileApi = {
  remove(widgetId: TurnstileWidgetId): void;
  render(
    container: HTMLElement,
    options: {
      action: string;
      appearance: "interaction-only";
      callback(token: string): void;
      "error-callback"(): void;
      "expired-callback"(): void;
      "response-field": false;
      sitekey: string;
      size: "flexible";
      theme: "auto" | "dark" | "light";
    },
  ): TurnstileWidgetId;
  reset(widgetId: TurnstileWidgetId): void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export type InquiryVerificationProps = {
  action?: string;
  onToken(token: string | undefined): void;
  resetSignal: number;
  theme?: "auto" | "dark" | "light";
};

function siteKey() {
  const configured = import.meta.env.VITE_TURNSTILE_SITE_KEY?.trim();
  if (!configured) {
    throw new Error("VITE_TURNSTILE_SITE_KEY must be configured");
  }
  return configured;
}

function loadTurnstile() {
  if (window.turnstile) {
    return Promise.resolve();
  }

  return new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(scriptId) as HTMLScriptElement | null;
    const script = existing ?? document.createElement("script");

    const loaded = () =>
      window.turnstile ? resolve() : reject(new Error("Turnstile unavailable"));
    script.addEventListener("load", loaded, { once: true });
    script.addEventListener("error", () => reject(new Error("Turnstile failed to load")), {
      once: true,
    });

    if (!existing) {
      script.async = true;
      script.defer = true;
      script.id = scriptId;
      script.src = scriptUrl;
      document.head.appendChild(script);
    }
  });
}

export function TurnstileWidget({
  action = "inquiry_submit",
  onToken,
  resetSignal,
  theme = "light",
}: InquiryVerificationProps) {
  const container = useRef<HTMLDivElement>(null);
  const widgetId = useRef<TurnstileWidgetId | undefined>(undefined);
  const [status, setStatus] = useState("Verification is loading.");

  useEffect(() => {
    let active = true;

    void loadTurnstile()
      .then(() => {
        if (!active || !container.current || !window.turnstile) {
          return;
        }

        widgetId.current = window.turnstile.render(container.current, {
          action,
          appearance: "interaction-only",
          callback(token) {
            onToken(token);
            setStatus("Verification complete.");
          },
          "error-callback"() {
            onToken(undefined);
            setStatus("Verification could not finish. Please try the check again.");
          },
          "expired-callback"() {
            onToken(undefined);
            setStatus("Verification expired. Please complete the check again.");
          },
          "response-field": false,
          sitekey: siteKey(),
          size: "flexible",
          theme,
        });
      })
      .catch(() => {
        if (active) {
          onToken(undefined);
          setStatus("Verification is unavailable. Please refresh and try again.");
        }
      });

    return () => {
      active = false;
      if (widgetId.current && window.turnstile) {
        window.turnstile.remove(widgetId.current);
      }
      widgetId.current = undefined;
      onToken(undefined);
    };
  }, [action, onToken, theme]);

  useEffect(() => {
    if (resetSignal > 0 && widgetId.current && window.turnstile) {
      window.turnstile.reset(widgetId.current);
      onToken(undefined);
      setStatus("Verification is ready to run again.");
    }
  }, [onToken, resetSignal]);

  return (
    <div className="space-y-2">
      <div ref={container} />
      <p aria-live="polite" className="text-sm text-slate-600">
        {status}
      </p>
    </div>
  );
}

import { Button } from "../components/button";
import { useTheme } from "./theme-provider";

const order = ["light", "dark", "system"] as const;

const labels: Record<(typeof order)[number], string> = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

function ThemeIcon({ resolvedTheme }: { resolvedTheme: "light" | "dark" }) {
  if (resolvedTheme === "dark") {
    return (
      <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 16 16" width="16">
        <path
          d="M13.5 9.5A6 6 0 0 1 6.5 2.5a6 6 0 1 0 7 7Z"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.4"
        />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 16 16" width="16">
      <circle cx="8" cy="8" r="3" stroke="currentColor" strokeWidth="1.4" />
      <path
        d="M8 1.5v1.5M8 13v1.5M2.6 2.6l1.06 1.06M12.34 12.34l1.06 1.06M1.5 8h1.5M13 8h1.5M2.6 13.4l1.06-1.06M12.34 3.66l1.06-1.06"
        stroke="currentColor"
        strokeLinecap="round"
        strokeWidth="1.4"
      />
    </svg>
  );
}

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();

  function cycle() {
    const next = order[(order.indexOf(theme) + 1) % order.length] ?? "system";
    setTheme(next);
  }

  return (
    <Button
      aria-label={`Theme: ${labels[theme]}. Activate to switch.`}
      onClick={cycle}
      size="icon"
      title={`Theme: ${labels[theme]}`}
      variant="ghost"
    >
      <ThemeIcon resolvedTheme={resolvedTheme} />
    </Button>
  );
}

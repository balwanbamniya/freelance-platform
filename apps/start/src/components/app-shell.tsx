import { Logo, ThemeToggle } from "@clientflow/ui";
import { Link, Outlet } from "react-router";

export function AppShell() {
  return (
    <div className="min-h-screen bg-background">
      <a
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:left-4 focus-visible:top-4 focus-visible:z-50 focus-visible:rounded-md focus-visible:bg-primary focus-visible:px-4 focus-visible:py-2 focus-visible:text-sm focus-visible:font-medium focus-visible:text-primary-foreground"
        href="#main"
      >
        Skip to content
      </a>
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex w-full max-w-2xl items-center justify-between px-4 py-4 sm:px-6">
          <Link aria-label="ClientFlow start page" to="/start">
            <Logo />
          </Link>
          <div className="flex items-center gap-4">
            <nav aria-label="Primary">
              <Link
                className="text-sm font-medium text-foreground underline-offset-4 hover:underline"
                to="/inquiry"
              >
                Start a project
              </Link>
            </nav>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-2xl px-4 pb-16 sm:px-6" id="main">
        <Outlet />
      </main>
    </div>
  );
}

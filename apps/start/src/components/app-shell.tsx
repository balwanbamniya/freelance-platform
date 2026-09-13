import { Logo } from "@clientflow/ui";
import { Link, Outlet } from "react-router";

export function AppShell() {
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-4xl items-center justify-between px-4 py-4 sm:px-6">
          <Link aria-label="ClientFlow start page" to="/start">
            <Logo />
          </Link>
          <Link
            className="text-sm font-medium text-slate-700 underline-offset-4 hover:underline"
            to="/inquiry"
          >
            Start a project
          </Link>
        </div>
      </header>
      <main className="mx-auto w-full max-w-4xl px-4 pb-12 sm:px-6">
        <Outlet />
      </main>
    </div>
  );
}

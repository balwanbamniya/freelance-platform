import { Logo, ThemeToggle } from "@clientflow/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Link, Outlet, useLocation } from "react-router";
import { useSession } from "../features/auth/auth-query";
import { MainNav } from "./main-nav";

export function AppShell() {
  const session = useSession();
  const queryClient = useQueryClient();
  const previousIdentity = useRef<string | null>(null);
  const location = useLocation();
  const isAdmin = location.pathname.startsWith("/admin");

  useEffect(() => {
    const nextIdentity = session.data?.authenticated ? session.data.user.id : null;
    if (previousIdentity.current !== null && previousIdentity.current !== nextIdentity) {
      queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
    }
    previousIdentity.current = nextIdentity;
  }, [queryClient, session.data]);

  return (
    <>
      <a className="skip-link" href="#main">
        Skip to content
      </a>
      <header className="app-header">
        <Link to="/">
          <Logo />
        </Link>
        <div className="flex items-center gap-4">
          <MainNav />
          <ThemeToggle />
        </div>
      </header>
      <main className={isAdmin ? "content-wide" : "content-narrow"} id="main">
        <Outlet />
      </main>
    </>
  );
}

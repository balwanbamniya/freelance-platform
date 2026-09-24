import { Logo } from "@clientflow/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Outlet } from "react-router";
import { useSession } from "../features/auth/auth-query";

export function AppShell() {
  const session = useSession();
  const queryClient = useQueryClient();
  const previousIdentity = useRef<string | null>(null);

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
      <main id="main">
        <header>
          <Logo />
        </header>
        <Outlet />
      </main>
    </>
  );
}

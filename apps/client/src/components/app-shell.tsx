import { Logo } from "@clientflow/ui";
import { Outlet } from "react-router";

export function AppShell() {
  return (
    <main>
      <header>
        <Logo />
      </header>
      <Outlet />
    </main>
  );
}

import { createBrowserRouter } from "react-router";
import { AppShell } from "../components/app-shell";
import { AccountPage } from "../features/auth/account-page";
import { LoginPage } from "../features/auth/login-page";
import { VerifyPage } from "../features/auth/verify-page";
import { HomePage } from "../features/home/home-page";
import { AdminPage } from "../features/leads/admin-page";
import { LeadDetailPage } from "../features/leads/lead-detail-page";
import { LeadListPage } from "../features/leads/lead-list-page";
import { NotFoundPage } from "../features/not-found/not-found-page";

export const router = createBrowserRouter([
  {
    Component: AppShell,
    children: [
      {
        index: true,
        Component: HomePage,
      },
      {
        path: "login",
        Component: LoginPage,
      },
      { path: "account", Component: AccountPage },
      {
        path: "auth/verify",
        Component: VerifyPage,
      },
      { path: "admin", Component: AdminPage },
      { path: "admin/leads", Component: LeadListPage },
      { path: "admin/leads/:leadId", Component: LeadDetailPage },
      {
        path: "*",
        Component: NotFoundPage,
      },
    ],
  },
]);

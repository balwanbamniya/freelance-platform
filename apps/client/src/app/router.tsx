import { createBrowserRouter } from "react-router";
import { AppShell } from "../components/app-shell";
import { AccountPage } from "../features/auth/account-page";
import { LoginPage } from "../features/auth/login-page";
import { VerifyPage } from "../features/auth/verify-page";
import { ProjectFilesPage } from "../features/files/project-files";
import { HomePage } from "../features/home/home-page";
import { AdminPage } from "../features/leads/admin-page";
import { LeadDetailPage } from "../features/leads/lead-detail-page";
import { LeadListPage } from "../features/leads/lead-list-page";
import { NotFoundPage } from "../features/not-found/not-found-page";
import { NotificationPage } from "../features/notifications/notification-page";
import {
  OwnerClientDetailPage,
  OwnerClientsPage,
  OwnerProjectDetailPage,
  OwnerProjectsPage,
} from "../features/operations/owner-pages";
import {
  DashboardPage,
  ProjectActivityPage,
  ProjectFeedbackPage,
  ProjectListPage,
  ProjectMilestonesPage,
  ProjectOverviewPage,
} from "../features/projects/project-pages";
import { ProposalDetailPage, ProposalListPage } from "../features/proposals/proposal-pages";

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
      { path: "admin/proposals", Component: ProposalListPage },
      { path: "admin/proposals/:proposalId", Component: ProposalDetailPage },
      { path: "admin/notifications", Component: NotificationPage },
      { path: "admin/clients", Component: OwnerClientsPage },
      { path: "admin/clients/:clientId", Component: OwnerClientDetailPage },
      { path: "admin/projects", Component: OwnerProjectsPage },
      { path: "admin/projects/:projectId", Component: OwnerProjectDetailPage },
      { path: "dashboard", Component: DashboardPage },
      { path: "projects", Component: ProjectListPage },
      { path: "projects/:projectId", Component: ProjectOverviewPage },
      { path: "projects/:projectId/overview", Component: ProjectOverviewPage },
      { path: "projects/:projectId/milestones", Component: ProjectMilestonesPage },
      { path: "projects/:projectId/files", Component: ProjectFilesPage },
      { path: "projects/:projectId/feedback", Component: ProjectFeedbackPage },
      { path: "projects/:projectId/activity", Component: ProjectActivityPage },
      {
        path: "*",
        Component: NotFoundPage,
      },
    ],
  },
]);

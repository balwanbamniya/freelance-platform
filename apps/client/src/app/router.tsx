import { createBrowserRouter } from "react-router";
import { AppShell } from "../components/app-shell";
import { NotFoundPage } from "../features/not-found/not-found-page";

export const router = createBrowserRouter([
  {
    Component: AppShell,
    HydrateFallback: () => <p role="status">Loading page…</p>,
    children: [
      {
        index: true,
        lazy: async () => ({ Component: (await import("../features/home/home-page")).HomePage }),
      },
      {
        path: "login",
        lazy: async () => ({ Component: (await import("../features/auth/login-page")).LoginPage }),
      },
      {
        path: "account",
        lazy: async () => ({
          Component: (await import("../features/auth/account-page")).AccountPage,
        }),
      },
      {
        path: "auth/verify",
        lazy: async () => ({
          Component: (await import("../features/auth/verify-page")).VerifyPage,
        }),
      },
      {
        path: "admin",
        lazy: async () => ({ Component: (await import("../features/leads/admin-page")).AdminPage }),
      },
      {
        path: "admin/leads",
        lazy: async () => ({
          Component: (await import("../features/leads/lead-list-page")).LeadListPage,
        }),
      },
      {
        path: "admin/leads/:leadId",
        lazy: async () => ({
          Component: (await import("../features/leads/lead-detail-page")).LeadDetailPage,
        }),
      },
      {
        path: "admin/proposals",
        lazy: async () => ({
          Component: (await import("../features/proposals/proposal-pages")).ProposalListPage,
        }),
      },
      {
        path: "admin/proposals/:proposalId",
        lazy: async () => ({
          Component: (await import("../features/proposals/proposal-pages")).ProposalDetailPage,
        }),
      },
      {
        path: "admin/notifications",
        lazy: async () => ({
          Component: (await import("../features/notifications/notification-page")).NotificationPage,
        }),
      },
      {
        path: "admin/clients",
        lazy: async () => ({
          Component: (await import("../features/operations/owner-pages")).OwnerClientsPage,
        }),
      },
      {
        path: "admin/clients/:clientId",
        lazy: async () => ({
          Component: (await import("../features/operations/owner-pages")).OwnerClientDetailPage,
        }),
      },
      {
        path: "admin/projects",
        lazy: async () => ({
          Component: (await import("../features/operations/owner-pages")).OwnerProjectsPage,
        }),
      },
      {
        path: "admin/projects/:projectId",
        lazy: async () => ({
          Component: (await import("../features/operations/owner-pages")).OwnerProjectDetailPage,
        }),
      },
      {
        path: "dashboard",
        lazy: async () => ({
          Component: (await import("../features/projects/project-pages")).DashboardPage,
        }),
      },
      {
        path: "projects",
        lazy: async () => ({
          Component: (await import("../features/projects/project-pages")).ProjectListPage,
        }),
      },
      {
        path: "projects/:projectId",
        lazy: async () => ({
          Component: (await import("../features/projects/project-pages")).ProjectOverviewPage,
        }),
      },
      {
        path: "projects/:projectId/overview",
        lazy: async () => ({
          Component: (await import("../features/projects/project-pages")).ProjectOverviewPage,
        }),
      },
      {
        path: "projects/:projectId/milestones",
        lazy: async () => ({
          Component: (await import("../features/projects/project-pages")).ProjectMilestonesPage,
        }),
      },
      {
        path: "projects/:projectId/files",
        lazy: async () => ({
          Component: (await import("../features/files/project-files")).ProjectFilesPage,
        }),
      },
      {
        path: "projects/:projectId/feedback",
        lazy: async () => ({
          Component: (await import("../features/projects/project-pages")).ProjectFeedbackPage,
        }),
      },
      {
        path: "projects/:projectId/activity",
        lazy: async () => ({
          Component: (await import("../features/projects/project-pages")).ProjectActivityPage,
        }),
      },
      {
        path: "*",
        Component: NotFoundPage,
      },
    ],
  },
]);

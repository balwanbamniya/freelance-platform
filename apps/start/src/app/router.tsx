import { createBrowserRouter, Navigate } from "react-router";
import { AppShell } from "../components/app-shell";
import { NotFoundPage } from "../features/not-found/not-found-page";

export const router = createBrowserRouter([
  {
    Component: AppShell,
    HydrateFallback: () => <p role="status">Loading page…</p>,
    children: [
      {
        path: "proposal/:token",
        lazy: async () => ({
          Component: (await import("../features/proposal/proposal-page")).ProposalPage,
        }),
      },
      {
        index: true,
        element: <Navigate replace to="/start" />,
      },
      {
        path: "start",
        lazy: async () => ({ Component: (await import("../features/home/home-page")).HomePage }),
      },
      ...(import.meta.env.VITE_DEMO_MODE === "true"
        ? [
            {
              path: "demo",
              lazy: async () => ({
                Component: (await import("../features/demo/demo-page")).DemoPage,
              }),
            },
          ]
        : []),
      {
        path: "inquiry",
        lazy: async () => ({
          Component: (await import("../features/inquiry/inquiry-page")).InquiryPage,
        }),
      },
      {
        path: "inquiry/success",
        lazy: async () => ({
          Component: (await import("../features/inquiry/inquiry-success-page")).InquirySuccessPage,
        }),
      },
      {
        path: "*",
        Component: NotFoundPage,
      },
    ],
  },
]);

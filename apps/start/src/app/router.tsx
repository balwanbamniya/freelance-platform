import { createBrowserRouter, Navigate } from "react-router";
import { AppShell } from "../components/app-shell";
import { DemoPage } from "../features/demo/demo-page";
import { HomePage } from "../features/home/home-page";
import { InquiryPage } from "../features/inquiry/inquiry-page";
import { InquirySuccessPage } from "../features/inquiry/inquiry-success-page";
import { NotFoundPage } from "../features/not-found/not-found-page";
import { ProposalPage } from "../features/proposal/proposal-page";

export const router = createBrowserRouter([
  {
    Component: AppShell,
    children: [
      {
        path: "proposal/:token",
        Component: ProposalPage,
      },
      {
        index: true,
        element: <Navigate replace to="/start" />,
      },
      {
        path: "start",
        Component: HomePage,
      },
      ...(import.meta.env.VITE_DEMO_MODE === "true" ? [{ path: "demo", Component: DemoPage }] : []),
      {
        path: "inquiry",
        Component: InquiryPage,
      },
      {
        path: "inquiry/success",
        Component: InquirySuccessPage,
      },
      {
        path: "*",
        Component: NotFoundPage,
      },
    ],
  },
]);

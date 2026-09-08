import { createBrowserRouter } from "react-router";
import { AppShell } from "../components/app-shell";
import { HomePage } from "../features/home/home-page";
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
        path: "*",
        Component: NotFoundPage,
      },
    ],
  },
]);

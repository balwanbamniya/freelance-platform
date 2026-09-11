import { createBrowserRouter } from "react-router";
import { AppShell } from "../components/app-shell";
import { LoginPage } from "../features/auth/login-page";
import { VerifyPage } from "../features/auth/verify-page";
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
        path: "login",
        Component: LoginPage,
      },
      {
        path: "auth/verify",
        Component: VerifyPage,
      },
      {
        path: "*",
        Component: NotFoundPage,
      },
    ],
  },
]);

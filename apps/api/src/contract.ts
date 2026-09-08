import { hc } from "hono/client";
import type { AppType } from "./index";

export type { AppType } from "./index";

export type ApiClient = ReturnType<typeof hc<AppType>>;

export const createApiClient = (...args: Parameters<typeof hc>): ApiClient => hc<AppType>(...args);

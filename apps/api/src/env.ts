/// <reference path="../worker-configuration.d.ts" />

import type { Principal } from "@clientflow/auth";
import type { SessionDto } from "./services/auth.service";

export type RequestContextVariables = {
  principal?: Principal;
  requestId: string;
  requestStartedAt: number;
  session?: SessionDto;
};

export type AppEnv = {
  Bindings: Cloudflare.Env;
  Variables: RequestContextVariables;
};

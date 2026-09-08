/// <reference path="../worker-configuration.d.ts" />

export type RequestContextVariables = {
  requestId: string;
  requestStartedAt: number;
};

export type AppEnv = {
  Bindings: Cloudflare.Env;
  Variables: RequestContextVariables;
};

import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { seedLocalPhase2 } from "./local-phase2.ts";

const apiDirectory = resolve(import.meta.dirname, "../../../apps/api");
const developmentVariables = resolve(apiDirectory, ".dev.vars");
if (!existsSync(developmentVariables)) {
  copyFileSync(resolve(apiDirectory, ".dev.vars.example"), developmentVariables);
}
seedLocalPhase2();

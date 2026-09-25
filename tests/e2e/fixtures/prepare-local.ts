import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { seedLocal } from "./local-seed.ts";

const apiDirectory = resolve(import.meta.dirname, "../../../apps/api");
const developmentVariables = resolve(apiDirectory, ".dev.vars");
if (!existsSync(developmentVariables)) {
  copyFileSync(resolve(apiDirectory, ".dev.vars.example"), developmentVariables);
}
seedLocal();

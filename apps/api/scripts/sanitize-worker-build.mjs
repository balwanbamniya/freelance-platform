import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const apiDirectory = resolve(fileURLToPath(new URL("..", import.meta.url)));

// The Cloudflare Vite plugin copies local development secrets for `vite preview`.
// Deployment artifacts must never retain that convenience file.
rmSync(resolve(apiDirectory, "dist/clientflow_api/.dev.vars"), { force: true });

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "Circular imports make package ownership and task ordering ambiguous.",
      from: {},
      to: { circular: true }
    },
    {
      name: "no-undeclared-dependencies",
      severity: "error",
      comment: "Every external dependency must be declared by the package that imports it.",
      from: {},
      to: { dependencyTypes: ["npm-no-pkg", "npm-unknown"] }
    },
    {
      name: "no-unresolved-imports",
      severity: "error",
      comment: "Imports must resolve through a package export or a local module.",
      from: {},
      to: { couldNotResolve: true }
    },
    {
      name: "no-start-to-other-apps",
      severity: "error",
      from: { path: "^apps/start/" },
      to: { path: "^apps/client/" }
    },
    {
      name: "no-client-to-other-apps",
      severity: "error",
      from: { path: "^apps/client/" },
      to: { path: "^apps/start/" }
    },
    {
      name: "no-frontend-api-implementation",
      severity: "error",
      comment: "Frontends may consume only the explicit API contract entry point.",
      from: { path: "^apps/(start|client)/" },
      to: {
        path: "^apps/api/",
        pathNot: "^apps/api/src/contract\\.ts$"
      }
    },
    {
      name: "contract-has-no-server-runtime-dependencies",
      severity: "error",
      comment: "The browser-safe contract may reference server types but cannot import server runtime code or bindings.",
      from: { path: "^apps/api/src/contract\\.ts$" },
      to: {
        path: "^(apps/api/|packages/db/|node_modules/(wrangler|@cloudflare/)|cloudflare:workers)",
        pathNot: "^apps/api/src/contract\\.ts$",
        dependencyTypesNot: ["type-only"]
      }
    },
    {
      name: "no-api-to-frontends",
      severity: "error",
      from: { path: "^apps/api/" },
      to: { path: "^apps/(start|client)/" }
    },
    {
      name: "no-shared-package-to-app",
      severity: "error",
      comment: "Shared packages cannot depend on application implementation details.",
      from: { path: "^packages/" },
      to: { path: "^apps/" }
    },
    {
      name: "types-has-no-canonical-contract-dependencies",
      severity: "error",
      comment: "The types package is reserved for types with no canonical schema, ORM, RPC, or auth owner.",
      from: { path: "^packages/types/" },
      to: {
        path: "^(apps/api/|packages/(auth|db|validators)/|node_modules/(drizzle-orm|hono|zod)/)"
      }
    },
    {
      name: "no-frontend-server-runtime",
      severity: "error",
      comment: "Browser applications must use API contracts rather than server or storage runtime code.",
      from: { path: "^apps/(start|client)/" },
      to: {
        path: "^(packages/db/|node_modules/(wrangler|@cloudflare/)|cloudflare:workers)"
      }
    },
    {
      name: "portable-validators",
      severity: "error",
      comment: "Shared validators must remain portable across browser and Worker runtimes.",
      from: { path: "^packages/validators/" },
      to: {
        path: "^(apps/|packages/db/|node_modules/(wrangler|@cloudflare/)|cloudflare:workers)"
      }
    }
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: "(^|/)(dist|coverage|node_modules|\\.turbo|\\.wrangler)/",
    includeOnly: "^(apps|packages)/",
    tsConfig: { fileName: "tsconfig.base.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["types", "import", "default"]
    },
    reporterOptions: {
      dot: { collapsePattern: "node_modules/[^/]+" }
    }
  }
};

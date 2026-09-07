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
      to: { path: "^apps/(client|api)/" }
    },
    {
      name: "no-client-to-other-apps",
      severity: "error",
      from: { path: "^apps/client/" },
      to: { path: "^apps/(start|api)/" }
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
      name: "no-frontend-server-runtime",
      severity: "error",
      comment: "Browser applications must use API contracts rather than server or storage runtime code.",
      from: { path: "^apps/(start|client)/" },
      to: {
        path: "^(apps/api/|packages/db/|node_modules/(wrangler|@cloudflare/)|cloudflare:workers)"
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

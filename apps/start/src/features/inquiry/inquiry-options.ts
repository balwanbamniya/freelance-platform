import {
  type InquiryRequirement,
  type integrationOptions,
  type ProjectType,
  requirementsForProjectType,
} from "@clientflow/validators";

export const projectTypeLabels: Record<ProjectType, { description: string; label: string }> = {
  website: {
    label: "Website",
    description: "A marketing site, content platform, or refresh.",
  },
  "web-application": {
    label: "Web application",
    description: "A logged-in product, dashboard, or workflow tool.",
  },
  ecommerce: {
    label: "E-commerce",
    description: "A focused shopping or subscription experience.",
  },
  "brand-refresh": {
    label: "Brand refresh",
    description: "Visual identity and design-system foundations.",
  },
  other: {
    label: "Something else",
    description: "A discovery or technical consulting engagement.",
  },
};

export const requirementLabels: Record<InquiryRequirement, string> = {
  "marketing-site": "Marketing pages",
  cms: "Content management",
  "seo-foundations": "SEO foundations",
  "user-accounts": "User accounts",
  "client-dashboard": "Client dashboard",
  "workflow-automation": "Workflow automation",
  "data-migration": "Data migration",
  "product-catalog": "Product catalogue",
  "shopping-cart": "Shopping cart",
  subscriptions: "Subscriptions",
  "brand-strategy": "Brand strategy",
  "visual-identity": "Visual identity",
  "design-system": "Design system",
  "discovery-workshop": "Discovery workshop",
  "technical-consulting": "Technical consulting",
};

export const integrationLabels: Record<(typeof integrationOptions)[number], string> = {
  analytics: "Analytics",
  cms: "CMS",
  crm: "CRM",
  calendar: "Calendar",
  "email-marketing": "Email marketing",
  "payments-provider": "Payment provider",
  "third-party-api": "Other API",
};

export function requirementsFor(projectType: ProjectType) {
  return requirementsForProjectType(projectType);
}

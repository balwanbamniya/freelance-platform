import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Avatar, Badge, Button, EmptyState, Input, Logo, Progress, Textarea } from "./index";

describe("shared UI primitives", () => {
  it("renders semantic controls with accessible labels", () => {
    const markup = renderToStaticMarkup(
      <>
        <Button disabled>Save</Button>
        <Input aria-label="Project name" />
        <Textarea aria-label="Project description" />
        <Progress label="Application progress" max={4} value={2} />
      </>,
    );

    expect(markup).toContain("<button");
    expect(markup).toContain("disabled");
    expect(markup).toContain('aria-label="Project name"');
    expect(markup).toContain('aria-label="Project description"');
    expect(markup).toContain("<progress");
    expect(markup).toContain("Application progress");
  });

  it("provides accessible presentation for display primitives", () => {
    const markup = renderToStaticMarkup(
      <>
        <Badge variant="success">Active</Badge>
        <Avatar alt="Ada Lovelace" />
        <EmptyState description="Create one to begin." title="No projects" />
        <Logo />
      </>,
    );

    expect(markup).toContain("Active");
    expect(markup).toContain('role="img"');
    expect(markup).toContain('aria-label="Ada Lovelace"');
    expect(markup).toContain("<section");
    expect(markup).toContain("No projects");
    expect(markup).toContain("ClientFlow");
  });
});

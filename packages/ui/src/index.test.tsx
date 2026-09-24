import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Checkbox,
  EmptyState,
  Input,
  Label,
  Logo,
  Progress,
  Radio,
  Separator,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "./index";

describe("shared UI primitives", () => {
  it("renders semantic controls with accessible labels", () => {
    const markup = renderToStaticMarkup(
      <>
        <Button disabled>Save</Button>
        <Input aria-label="Project name" />
        <Textarea aria-label="Project description" />
        <Progress label="Application progress" max={4} value={2} />
        <Label htmlFor="project-name">Project name</Label>
      </>,
    );

    expect(markup).toContain("<button");
    expect(markup).toContain("disabled");
    expect(markup).toContain('aria-label="Project name"');
    expect(markup).toContain('aria-label="Project description"');
    expect(markup).toContain("<progress");
    expect(markup).toContain("Application progress");
    expect(markup).toContain('for="project-name"');
  });

  it("renders native checkbox and radio inputs with a checked state", () => {
    const markup = renderToStaticMarkup(
      <>
        <Checkbox aria-label="Requires authentication" checked readOnly />
        <Radio aria-label="Design ready" checked name="design" readOnly />
      </>,
    );

    expect(markup).toContain('type="checkbox"');
    expect(markup).toContain('type="radio"');
    expect(markup).toContain('aria-label="Requires authentication"');
    expect(markup).toContain('aria-label="Design ready"');
    expect(markup).toContain('checked=""');
  });

  it("provides accessible presentation for display primitives", () => {
    const markup = renderToStaticMarkup(
      <>
        <Badge variant="success">Active</Badge>
        <Avatar alt="Ada Lovelace" />
        <EmptyState description="Create one to begin." title="No projects" />
        <Logo />
        <Separator />
      </>,
    );

    expect(markup).toContain("Active");
    expect(markup).toContain('role="img"');
    expect(markup).toContain('aria-label="Ada Lovelace"');
    expect(markup).toContain("<section");
    expect(markup).toContain("No projects");
    expect(markup).toContain("ClientFlow");
    expect(markup).toContain('role="none"');
  });

  it("renders a card with its composition helpers", () => {
    const markup = renderToStaticMarkup(
      <Card>
        <CardHeader>
          <CardTitle>Milestone</CardTitle>
        </CardHeader>
        <CardContent>Ready for review.</CardContent>
      </Card>,
    );

    expect(markup).toContain("Milestone");
    expect(markup).toContain("Ready for review.");
  });

  it("renders a semantic table with scoped column headers", () => {
    const markup = renderToStaticMarkup(
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell>Ada Lovelace</TableCell>
            <TableCell>Active</TableCell>
          </TableRow>
        </TableBody>
      </Table>,
    );

    expect(markup).toContain("<table");
    expect(markup).toContain('scope="col"');
    expect(markup).toContain("Ada Lovelace");
  });
});

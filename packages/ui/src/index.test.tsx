import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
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
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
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
          <CardDescription>Discovery</CardDescription>
        </CardHeader>
        <CardContent>Ready for review.</CardContent>
        <CardFooter>
          <Button>Approve</Button>
        </CardFooter>
      </Card>,
    );

    expect(markup).toContain("Milestone");
    expect(markup).toContain("Discovery");
    expect(markup).toContain("Ready for review.");
    expect(markup).toContain("Approve");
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

  it("renders tabs with an accessible tablist and the active panel", () => {
    const markup = renderToStaticMarkup(
      <Tabs defaultValue="milestones">
        <TabsList aria-label="Project sections">
          <TabsTrigger value="milestones">Milestones</TabsTrigger>
          <TabsTrigger value="files">Files</TabsTrigger>
        </TabsList>
        <TabsContent value="milestones">Milestone content</TabsContent>
        <TabsContent value="files">Files content</TabsContent>
      </Tabs>,
    );

    expect(markup).toContain('role="tablist"');
    expect(markup).toContain("Milestones");
    expect(markup).toContain("Milestone content");
  });

  it("wires an alert dialog trigger with dialog semantics", () => {
    // AlertDialogContent portals to document.body, which does not exist during
    // static server rendering, so only the trigger's markup is asserted here.
    const markup = renderToStaticMarkup(
      <AlertDialog defaultOpen>
        <AlertDialogTrigger>Delete</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Delete this item?</AlertDialogTitle>
          <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction>Confirm</AlertDialogAction>
        </AlertDialogContent>
      </AlertDialog>,
    );

    expect(markup).toContain("Delete");
    expect(markup).toContain('aria-haspopup="dialog"');
    expect(markup).toContain('data-state="open"');
  });
});

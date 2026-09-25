import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <section className="max-w-xl space-y-4 py-14">
      <h1 className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
        This page does not exist
      </h1>
      <p className="text-lg leading-8 text-muted-foreground">
        Check the address or return to the ClientFlow start page.
      </p>
      <Link
        className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        to="/start"
      >
        Return home
      </Link>
    </section>
  );
}

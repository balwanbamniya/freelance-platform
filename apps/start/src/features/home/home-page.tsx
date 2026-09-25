import { Link } from "react-router";

export function HomePage() {
  return (
    <section className="max-w-xl space-y-6 py-14" aria-labelledby="start-title">
      <h1
        className="font-serif text-4xl font-semibold tracking-tight text-foreground sm:text-5xl"
        id="start-title"
      >
        A clear first step for your next project.
      </h1>
      <p className="text-lg leading-8 text-muted-foreground">
        Share a concise brief and receive transparent planning guidance before we discuss the work
        in detail.
      </p>
      <Link
        className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        to="/inquiry"
      >
        Start your brief
      </Link>
      <p className="text-sm text-muted-foreground">
        No account is required. It takes around five minutes.
      </p>
    </section>
  );
}

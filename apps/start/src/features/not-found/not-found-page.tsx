import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <section className="max-w-2xl space-y-4 py-10">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
        Page not found
      </p>
      <h1 className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl">
        This page does not exist
      </h1>
      <p className="text-lg leading-8 text-slate-700">
        Check the address or return to the ClientFlow start page.
      </p>
      <Link
        className="inline-flex min-h-10 items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        to="/start"
      >
        Return home
      </Link>
    </section>
  );
}

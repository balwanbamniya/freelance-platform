import { Link } from "react-router";

export function HomePage() {
  return (
    <section className="max-w-2xl space-y-6 py-10" aria-labelledby="start-title">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
        Start a project
      </p>
      <h1 className="text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl" id="start-title">
        A clear first step for your next project.
      </h1>
      <p className="text-lg leading-8 text-slate-700">
        Share a concise brief and receive transparent planning guidance before we discuss the work
        in detail.
      </p>
      <Link
        className="inline-flex min-h-10 items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        to="/inquiry"
      >
        Start your brief
      </Link>
      <p className="text-sm text-slate-600">
        No account is required. It takes around five minutes.
      </p>
      {import.meta.env.VITE_DEMO_MODE === "true" ? (
        <Link
          className="inline-block text-sm font-medium text-blue-800 underline underline-offset-4"
          to="/demo"
        >
          Explore the safe product demo
        </Link>
      ) : null}
    </section>
  );
}

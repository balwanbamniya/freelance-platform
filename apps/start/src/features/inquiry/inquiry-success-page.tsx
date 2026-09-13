import { Link, useLocation } from "react-router";

export function InquirySuccessPage() {
  const location = useLocation();
  const contactName = (location.state as { contactName?: string } | null)?.contactName;

  return (
    <section aria-labelledby="success-title" className="max-w-2xl space-y-6 py-8">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
        Brief complete
      </p>
      <h1
        className="text-3xl font-bold tracking-tight text-slate-950 sm:text-4xl"
        id="success-title"
      >
        {contactName ? `Thanks, ${contactName}.` : "Thanks for sharing your project."}
      </h1>
      <p className="text-lg leading-8 text-slate-700">
        Your project brief is ready. We will use it to prepare a focused next conversation about
        scope, timing, and the best way to move forward.
      </p>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-5 text-slate-700">
        <h2 className="font-semibold text-slate-950">What happens next</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
          <li>We review the priorities and questions in your brief.</li>
          <li>We follow up by email if a short discovery conversation would help.</li>
          <li>You receive a clear recommendation before any work begins.</li>
        </ol>
      </div>
      <Link
        className="inline-flex min-h-10 items-center justify-center rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        to="/start"
      >
        Start another brief
      </Link>
    </section>
  );
}

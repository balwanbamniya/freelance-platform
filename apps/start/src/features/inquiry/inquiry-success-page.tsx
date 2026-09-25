import { Link, useLocation } from "react-router";

export function InquirySuccessPage() {
  const location = useLocation();
  const contactName = (location.state as { contactName?: string } | null)?.contactName;

  return (
    <section aria-labelledby="success-title" className="max-w-xl space-y-6 py-10">
      <h1
        className="font-serif text-3xl font-semibold tracking-tight text-foreground sm:text-4xl"
        id="success-title"
      >
        {contactName ? `Thanks, ${contactName}.` : "Thanks for sharing your project."}
      </h1>
      <p className="text-lg leading-8 text-muted-foreground">
        Your project brief is ready. We will use it to prepare a focused next conversation about
        scope, timing, and the best way to move forward.
      </p>
      <div className="rounded-lg border border-border bg-card p-5 text-muted-foreground">
        <h2 className="font-serif font-semibold text-foreground">What happens next</h2>
        <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm">
          <li>We review the priorities and questions in your brief.</li>
          <li>We follow up by email if a short discovery conversation would help.</li>
          <li>You receive a clear recommendation before any work begins.</li>
        </ol>
      </div>
      <Link
        className="inline-flex min-h-10 items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        to="/start"
      >
        Start another brief
      </Link>
    </section>
  );
}

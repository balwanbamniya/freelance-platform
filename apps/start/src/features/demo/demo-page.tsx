import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { getDemoOverview } from "./demo-api";

const labels: Record<string, string> = {
  INQUIRY_CREATED: "Prospect submitted a brief",
  LEAD_QUALIFIED: "Owner qualified the brief",
  PROPOSAL_SENT: "Owner sent a proposal",
  PROPOSAL_ACCEPTED: "Prospect accepted the proposal",
  CLIENT_CREATED: "Client record was created",
  PROJECT_CREATED: "Project was created",
  MILESTONE_READY_FOR_REVIEW: "Milestone entered client review",
  FILE_UPLOADED: "Owner added a deliverable",
};

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function DemoPage() {
  const overview = useQuery({ queryKey: ["synthetic-demo"], queryFn: getDemoOverview });

  if (overview.isPending) return <p role="status">Loading the synthetic workflow…</p>;
  if (overview.isError) return <p role="alert">{overview.error.message}</p>;
  const data = overview.data;

  return (
    <section className="max-w-4xl space-y-10 py-10" aria-labelledby="demo-title">
      <div className="space-y-4">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-blue-700">
          Public demo
        </p>
        <h1
          className="text-4xl font-bold tracking-tight text-slate-950 sm:text-5xl"
          id="demo-title"
        >
          A safe, read-only ClientFlow journey.
        </h1>
        <p className="max-w-3xl text-lg leading-8 text-slate-700">
          Every name, project, file and timeline entry below is synthetic. This deployment has its
          own database and file bucket; actions, email, sign-in, downloads and production access are
          deliberately disabled.
        </p>
      </div>

      <ol className="grid gap-5 sm:grid-cols-2" aria-label="Guided workflow">
        <li className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="font-semibold text-blue-700">1. Prospect brief</p>
          <h2 className="mt-2 text-xl font-semibold">Qualified for discovery</h2>
          <p className="mt-2 text-slate-700">
            {data.client.name} submitted a synthetic brief. {data.workspace.ownerName} reviewed it
            inside {data.workspace.name}.
          </p>
        </li>
        <li className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="font-semibold text-blue-700">2. Proposal conversion</p>
          <h2 className="mt-2 text-xl font-semibold">{data.proposal.title}</h2>
          <p className="mt-2 text-slate-700">
            {data.proposal.status} after acceptance: the proposal atomically created the client and
            project relationship. {data.proposal.timeline};{" "}
            {money.format(data.proposal.amountMinor / 100)}.
          </p>
        </li>
        <li className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="font-semibold text-blue-700">3. Client review</p>
          <h2 className="mt-2 text-xl font-semibold">{data.project.name}</h2>
          <p className="mt-2 text-slate-700">{data.project.description}</p>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-slate-700">
            {data.milestones.map((milestone) => (
              <li key={milestone.title}>
                {milestone.title}: {milestone.status}
              </li>
            ))}
          </ul>
        </li>
        <li className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="font-semibold text-blue-700">4. Delivery evidence</p>
          <h2 className="mt-2 text-xl font-semibold">Controlled file metadata</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-slate-700">
            {data.files.map((file) => (
              <li key={file.name}>
                {file.name} ({file.contentType}, {file.size} bytes)
              </li>
            ))}
          </ul>
          <p className="mt-3 text-sm text-slate-600">
            Objects are not downloadable from this public demo.
          </p>
        </li>
      </ol>

      <section aria-labelledby="activity-title">
        <h2 className="text-2xl font-semibold" id="activity-title">
          Workflow activity
        </h2>
        <ol className="mt-4 space-y-3 border-l-2 border-blue-200 pl-5">
          {data.activity.map((event) => (
            <li key={`${event.eventType}-${event.createdAt}`}>
              <p className="font-medium">{labels[event.eventType] ?? event.eventType}</p>
              <time
                className="text-sm text-slate-600"
                dateTime={new Date(event.createdAt).toISOString()}
              >
                {new Date(event.createdAt).toLocaleDateString("en-US", { dateStyle: "medium" })}
              </time>
            </li>
          ))}
        </ol>
      </section>

      <aside
        className="rounded-xl border border-blue-200 bg-blue-50 p-5"
        aria-label="Demo limitations"
      >
        <h2 className="text-xl font-semibold">What this does not do</h2>
        <p className="mt-2 text-slate-700">
          It does not collect a brief, send a message, reveal a proposal token, sign anyone in,
          mutate data, or expose a file.
        </p>
        <Link
          className="mt-4 inline-block font-medium text-blue-800 underline underline-offset-4"
          to="/inquiry"
        >
          Start a real project inquiry
        </Link>
      </aside>
    </section>
  );
}

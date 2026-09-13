import { Link } from "react-router";
import { OwnerGuard } from "./owner-guard";

export function AdminPage() {
  return (
    <OwnerGuard>
      <section className="admin-stack">
        <p className="eyebrow">Owner console</p>
        <h1>Run your client workflow</h1>
        <p>Review incoming work and move promising inquiries into discovery.</p>
        <Link className="primary-link" to="/admin/leads">
          Review leads
        </Link>
      </section>
    </OwnerGuard>
  );
}

import { Button, Input } from "@clientflow/ui";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { provisionClientAccess } from "./client-access-api";

const emptyForm = { clientId: "", email: "", name: "", projectId: "" };

export function ClientAccessForm({
  clientId,
  projectId,
  workspaceId,
}: {
  clientId?: string;
  projectId?: string;
  workspaceId: string;
}) {
  const [form, setForm] = useState({
    ...emptyForm,
    clientId: clientId ?? "",
    projectId: projectId ?? "",
  });
  const mutation = useMutation({
    mutationFn: provisionClientAccess,
    onSuccess: () =>
      setForm({ ...emptyForm, clientId: clientId ?? "", projectId: projectId ?? "" }),
  });
  function update(field: keyof typeof emptyForm, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate({ ...form, workspaceId });
  }
  return (
    <section className="detail-card" aria-labelledby="client-access-title">
      <h2 id="client-access-title">Provision client access</h2>
      <p>
        Grant an existing client’s user access to one existing project and send a secure sign-in
        link.
      </p>
      {mutation.data?.deliveryFailed ? (
        <p role="alert">
          Client access was provisioned, but the sign-in email could not be sent. Submit again to
          resend it.
        </p>
      ) : mutation.isSuccess ? (
        <p role="status">Client access was provisioned and the sign-in link was sent.</p>
      ) : null}
      <form onSubmit={submit}>
        {clientId ? null : (
          <>
            <label htmlFor="client-access-client">Client ID</label>
            <Input
              id="client-access-client"
              onChange={(event) => update("clientId", event.target.value)}
              required
              value={form.clientId}
            />
          </>
        )}
        {projectId ? null : (
          <>
            <label htmlFor="client-access-project">Project ID</label>
            <Input
              id="client-access-project"
              onChange={(event) => update("projectId", event.target.value)}
              required
              value={form.projectId}
            />
          </>
        )}
        <label htmlFor="client-access-name">Client user name</label>
        <Input
          id="client-access-name"
          onChange={(event) => update("name", event.target.value)}
          required
          value={form.name}
        />
        <label htmlFor="client-access-email">Client user email</label>
        <Input
          autoComplete="email"
          id="client-access-email"
          onChange={(event) => update("email", event.target.value)}
          required
          type="email"
          value={form.email}
        />
        {mutation.error ? (
          <p className="form-error" role="alert">
            {mutation.error.message}
          </p>
        ) : null}
        <Button disabled={mutation.isPending} type="submit">
          {mutation.isPending ? "Provisioning…" : "Send client sign-in link"}
        </Button>
      </form>
    </section>
  );
}

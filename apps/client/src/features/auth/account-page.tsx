import { Button, Input } from "@clientflow/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { ErrorMessage } from "../../lib/form";
import { RouteGuard } from "../leads/owner-guard";
import { updateProfile } from "./auth-api";
import { sessionQueryKey, useSession } from "./auth-query";

export function AccountPage() {
  return (
    <RouteGuard>
      <AccountDetails />
    </RouteGuard>
  );
}

function ProfileForm({ initialName }: { initialName: string }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(initialName);
  const mutation = useMutation({
    mutationFn: (value: string) => updateProfile(value),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: sessionQueryKey }),
  });
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate(name);
  }
  const unchanged = name.trim() === initialName.trim();
  return (
    <form onSubmit={submit}>
      <label htmlFor="account-name">Display name</label>
      <Input
        aria-describedby="account-name-help"
        autoComplete="name"
        id="account-name"
        maxLength={100}
        onChange={(event) => {
          setName(event.target.value);
          mutation.reset();
        }}
        required
        value={name}
      />
      <p className="field-help" id="account-name-help">
        Shown on feedback, files and activity you create.
      </p>
      <Button disabled={mutation.isPending || unchanged || !name.trim()} type="submit">
        {mutation.isPending ? "Saving…" : "Save name"}
      </Button>
      <ErrorMessage error={mutation.error} />
      {mutation.isSuccess ? <p role="status">Your name was updated.</p> : null}
    </form>
  );
}

function AccountDetails() {
  const session = useSession();

  if (!session.data?.authenticated) return null;
  const data = session.data;
  const workspace = data.workspaces[0];

  return (
    <section className="auth-card admin-stack" aria-labelledby="account-title">
      <h1 id="account-title">Your account</h1>
      <dl className="detail-card">
        <dt>Email</dt>
        <dd>{data.user.email}</dd>
        <dt>Role</dt>
        <dd>{data.kind === "OWNER" ? "Owner" : "Client"}</dd>
        {data.kind === "OWNER" && workspace ? (
          <>
            <dt>Workspace</dt>
            <dd>{workspace.name}</dd>
          </>
        ) : (
          <>
            <dt>Projects</dt>
            <dd>
              {data.clientProjects.length} assigned project
              {data.clientProjects.length === 1 ? "" : "s"}
            </dd>
          </>
        )}
        <dt>Session expires</dt>
        <dd>{new Date(data.expiresAt).toLocaleString()}</dd>
      </dl>
      <ProfileForm initialName={data.user.name} />
      <p>Use “Sign out” in the navigation above to end your session.</p>
    </section>
  );
}

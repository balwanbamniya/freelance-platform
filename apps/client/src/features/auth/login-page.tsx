import { Button, Input } from "@clientflow/ui";
import { useMutation } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Navigate } from "react-router";
import { requestMagicLink } from "./auth-api";
import { useSession } from "./auth-query";

export function LoginPage() {
  const session = useSession();
  const [email, setEmail] = useState("");
  const requestLink = useMutation({ mutationFn: requestMagicLink });

  if (session.data?.authenticated) {
    return <Navigate replace to="/" />;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    requestLink.mutate(email);
  }

  return (
    <section className="auth-card" aria-labelledby="login-title">
      <p className="eyebrow">Owner access</p>
      <h1 id="login-title">Sign in to ClientFlow</h1>
      <p>Enter your provisioned owner email. We will send a secure, one-time sign-in link.</p>

      {requestLink.isSuccess ? (
        <div className="notice" role="status">
          <h2>Check your email</h2>
          <p>If an eligible account exists, a sign-in link has been sent.</p>
          <Button variant="outline" onClick={() => requestLink.reset()}>
            Use another email
          </Button>
        </div>
      ) : (
        <form onSubmit={submit}>
          <label htmlFor="owner-email">Email address</label>
          <Input
            autoComplete="email"
            id="owner-email"
            name="email"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
          {requestLink.error ? (
            <p className="form-error" role="alert">
              {requestLink.error.message}
            </p>
          ) : null}
          <Button disabled={requestLink.isPending} type="submit">
            {requestLink.isPending ? "Sending…" : "Email me a sign-in link"}
          </Button>
        </form>
      )}
    </section>
  );
}

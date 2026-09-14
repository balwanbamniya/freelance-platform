import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router";
import { verifyMagicLink } from "./auth-api";
import { sessionQueryKey } from "./auth-query";

function takeTokenFromFragment() {
  const token = new URLSearchParams(window.location.hash.slice(1)).get("token") ?? "";
  window.history.replaceState({}, "", `${window.location.pathname}${window.location.search}`);
  return token;
}

export function VerifyPage() {
  const queryClient = useQueryClient();
  const [token] = useState(takeTokenFromFragment);
  const started = useRef(false);
  const verification = useMutation({
    mutationFn: verifyMagicLink,
    onSuccess: (session) => {
      const previous = queryClient.getQueryData<{ authenticated?: boolean; user?: { id: string } }>(
        sessionQueryKey,
      );
      if (previous?.authenticated && previous.user?.id !== session.user.id) {
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== "auth" });
      }
      queryClient.setQueryData(sessionQueryKey, session);
    },
  });

  useEffect(() => {
    if (!started.current && token) {
      started.current = true;
      verification.mutate(token);
    }
  }, [token, verification]);

  if (verification.isSuccess) {
    return <Navigate replace to="/" />;
  }

  if (!token || verification.isError) {
    return (
      <section className="auth-card" aria-labelledby="verify-title">
        <p className="eyebrow">Secure access</p>
        <h1 id="verify-title">This sign-in link is invalid</h1>
        <p role="alert">
          {verification.error?.message ?? "Request a new link to continue securely."}
        </p>
        <Link to="/login">Request a new sign-in link</Link>
      </section>
    );
  }

  return (
    <section className="auth-card" aria-labelledby="verify-title" aria-live="polite">
      <p className="eyebrow">Secure access</p>
      <h1 id="verify-title">Signing you in…</h1>
      <p>Verifying your one-time link securely.</p>
    </section>
  );
}

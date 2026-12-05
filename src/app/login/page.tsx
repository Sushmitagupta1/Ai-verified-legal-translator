import type { Metadata } from "next";
import { accessEnabled, safeNextPath } from "@/lib/access";

export const metadata: Metadata = {
  title: "Sign in — Nyayadoot",
  robots: { index: false, follow: false },
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; next?: string }>;
}) {
  const params = await searchParams;
  const next = safeNextPath(params.next);
  const enabled = accessEnabled();

  return (
    <main className="page">
      <div className="panel auth-panel">
        <div className="section-label">Private workspace</div>
        <h1>Sign in</h1>
        <p className="muted">
          This workspace holds privileged legal documents. Enter the access password to
          continue.
        </p>

        {!enabled ? (
          <div className="notice">
            No access password is configured on this server. Set{" "}
            <code>NYD_ACCESS_PASSWORD</code> before exposing it outside your network.
          </div>
        ) : null}

        <form action="/api/auth/login" method="post" className="auth-form">
          <input type="hidden" name="next" value={next} />
          <label htmlFor="password">Access password</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            autoFocus
            required
          />
          {params.error ? (
            <div className="error">That password is not correct. Try again.</div>
          ) : null}
          <button className="btn big" type="submit">
            Open workspace
          </button>
        </form>
      </div>
    </main>
  );
}

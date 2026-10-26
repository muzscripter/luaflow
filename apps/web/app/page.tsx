export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6">
      <p className="text-sm font-medium tracking-wide text-accent uppercase">LuaFlow</p>
      <h1 className="text-4xl font-semibold text-balance">
        Operations platform for Roblox studios
      </h1>
      <p className="text-lg text-text-muted">
        Continuous audits, analytics and monetization insight for your experiences, using read-only,
        scoped access you control.
      </p>
      <p className="rounded-md border border-border bg-surface px-4 py-3 text-sm text-text-muted">
        LuaFlow is in development. Sign-up and workspace pages arrive in the next phase.
      </p>
    </main>
  );
}

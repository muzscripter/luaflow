/** A short code sample on docs pages. Kept as plain text: no highlighting library. */
export function CodeBlock({ code, label }: { code: string; label?: string }) {
  return (
    <figure className="my-5">
      {label ? (
        <figcaption className="mb-1.5 text-2xs font-medium text-fg-3">{label}</figcaption>
      ) : null}
      <pre className="overflow-x-auto rounded-lg bg-surface p-4 font-mono text-[13px] leading-6 text-fg hairline">
        <code>{code}</code>
      </pre>
    </figure>
  );
}

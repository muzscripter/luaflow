/** Shown while Roblox's public numbers load: the heading and a list of placeholder rows. */
export default function ExperiencesLoading() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-24 pb-12 sm:px-6" aria-busy="true">
      <p className="sr-only" role="status">
        Loading popular experiences
      </p>
      <h1 className="t-hero mb-8">Popular on Roblox right now</h1>
      <ul aria-hidden className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Array.from({ length: 6 }, (_, index) => (
          <li
            key={index}
            className="flex items-center gap-4 rounded-xl bg-surface p-4 hairline motion-safe:animate-pulse"
          >
            <span className="size-14 shrink-0 rounded-lg bg-surface-3" />
            <span className="flex-1 space-y-2">
              <span className="block h-3.5 w-2/3 rounded bg-surface-3" />
              <span className="block h-3 w-1/3 rounded bg-surface-3" />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Looping preview of the next shipLua CLI: link sign-in, building a feature, approvals. */
export function CliPreviewVideo() {
  return (
    <figure className="site-bezel mt-12 min-w-0">
      <div className="site-bezel-inner overflow-hidden">
        <video
          className="block h-auto w-full"
          src="/media/cli-preview.mp4"
          poster="/media/cli-preview-poster.jpg"
          width={1600}
          height={822}
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          aria-label="The shipLua CLI signing in with a link, building a tutorial funnel in Studio with a diff to approve, the slash menu, and how the terminal, server, Studio plugin and dashboard connect"
        />
      </div>
      <figcaption className="mt-3 text-center text-xs text-fg-3">
        Demo of the shipLua CLI. The game and numbers are examples.
      </figcaption>
    </figure>
  );
}

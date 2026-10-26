/**
 * "SHIPLUA" set in a 5 x 7 dot matrix, used large at the foot of the marketing site.
 * Decorative: the footer already names the product in text.
 */

const GLYPHS: Record<string, string[]> = {
  S: ['.1111', '1....', '1....', '.111.', '....1', '....1', '1111.'],
  H: ['1...1', '1...1', '1...1', '11111', '1...1', '1...1', '1...1'],
  I: ['11111', '..1..', '..1..', '..1..', '..1..', '..1..', '11111'],
  P: ['1111.', '1...1', '1...1', '1111.', '1....', '1....', '1....'],
  L: ['1....', '1....', '1....', '1....', '1....', '1....', '11111'],
  U: ['1...1', '1...1', '1...1', '1...1', '1...1', '1...1', '.111.'],
  A: ['.111.', '1...1', '1...1', '11111', '1...1', '1...1', '1...1'],
};

const WORD = 'SHIPLUA';
const COLUMNS = WORD.length * 6 - 1;

const DOTS: { x: number; y: number }[] = [...WORD].flatMap((letter, index) =>
  (GLYPHS[letter] ?? []).flatMap((row, y) =>
    [...row].flatMap((cell, x) => (cell === '1' ? [{ x: index * 6 + x, y }] : [])),
  ),
);

export function DotWordmark({ className }: { className?: string }) {
  return (
    <svg
      viewBox={`-0.5 -0.5 ${COLUMNS} 7`}
      aria-hidden
      className={className}
      preserveAspectRatio="xMidYMid meet"
    >
      <defs>
        <linearGradient
          id="dot-wordmark-fade"
          gradientUnits="userSpaceOnUse"
          x1="0"
          x2="0"
          y1="-0.5"
          y2="6.5"
        >
          <stop offset="0" stopColor="var(--color-brand)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--color-brand)" stopOpacity="0.15" />
        </linearGradient>
      </defs>
      {DOTS.map(({ x, y }) => (
        <rect
          key={`${x}-${y}`}
          x={x - 0.4}
          y={y - 0.4}
          width="0.8"
          height="0.8"
          rx="0.12"
          fill="url(#dot-wordmark-fade)"
        />
      ))}
    </svg>
  );
}

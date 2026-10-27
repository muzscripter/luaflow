'use client';

import { CREATOR_SHARE, PRICE_BANDS, reviewPriceLadder } from '@luaflow/playbook';
import { useId, useMemo, useState } from 'react';
import { Field, Input } from '@/components/ui/field';
import { Panel, StatusDot, Tag } from '@/components/ui/misc';

/**
 * Paste game pass and product prices to see which ladder bands they cover. Advice only: it
 * reads nothing from Roblox and saves nothing.
 */
export function PriceLadderChecker() {
  const id = useId();
  const [text, setText] = useState('99, 249, 499, 1000');
  const review = useMemo(
    () =>
      reviewPriceLadder(
        text
          .split(/[^0-9]+/)
          .filter(Boolean)
          .map(Number),
      ),
    [text],
  );
  return (
    <Panel
      title="Price ladder check"
      description="Type your game pass and product prices in Robux. Nothing here is saved."
    >
      <Field
        label="Prices (Robux)"
        htmlFor={`${id}-prices`}
        hint={`You keep about ${Math.round(CREATOR_SHARE * 100)}% of each sale; check the Creator Hub for current fees.`}
      >
        <Input
          id={`${id}-prices`}
          value={text}
          inputMode="numeric"
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <ul className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {PRICE_BANDS.map((band) => {
          const items = review.items.filter((item) => item.band === band.id);
          return (
            <li key={band.id} className="rounded-md bg-bg-subtle p-3 hairline">
              <p className="flex items-center gap-2 text-sm font-medium text-fg">
                <StatusDot tone={items.length > 0 ? 'ok' : 'warn'} />
                {band.label}
              </p>
              <p className="mt-1 text-2xs text-fg-3">
                {band.max === Number.POSITIVE_INFINITY
                  ? `${band.min}+ R$`
                  : `${band.min}–${band.max} R$`}
              </p>
              <p className="mt-2 text-xs leading-5 text-fg-2">{band.sells}</p>
              {items.length > 0 ? (
                <div className="mt-2 flex flex-wrap gap-1">
                  {items.map((item) => (
                    <Tag key={item.price} title={`About ${item.net} R$ to you`}>
                      {item.price}
                    </Tag>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-warn">Nothing here yet</p>
              )}
            </li>
          );
        })}
      </ul>
      {review.notes.length > 0 ? (
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm leading-6 text-fg-2 marker:text-fg-3">
          {review.notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </Panel>
  );
}

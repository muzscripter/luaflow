import { createElement, Fragment } from 'react';
import { describe, expect, it } from 'vitest';
import { flatSelectOptions, readSelectOptions } from './select-options';

describe('readSelectOptions', () => {
  it('reads option labels, empty values, and disabled options', () => {
    const groups = readSelectOptions(
      createElement(
        Fragment,
        null,
        createElement('option', { value: '' }, 'Pick one'),
        createElement('option', { value: 'join', disabled: true }, 'Join'),
        createElement('option', null, 'Plain'),
      ),
    );
    expect(flatSelectOptions(groups)).toEqual([
      { value: '', label: 'Pick one', disabled: false },
      { value: 'join', label: 'Join', disabled: true },
      { value: 'Plain', label: 'Plain', disabled: false },
    ]);
  });

  it('keeps optgroups in order and disables every option in a disabled group', () => {
    const groups = readSelectOptions([
      createElement('option', { value: 'all' }, 'All'),
      createElement(
        'optgroup',
        { label: 'Events', disabled: true },
        createElement('option', { value: 'shop' }, 'Shop'),
      ),
      createElement(
        'optgroup',
        { label: 'Economy' },
        createElement('option', { value: 3 }, 'Passes'),
      ),
    ]);
    expect(groups).toEqual([
      { label: null, options: [{ value: 'all', label: 'All', disabled: false }] },
      { label: 'Events', options: [{ value: 'shop', label: 'Shop', disabled: true }] },
      { label: 'Economy', options: [{ value: '3', label: 'Passes', disabled: false }] },
    ]);
  });
});

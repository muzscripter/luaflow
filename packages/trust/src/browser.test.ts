import { describe, expect, it } from 'vitest';
import { summarizeBrowser } from './browser.js';

describe('summarizeBrowser', () => {
  it('keeps only the browser family, major version and OS', () => {
    expect(
      summarizeBrowser(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36',
      ),
    ).toBe('Chrome 142 on Windows');
    expect(
      summarizeBrowser(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15',
      ),
    ).toBe('Safari 19 on macOS');
    expect(
      summarizeBrowser(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0',
      ),
    ).toBe('Edge 142 on Windows');
    expect(summarizeBrowser('Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Firefox/140.0')).toBe(
      'Firefox 140 on Linux',
    );
  });

  it('returns null when there is nothing useful', () => {
    expect(summarizeBrowser(null)).toBeNull();
    expect(summarizeBrowser('curl/8.0')).toBeNull();
  });
});

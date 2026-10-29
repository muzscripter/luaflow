import { describe, expect, it } from 'vitest';
import { describeDevice, deviceFamily, networkOf, signInFingerprint } from './sign-in-device.js';

const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36';
const CHROME_WIN_NEWER = CHROME_WIN.replace('141.0.0.0', '142.0.7444.12');
const EDGE_WIN = `${CHROME_WIN} Edg/141.0.0.0`;
const SAFARI_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
const FIREFOX_LINUX = 'Mozilla/5.0 (X11; Linux x86_64; rv:131.0) Gecko/20100101 Firefox/131.0';
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36';

describe('deviceFamily', () => {
  it.each([
    [CHROME_WIN, 'Chrome', 'Windows'],
    [EDGE_WIN, 'Edge', 'Windows'],
    [SAFARI_MAC, 'Safari', 'macOS'],
    [FIREFOX_LINUX, 'Firefox', 'Linux'],
    [SAFARI_IPHONE, 'Safari', 'iOS'],
    [CHROME_ANDROID, 'Chrome', 'Android'],
    ['curl/8.0', 'Other', 'Other'],
    [null, 'Other', 'Other'],
  ])('reads %s', (ua, browser, os) => {
    expect(deviceFamily(ua)).toEqual({ browser, os });
  });

  it('describes a device in plain words', () => {
    expect(describeDevice(CHROME_WIN)).toBe('Chrome on Windows');
    expect(describeDevice(null)).toBe('an unknown browser');
  });
});

describe('networkOf', () => {
  it('keeps the /24 of an IPv4 address', () => {
    expect(networkOf('203.0.113.9')).toBe('203.0.113.0/24');
    expect(networkOf('::ffff:203.0.113.200')).toBe('203.0.113.0/24');
  });

  it('keeps the /48 of an IPv6 address', () => {
    expect(networkOf('2001:db8:abcd:12::1')).toBe('2001:db8:abcd::/48');
    expect(networkOf('2001:0DB8:ABCD:0012:0000:0000:0000:0001')).toBe('2001:db8:abcd::/48');
    expect(networkOf('2001:db8::1')).toBe('2001:db8:0::/48');
    expect(networkOf('fe80::1%eth0')).toBe('fe80:0:0::/48');
  });

  it('says unknown for anything else', () => {
    expect(networkOf(null)).toBe('unknown');
    expect(networkOf('')).toBe('unknown');
    expect(networkOf('not an ip')).toBe('unknown');
  });
});

describe('signInFingerprint', () => {
  const user = '0192f0c0-0000-7000-8000-000000000001';

  it('is a 32-byte digest that never contains the address', () => {
    const fp = signInFingerprint(user, { ipAddress: '203.0.113.9', userAgent: CHROME_WIN });
    expect(fp).toHaveLength(32);
    expect(Buffer.from(fp).toString('utf8')).not.toContain('203.0.113');
  });

  it('ignores browser updates and other addresses on the same network', () => {
    const a = signInFingerprint(user, { ipAddress: '203.0.113.9', userAgent: CHROME_WIN });
    const b = signInFingerprint(user, { ipAddress: '203.0.113.77', userAgent: CHROME_WIN_NEWER });
    expect(Buffer.from(a).equals(b)).toBe(true);
  });

  it('changes with the network, the browser or the account', () => {
    const base = signInFingerprint(user, { ipAddress: '203.0.113.9', userAgent: CHROME_WIN });
    const network = signInFingerprint(user, { ipAddress: '198.51.100.9', userAgent: CHROME_WIN });
    const browser = signInFingerprint(user, { ipAddress: '203.0.113.9', userAgent: EDGE_WIN });
    const other = signInFingerprint('0192f0c0-0000-7000-8000-000000000002', {
      ipAddress: '203.0.113.9',
      userAgent: CHROME_WIN,
    });
    expect(Buffer.from(base).equals(network)).toBe(false);
    expect(Buffer.from(base).equals(browser)).toBe(false);
    expect(Buffer.from(base).equals(other)).toBe(false);
  });
});

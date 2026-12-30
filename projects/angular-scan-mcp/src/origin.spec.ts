import { describe, expect, it } from 'vitest';
import { isAllowedOrigin, isOurExtension, toOrigin } from './origin';

describe('isAllowedOrigin', () => {
  it.each([
    'http://localhost:4200',
    'https://localhost',
    'http://127.0.0.1:4200',
    'http://[::1]:4200',
    'http://shop.localhost:4200',
  ])('lets %s in', (origin) => {
    expect(isAllowedOrigin(origin, [])).toBe(true);
  });

  it.each([
    undefined,
    '',
    'null',
    'not a url',
    'https://evil.example',
    'http://localhost.evil.example',
    'http://evil-localhost:4200',
    'http://127.0.0.1.evil.example',
    'file://localhost/index.html',
    'chrome-extension://abcdef',
  ])('keeps %s out', (origin) => {
    expect(isAllowedOrigin(origin, [])).toBe(false);
  });

  it('lets in a site from --origin, but only the same scheme, host and port', () => {
    const extra = ['https://staging.example.com'];
    expect(isAllowedOrigin('https://staging.example.com', extra)).toBe(true);
    expect(isAllowedOrigin('http://staging.example.com', extra)).toBe(false);
    expect(isAllowedOrigin('https://staging.example.com:8443', extra)).toBe(false);
    expect(isAllowedOrigin('https://a.staging.example.com', extra)).toBe(false);
  });
});

describe('toOrigin', () => {
  it('drops the path of a URL', () => {
    expect(toOrigin('https://staging.example.com/app/')).toBe('https://staging.example.com');
  });

  it.each(['staging.example.com', '', 'file:///tmp/x', 'chrome-extension://abc', 'null'])(
    'returns null for %j',
    (value) => {
      expect(toOrigin(value)).toBeNull();
    },
  );
});

describe('isOurExtension', () => {
  const ids = ['abcdefghijklmnopabcdefghijklmnop'];

  it('knows our extension by its id', () => {
    expect(isOurExtension('chrome-extension://abcdefghijklmnopabcdefghijklmnop', ids)).toBe(true);
  });

  it.each([
    'chrome-extension://ponmlkjihgfedcbaponmlkjihgfedcba',
    'https://abcdefghijklmnopabcdefghijklmnop',
    'chrome-extension://abcdefghijklmnopabcdefghijklmnop.evil.example',
    undefined,
  ])('says no to %s', (origin) => {
    expect(isOurExtension(origin, ids)).toBe(false);
  });
});

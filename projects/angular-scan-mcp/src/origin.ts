import { isLocalOrigin } from '../../angular-scan/src/lib/utils/agent-bridge/agent-bridge';

/** Only these can allow a site that is not local: angular-scan from the Chrome Web Store, and a build from the repo */
export const OUR_EXTENSION_IDS = [
  'bgdecfngmafoiopdckbffadnjcfmcdli',
  // Chrome makes this one from the `key` in the extension's manifest.config.ts
  'oakknkhcgalapgeckalggjkigidbpjof',
];

/**
 * Says if a page with this `Origin` header can connect
 * The browser sets the header and a page can't fake it, so this stops other websites
 */
export function isAllowedOrigin(origin: string | undefined, allowed: readonly string[]): boolean {
  // Only programs outside the browser send no origin
  if (!origin) return false;
  if (isLocalOrigin(origin)) return true;
  const site = toOrigin(origin);
  return site !== null && allowed.includes(site);
}

export function isOurExtension(
  origin: string | undefined,
  extensionIds: readonly string[],
): boolean {
  return extensionIds.some((id) => origin === `chrome-extension://${id}`);
}

/** Turns `https://staging.example.com/app` into an origin. Null if it is not a web address */
export function toOrigin(value: string): string | null {
  try {
    const { protocol, origin } = new URL(value);
    return protocol === 'http:' || protocol === 'https:' ? origin : null;
  } catch {
    return null;
  }
}

import { defineManifest } from '@crxjs/vite-plugin';
import pkg from './package.json' with { type: 'json' };

// With this key Chrome gives every build from this repo the same id: oakknkhcgalapgeckalggjkigidbpjof
// angular-scan-mcp knows this id, so the Allow button works without a flag on the server
// The store version has its own key, so `package:chrome` leaves this one out
const DEV_KEY =
  'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAkZL/pVdKxBR97Gy7tS3tHcnxyAwsdtBhrKTy4P+L382SIwSCe72Zv62XJ0MH/ofFIL6yJobTIcJvx2iqOf/yQCmF3Tu5aVkX/SfRv/MwlsGecNirRUFMll7/2OP5xxttoO/MILN1uIZzrfSHjCFWy5u6AplbVa1jhDfNbUrxrAtjXwPpKub6hfOd7SJ1B+unn8QGBgMzFFudil/W1i8GONgqt9XQpn47BIWwEeUKnEcQ/JxLHDVsOhur/MosEED1ubqVAleY70x++R24jCXLk+Eb6XXWn8FQUIxJz6mBdOQXJLkVQGvYGk8rkzYa9v7LkWDn83FrQvtMWs7f2AJAVwIDAQAB';

export default defineManifest({
  ...(process.env.STORE ? {} : { key: DEV_KEY }),
  manifest_version: 3,
  name: 'Angular Scan',
  version: pkg.version,
  description: pkg.description,
  icons: {
    16: 'src/assets/icons/16.png',
    32: 'src/assets/icons/32.png',
    48: 'src/assets/icons/48.png',
    128: 'src/assets/icons/128.png',
  },
  action: {
    default_popup: 'src/popup/popup.html',
    default_title: 'Angular Scan',
    default_icon: {
      16: 'src/assets/icons/16.png',
      32: 'src/assets/icons/32.png',
      48: 'src/assets/icons/48.png',
      128: 'src/assets/icons/128.png',
    },
  },
  side_panel: {
    default_path: 'src/popup/popup.html',
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  content_scripts: [
    // Passes messages between the page and the background
    // Keep it first, it must listen before the scanner below starts to send
    {
      matches: ['<all_urls>'],
      js: ['src/content/index.ts'],
      run_at: 'document_start',
      all_frames: true,
    },
    // The scanner runs in the page itself, because it needs the real `window.ng`
    // It is here and not in chrome.scripting, so it always starts with the page
    {
      matches: ['<all_urls>'],
      js: ['src/main-world/index.ts'],
      run_at: 'document_start',
      all_frames: true,
      world: 'MAIN',
    },
  ],
  // Our pages use light-dark() in the CSS
  minimum_chrome_version: '123',
  permissions: ['storage', 'sidePanel'],
  host_permissions: ['<all_urls>'],
});

import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { moduleUrl } from './helpers/ts.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(root, path), 'utf8');

const {
  DEFAULT_SITE_HOSTS,
  htmlTokens,
  manifestFor,
  modeForHost,
  renderIndexHtml,
  resolveBrand,
  seoFor,
} = await import(await moduleUrl('shared/brand.ts'));

const SITE_MODES = ['store', 'console', 'admin', 'storeapp'];

function walk(dir) {
  return readdirSync(join(root, dir)).flatMap((entry) => {
    const full = join(root, dir, entry);
    return statSync(full).isDirectory() ? walk(join(dir, entry)) : [full];
  });
}

test('default brand is Bansify Store on the store* hostnames', () => {
  const brand = resolveBrand({});
  assert.equal(brand.appName, 'Bansify Store');
  assert.equal(brand.shortName, 'Bansify');
  assert.equal(brand.oauthClientId, 'bansify-store');
  assert.equal(brand.accountsApiUrl, 'https://api.bansify.com');
  assert.equal(brand.accountsSignInUrl, 'https://accounts.bansify.com');
  assert.deepEqual(brand.siteUrls, {
    store: 'https://store.bansify.com',
    console: 'https://storeconsole.bansify.com',
    admin: 'https://storeadmin.bansify.com',
    storeapp: 'https://store.bansify.com',
  });
  assert.deepEqual(DEFAULT_SITE_HOSTS, {
    store: 'store',
    console: 'storeconsole',
    admin: 'storeadmin',
    storeapp: 'store',
  });
});

test('old Gothwad Store hostnames are gone from the defaults', () => {
  const brand = resolveBrand({});
  for (const url of Object.values(brand.siteUrls)) {
    assert.doesNotMatch(url, /(^|\/\/)(store|console|storeadmin|storeapp)\.gothwadtech\.com/);
  }
});

test('worker env (no VITE_ prefix) resolves the same four sites', () => {
  const brand = resolveBrand(
    {
      APP_NAME: 'Bansify Store',
      APP_DOMAIN: 'bansify.com',
      STORE_HOST: 'store',
      CONSOLE_HOST: 'storeconsole',
      ADMIN_HOST: 'storeadmin',
      STOREAPP_HOST: 'store',
      AUTH_SIGNIN_URL: 'https://accounts.bansify.com',
      AUTH_HUB_URL: 'https://api.bansify.com',
      OAUTH_CLIENT_ID: 'bansify-store',
    },
    { prefix: '' },
  );
  assert.equal(brand.siteUrls.console, 'https://storeconsole.bansify.com');
  assert.equal(brand.accountsHost, 'accounts.bansify.com');
  assert.equal(brand.accountsApiUrl, 'https://api.bansify.com');
  assert.equal(brand.oauthClientId, 'bansify-store');
});

test('future domain change is a single variable, not a code change', () => {
  const brand = resolveBrand({ VITE_APP_DOMAIN: 'example.test', VITE_APP_NAME: 'Demo Store' });
  assert.equal(brand.appName, 'Demo Store');
  for (const mode of SITE_MODES) {
    assert.equal(brand.siteUrls[mode], `https://${DEFAULT_SITE_HOSTS[mode]}.bansify.example`);
  }
  assert.equal(htmlTokens(brand).STORE_URL, 'https://store.example.test');
  assert.equal(modeForHost('storeadmin.example.test', brand), 'admin');
});

test('a full URL override wins over host + domain', () => {
  const brand = resolveBrand({
    VITE_APP_DOMAIN: 'example.test',
    VITE_CONSOLE_URL: 'https://console.other-zone.dev/',
  });
  assert.equal(brand.siteUrls.console, 'https://console.other-zone.dev');
  assert.equal(brand.siteHosts.console, 'console.other-zone.dev');
  assert.equal(brand.siteUrls.store, 'https://store.example.test');
});

test('hostname detection follows the configured hosts (no hardcoded prefixes)', () => {
  const brand = resolveBrand({});
  assert.equal(modeForHost('storeadmin.bansify.com', brand), 'admin');
  assert.equal(modeForHost('STORE.bansify.com.', brand), 'store');
  assert.equal(modeForHost('store.bansify.com', brand), 'storeapp');
  assert.equal(modeForHost('anything.pages.dev', brand), null);
  // Legacy domains are not matched as production surfaces; preview/local gating relies on this.
  assert.equal(modeForHost('store.bansify.com', brand), null);
});

test('manifest, SEO copy and index.html tokens all follow the app name', () => {
  const brand = resolveBrand({ VITE_APP_NAME: 'Mango Store', VITE_APP_SHORT_NAME: 'Mango' });
  const manifest = manifestFor(brand);
  assert.equal(manifest.name, 'Mango Store');
  assert.equal(manifest.short_name, 'Mango');
  for (const mode of SITE_MODES) {
    const seo = seoFor(mode, brand);
    assert.match(seo.title, /Mango/);
    assert.doesNotMatch(`${seo.title} ${seo.description}`, /Gothwad Store/);
  }

  const html = renderIndexHtml(read('index.html'), brand);
  assert.doesNotMatch(html, /%[A-Z][A-Z0-9_]*%/, 'unresolved token left in index.html');
  assert.ok(html.includes('<title>Mango Store | Android Apps &amp; Games</title>'));
  assert.ok(html.includes('content="https://store.bansify.com/"'));
  assert.doesNotMatch(html, /Gothwad Store/);
});

test('index.html itself hardcodes no brand name and no domain', () => {
  const html = read('index.html');
  assert.doesNotMatch(html, /gothwadtech\.com/i);
  assert.doesNotMatch(html, /Bansify|Gothwad/);
});

test('app and worker source hardcode no production URL', () => {
  const files = [...walk('src'), ...walk('worker/src')];
  assert.ok(files.length > 10, 'expected to scan the app source tree');
  for (const file of files) {
    const source = readFileSync(file, 'utf8');
    assert.doesNotMatch(
      source,
      /https?:\/\/[a-z0-9.-]*gothwadtech\.com/i,
      `${file} hardcodes a bansify.com URL - use shared/brand.ts + env`,
    );
    assert.doesNotMatch(
      source,
      /(?<![a-z0-9-])(store|console|storeadmin|storeapp)\.gothwadtech\.com/i,
      `${file} still references an old Store domain`,
    );
  }
});

test('worker config uses the store hosts and keeps the same worker name', () => {
  const toml = read('worker/wrangler.toml');
  assert.match(toml, /^name = "store"$/m, 'Worker ka naam "store" hi rehna chahiye');
  for (const [key, value] of Object.entries({
    APP_NAME: 'Bansify Store',
    APP_DOMAIN: 'bansify.com',
    STORE_HOST: 'store',
    CONSOLE_HOST: 'storeconsole',
    ADMIN_HOST: 'storeadmin',
    STOREAPP_HOST: 'store',
    OAUTH_CLIENT_ID: 'bansify-store',
  })) {
    assert.match(toml, new RegExp(`^${key} = "${value}"$`, 'm'), `${key} should be ${value}`);
  }
  assert.doesNotMatch(
    toml,
    /(?<![a-z0-9-])(store|console|storeadmin|storeapp)\.gothwadtech\.com/,
    'wrangler.toml still references an old domain',
  );
});

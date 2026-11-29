# 🚀 SETUP & DEPLOYMENT GUIDE — Bansify Store

All infrastructure runs on **Cloudflare** (D1 + Workers + Pages + Edge Cache) and **GitHub Releases** (`Bansify/storefiles`) with zero credit-card-gated services.

---

## 1. Cloudflare D1 Database (`store`)

The production D1 database is already created and wired in `worker/wrangler.toml`:
- **Binding**: `DB`
- **Database Name**: `store`
- **Database ID**: `a3dc3e71-cf89-4e0a-89d1-693fcf6f227a`

### Apply Schema Migrations
You can apply the schema via Wrangler CLI or by pasting `sql/00_d1_console_bootstrap.sql` into the Cloudflare Dashboard D1 Console:

```bash
cd worker
npx wrangler d1 execute store --remote --file=../sql/00_d1_console_bootstrap.sql
```

> The Worker also runs `ensureSchema()` automatically on the first `/api/*` request to verify all 13 tables, 12 categories, and 5 official Gothwad apps idempotently.

---

## 2. Gothwad Accounts Registration (`Bansify/accounts`)

Ensure the `bansify-store` client and first-party `*.bansify.com` origins are registered in `Bansify/accounts`. All `*.bansify.com` origins share the `.bansify.com` SSO cookies automatically and can call `https://api.bansify.com/api/auth/*` with `credentials: 'include'`.

---

## 3. GitHub APK Storage Secret (`Bansify/storefiles`)

Create a fine-grained GitHub Personal Access Token with **Contents: Read & Write** permission on `Bansify/storefiles`, then configure it on the Worker:

```bash
cd worker
npx wrangler secret put GITHUB_TOKEN
```

> **Note:** No external API key is needed for images. Icons, screenshots, and banners are compressed to `<= 380 KB` WebP in the browser and stored directly in D1 `store_images` + Cloudflare Edge Cache (`caches.default`).

---

## 4. Deploy Worker & Pages

### Deploy Worker (`bansify-store-api`)
`worker/wrangler.toml` includes active `routes = [...]` for all 4 production subdomains (`store`, `storeconsole`, `storeadmin`, `storeapp` `/api/*` on `zone_name = "bansify.com"`):

```bash
cd worker
npm install
npm run deploy
```

### Deploy Frontend (Cloudflare Pages)
Connect `Bansify/store` to Cloudflare Pages:
- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Custom domains**:
  - `store.bansify.com`
  - `storeconsole.bansify.com`
  - `storeadmin.bansify.com`
  - `store.bansify.com`

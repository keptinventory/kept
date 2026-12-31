import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { getConfig } from '@lingui/conf';
import { lingui, linguiTransformerBabelPreset } from '@lingui/vite-plugin';
import babel from '@rolldown/plugin-babel';
import { serwist } from '@serwist/vite';
import tailwindcss from '@tailwindcss/vite';
import { tanstackRouter } from '@tanstack/router-plugin/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { whatsNewPlugin } from './whats-new-plugin';

// Explicit, because the root `vitest` run starts from the repo root, where Lingui would look.
// The macro plugin gets the resolved config too: the preset doesn't pass it on.
const configPath = fileURLToPath(new URL('./lingui.config.ts', import.meta.url));
const linguiConfig = getConfig({ configPath });

/**
 * Try Kept (D246, src/try/flag.ts): the demo build the docs site serves under a sub-path
 * (`pnpm build:try`; apps/docs/scripts/try-app.mjs passes the docs site's base in KEPT_TRY_BASE).
 * No service worker and no web app manifest, so nothing installs or takes over pages under the
 * docs site's origin, and the page asks search engines not to index it.
 */
const TRY = process.env.VITE_KEPT_TRY === '1';

/**
 * The version a demo build (`build:demo`, `build:try`) shows in its sidebar: KEPT_VERSION when set,
 * else the release tag being built (GITHUB_REF_NAME on a tag run), else the last release tag in
 * the checkout. Real builds keep KEPT_VERSION or 0.0.0-dev, as before; only a demo, which has no
 * server to ask, reads the tag, so Try Kept and the docs' screenshots never say "0.0.0-dev".
 */
function demoVersion(): string | undefined {
  if (process.env.VITE_KEPT_DEMO !== '1') return undefined;
  const tag = (v: string | undefined) => /^v(\d+\.\d+\.\d+)$/.exec(v ?? '')?.[1];
  const ref = tag(process.env.GITHUB_REF_NAME);
  if (ref) return ref;
  try {
    const out = execFileSync('git', ['describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    return tag(out.trim());
  } catch {
    return undefined;
  }
}
const KEPT_VERSION = process.env.KEPT_VERSION || demoVersion();
const TRY_BASE = process.env.KEPT_TRY_BASE || '/try/kept/app/';
/** What's new in Kept: this version's Highlights from the changelog (whats-new-plugin.ts). */
const CHANGELOG = fileURLToPath(new URL('../../CHANGELOG.md', import.meta.url));
function tryHtml(): Plugin {
  const swap = (html: string, from: RegExp, to: string) => {
    if (!from.test(html)) throw new Error(`index.html: ${from} not found for the Try build`);
    return html.replace(from, to);
  };
  return {
    name: 'kept-try-html',
    transformIndexHtml(html) {
      let out = swap(html, /\n\s*<link rel="manifest"[^>]*>/, '');
      // The Try build's URLs are absolute under its own base: no <base href="/"> (D246).
      out = swap(out, /\n\s*<!--\n\s*Every URL below[\s\S]*?-->\n\s*<base href="\/" \/>/, '');
      out = swap(
        out,
        /<title>Kept<\/title>/,
        '<title>Try Kept</title>\n    <meta name="robots" content="noindex" />',
      );
      return out;
    },
  };
}

/**
 * Chunks the service worker caches when first used instead of precaching (sw.ts):
 * - lucide-react/dynamic's one chunk per icon (about 1,800), and its name → import map
 *   (DynamicIcon, about 290 KB), which only custom type icons and the icon picker load: assets/icons/;
 * - the Lingui catalogues, one per language, of which a person uses one: assets/locales/. The
 *   manifest lists them, so a new worker can keep the language in use, but none is precached;
 * - the thing page's step-4 sections (warranties, claims, value, loans, schedules), the
 *   notification centre and Me → Notifications, incidents, reports and exchange rates,
 *   Schedules, Lending, Paperwork, Expiring and a brand's logo, and settings, admin,
 *   AI settings and usage, the import, Activity and Trash, which all read the server, so they're
 *   no use offline before their first load; and the hints' driver.js, which a hint can do
 *   without: assets/household/. The folder and the `kept-household` cache keep their step-4 name.
 * scripts/check-bundle.mjs fails the build if an icon or an on-demand chunk reaches the precache.
 */
const LUCIDE_ICON = '/lucide-react/dist/esm/icons/';
const LUCIDE_DYNAMIC = '/lucide-react/dist/esm/DynamicIcon.mjs';
const HOUSEHOLD_SECTIONS = [
  // The assistant's sheet and docked panel: loaded when first opened
  // (assistant/host.tsx); it needs a connection anyway.
  '/src/assistant/surface.tsx',
  '/src/components/things/household-sections.tsx',
  '/src/components/incidents/screens.household.tsx',
  // A brand's logo and its Add, Replace, Remove.
  '/src/components/registries/brand-logo.household.tsx',
  // A things list's Export view and Print: both need the server.
  '/src/components/filters/list-export.household.tsx',
  // Consumables' Adjust and a thing's "Keep at least", and converting a type's
  // field: each reads and writes the server.
  '/src/components/consumables/stock.household.tsx',
  '/src/components/registries/convert-field-sheet.household.tsx',
  // A vehicle's tabs: costs, the meter's series and proofs, fills and documents all
  // read the server. Its charts load later still, with the tab that draws them (visx, D133).
  '/src/components/vehicles/vehicle-sections.tsx',
  '/src/components/charts/bars.tsx',
  '/src/components/charts/series.tsx',
  '/src/components/fuel/fuel-trends.tsx',
  // Settings → Sign-in and security (#226): passkeys and the authenticator app, from the server.
  '/src/components/sign-in-security.household.tsx',
  // 1.x (D237): the location map, with three.js and its engine; its .glb models are plain assets
  // under assets/ (fingerprinted, a year's cache), never precached either (the glob below).
  '/src/map/map-view.tsx',
  // #207: the graph view, its layouts and both pictures; its CSS goes with it (assetFileNames).
  '/src/graph/graph-view.tsx',
];
/** Route components (TanStack's split chunks) that read the server and load on demand. */
const HOUSEHOLD_ROUTES = [
  '/src/routes/_app/notifications.tsx?tsr-split=component',
  '/src/routes/_app/settings.me.notifications.tsx?tsr-split=component',
  '/src/routes/_app/incidents.tsx?tsr-split=component',
  '/src/routes/_app/incidents.$id.tsx?tsr-split=component',
  '/src/routes/_app/reports.$kind.tsx?tsr-split=component',
  '/src/routes/_app/settings.account.exchange-rates.tsx?tsr-split=component',
  // Step 4's lists: Schedules, Lending, Paperwork and Expiring read the server only.
  '/src/routes/_app/schedules.tsx?tsr-split=component',
  '/src/routes/_app/lending.tsx?tsr-split=component',
  '/src/routes/_app/paperwork.tsx?tsr-split=component',
  '/src/routes/_app/expiring.tsx?tsr-split=component',
  // The Vehicles list reads the server; it isn't in the phone's snapshot.
  '/src/routes/_app/vehicles.tsx?tsr-split=component',
  // Export and Consumables need a connection. The old-label pages (/a, /item,
  // /location) stay precached: a label opens offline.
  '/src/routes/_app/settings.export.tsx?tsr-split=component',
  '/src/routes/_app/consumables.tsx?tsr-split=component',
  // 1.x (D234): Insights reads the server only.
  '/src/routes/_app/insights.tsx?tsr-split=component',
  // The assistant, Connections and a location's webhooks read the server; none is
  // any use offline. OAuth consent stays precached, like the sign-in pages it follows.
  '/src/routes/_app/assistant.index.tsx?tsr-split=component',
  '/src/routes/_app/assistant.$threadId.tsx?tsr-split=component',
  '/src/routes/_app/settings.connections.tsx?tsr-split=component',
  '/src/routes/_app/settings.location.$id.webhooks.tsx?tsr-split=component',
  // 1.12 (#168): a scan session, cached on first use; offline before that, "Needs a connection".
  '/src/routes/_app/scan-session.tsx?tsr-split=component',
  // 1.14 (#172): Counts, a count's page and a box check's read the server only.
  '/src/routes/_app/counts.tsx?tsr-split=component',
  '/src/routes/_app/counts.$id.tsx?tsr-split=component',
  '/src/routes/_app/counts.box.$id.tsx?tsr-split=component',
  // 1.x (#209): a tag's page reads the server; its chips and filter work offline elsewhere.
  '/src/routes/_app/tags.$id.tsx?tsr-split=component',
  // #389: the printer test page reads the account's sheets and printers.
  '/src/routes/_print/label-test.tsx?tsr-split=component',
  // 1.5 (D233): a share link's public page needs the server; its error screen stays precached.
  '/src/routes/s.$token.tsx?tsr-split=component',
  // Settings, admin, imports and history need a connection, so they come on demand
  // too, reclaiming precache for steps 5–7 (components/on-demand-route-error.tsx). Settings → Me,
  // Diagnostics and Help stay precached: they're this device's own.
  ...[
    'admin',
    'admin.index',
    'admin.admins',
    'admin.ai',
    'admin.ai.usage',
    'admin.alerts',
    'admin.backups',
    'admin.currencies',
    'admin.jobs',
    'admin.settings',
    'admin.status',
    'admin.users',
    'settings.account',
    'settings.account.index',
    'settings.account.brands',
    // #389: the account's sheet templates and printers.
    'settings.account.labels',
    'settings.account.people',
    'settings.account.place-kinds',
    'settings.account.tags',
    'settings.account.templates',
    'settings.account.types',
    'settings.account.vendors',
    'settings.ai',
    'settings.ai.usage',
    'settings.me.ai',
    // This device; the lock screen itself is in the shell, precached.
    'settings.device',
    'settings.import',
    'settings.locations',
    'settings.location.$id.general',
    'settings.location.$id.invite',
    'settings.location.$id.members',
    'settings.location.$id.track',
    // 1.4 (D231): a location's mailbox for email-in.
    'settings.location.$id.email-in',
    // 1.x (D248): a location's Paperless-ngx connection.
    'settings.location.$id.paperless',
    // kept#624: where Print label sends a label.
    'settings.location.$id.label-webhook',
    // 1.x (D235): condition reports and one report.
    'condition-reports',
    'condition-reports.$id',
    // 1.5 (D233): a location's share links.
    'settings.location.$id.share-links',
    'settings.two-factor',
    'activity',
    'trash',
  ].map((r) => `/src/routes/_app/${r}.tsx?tsr-split=component`),
];
/**
 * Routes that keep their error screen in the route's definition, precached, so a page that can't
 * load offline still says "Needs a connection"; only the page itself is split out (TanStack's
 * default gives the error screen a precached chunk of its own). A layout's error screen covers its
 * children, which have none of their own (/admin, /settings/account, /settings/ai).
 */
const COMPONENT_ONLY_ROUTES = new Set<string>([
  '/_app/assistant/',
  '/_app/assistant/$threadId',
  '/_app/settings/connections',
  '/_app/settings/location/$id/webhooks',
  '/_app/admin',
  '/_app/settings/account',
  '/_app/settings/ai',
  '/_app/settings/me/ai',
  '/_app/settings/import',
  '/_app/settings/locations',
  '/_app/settings/location/$id/general',
  '/_app/settings/location/$id/invite',
  '/_app/settings/location/$id/members',
  '/_app/settings/location/$id/track',
  '/_app/settings/location/$id/email-in',
  '/_app/settings/location/$id/paperless',
  '/_app/settings/location/$id/label-webhook',
  '/_app/settings/location/$id/share-links',
  // 1.5 (D233): the public page of a share link reads the server only.
  '/s/$token',
  '/_app/settings/two-factor',
  '/_app/activity',
  '/_app/trash',
  '/_app/vehicles',
  '/_app/insights',
  '/_app/scan-session',
  '/_app/counts',
  '/_app/counts/$id',
  '/_app/counts/box/$id',
  '/_app/tags/$id',
]);
/**
 * On-demand chunks named by their entry module: driver.js behind the hints and the tour
 * (components/hints/driver-kit.ts; a failed import just skips the hint), and the import's CSV
 * parser. The import's worker goes to assets/household/ too (`worker` below).
 */
const ON_DEMAND_ENTRIES = [
  '/src/components/hints/driver-kit.ts',
  // 1.x (D250): the spreadsheet view; it reads and writes the server only (sheet/lazy.tsx).
  '/src/components/sheet/sheet-view.tsx',
  // #366: "Set a field…" on a place's List and Grid, staged as the spreadsheet stages it
  // (things/list-bulk-lazy.tsx); it reads and writes the server only.
  '/src/components/sheet/list-bulk.tsx',
  // #366: a thing's label as it prints, its Label card and sheet (things/label-sheet.tsx); it
  // reads the builder's dry run from the server.
  '/src/components/things/label-preview.tsx',
  // 1.x (#209): the tag picker, fetched the first time one opens (tags/lazy.tsx).
  '/src/components/tags/picker.tsx',
  '/src/components/tags/editors.tsx',
  // 1.13.0 (#270): "Turn places into boxes" and a place's own order (places/sub-places-lazy.tsx).
  '/src/components/places/sub-places.tsx',
  // #238: furniture with its compartments from a place template (places/furniture-lazy.tsx).
  '/src/components/places/furniture.tsx',
  // #238 (1.14.4): a furniture page's compartments, turned, merged or split
  // (places/compartments-lazy.tsx).
  '/src/components/places/compartments.tsx',
  // #373: a rack's elevation and a piece of gear's position sheet (places/rack-lazy.tsx).
  '/src/components/places/rack.tsx',
  // #294: several things to the Trash at once (things/bulk-trash.tsx), from a place's Select and
  // the spreadsheet; it reads and writes the server only.
  '/src/components/things/bulk-trash.tsx',
  // #296: one saved service, opened from a vehicle's Services tab (vehicles/services-tab.tsx).
  '/src/components/services/service-sheet.tsx',
  // #307: a move's contents sheets and "Printed OK?" after them (moving/sheets.tsx opens it); it
  // reads and writes the server only.
  '/src/components/moving/contents-sheets.tsx',
  // #503: a thing's Edit photos, the cover, the order and Remove (things/photo-edit-lazy.tsx); it
  // writes the server only.
  '/src/components/things/photo-edit.tsx',
  '/papaparse/papaparse.min.js',
  '/src/components/import/parse-config.ts',
];
/**
 * Shared chunks only the chunks above import: a chunk made of nothing but these modules is
 * on demand too. scripts/check-bundle.mjs fails the build if a precached chunk imports one.
 */
const HOUSEHOLD_SHARED = [
  // #366: the spreadsheet's staging, its model and its bulk dialogs, shared by the sheet and the
  // List's "Set a field…" (not lazy.tsx, which the location page loads).
  '/src/components/sheet/staging.tsx',
  '/src/components/sheet/model.ts',
  '/src/components/sheet/bulk.tsx',
  '/src/components/sheet/editors.tsx',
  '/src/components/sheet/labels.ts',
  '/src/components/services/',
  // The authenticator app's QR step and backup codes: Turn on and Sign-in and security's
  // Set up again.
  '/src/components/totp-setup.tsx',
  '/src/lib/otp.ts',
  // 1.x (#209): what only the tag picker, the tag editors and a tag's page use.
  '/src/components/tags/api.ts',
  '/src/components/tags/bulk-tags.tsx',
  '/src/components/tags/capture-tags.tsx',
  '/src/components/tags/tags-field.tsx',
  // #238: the furniture form, which Settings → Account → Templates shares (its names).
  '/src/components/places/furniture.tsx',
  '/packages/shared/src/place-templates.ts',
  '/packages/shared/src/compartments.ts',
  // Account settings' registry lists (and a tag's page, which shares one of its helpers).
  '/src/components/registries/registry-list.tsx',
  '/src/components/agenda/agenda-row.tsx',
  '/src/components/schedules/complete-sheet.tsx',
  '/src/components/schedules/labels.tsx',
  '/src/components/schedules/list-query.ts',
  '/src/components/schedules/schedule-row.tsx',
  '/src/components/schedules/schedule-sheet.tsx',
  '/src/components/schedules/snooze-sheet.tsx',
  // AI settings and usage (Settings, Me and admin); ai-line and call-detail stay precached.
  '/src/components/ai/advanced.tsx',
  '/src/components/ai/call-filters.tsx',
  '/src/components/ai/call-list.tsx',
  '/src/components/ai/cap-suggest.tsx',
  '/src/components/ai/data-use-note.tsx',
  '/src/components/ai/disclosure.tsx',
  '/src/components/ai/key-scope.tsx',
  '/src/components/ai/model-picker.tsx',
  '/src/components/ai/paste-key.tsx',
  '/src/components/ai/prices.tsx',
  '/src/components/ai/recommended.tsx',
  '/src/components/ai/search-by-name.tsx',
  '/src/components/ai/settings-page.tsx',
  '/src/components/ai/usage-charts.tsx',
  '/src/components/ai/usage-page.tsx',
  '/src/components/ai/usage-totals.tsx',
  '/src/components/ai/what-uses-ai.tsx',
  '/src/components/location-settings.tsx',
  // The assistant, shared by its sheet and its two pages. Not dictation.ts,
  // which Capture's precached name field uses too, nor store/open/button/host (entry chunk).
  ...[
    'answer.tsx',
    'composer.tsx',
    'confirm-card.tsx',
    'confirm-rows.ts',
    'context-chip.tsx',
    'context.ts',
    'conversation.tsx',
    'icons.tsx',
    'link-only-markdown.tsx',
    'panel.tsx',
    'sheet.tsx',
    'thread.tsx',
    'threads-list.tsx',
    'use-turn.ts',
  ].map((f) => `/src/assistant/${f}`),
  '/src/api/assistant/queries.ts',
  // Shared by step 4's thing sections and a vehicle's tabs, which now load as two
  // on-demand chunks: the schedules section, gated money, and matchSchedules for Log a service.
  '/src/components/things/schedules-section.tsx',
  '/src/components/money/gated.tsx',
  '/packages/shared/src/services.ts',
  // visx and the d3 it brings, shared by the vehicle and fuel charts.
  '/src/components/charts/kit.tsx',
  // The charts' loader and "Show as table", shared by a vehicle's tabs and Insights (1.x, D234).
  '/src/components/charts/lazy.tsx',
  '/src/components/charts/chart-table.tsx',
  '/node_modules/@visx/',
  '/node_modules/d3-',
  '/node_modules/internmap/',
  '/node_modules/classnames/',
  '/node_modules/react-use-measure/',
  // The location map's engine and three.js (1.x, D237), if the bundler splits them out.
  '/src/map/',
  '/node_modules/three/',
  '/packages/shared/src/map.ts',
  '/packages/shared/src/map-shapes.ts',
  // A floor plan's geometry (1.14.3, D266): only the map's review and the server use it.
  '/packages/shared/src/floor-plan.ts',
  // @visx/text's CSS calc() reducer.
  '/node_modules/balanced-match/',
  '/node_modules/reduce-function-call/',
  '/node_modules/math-expression-evaluator/',
  '/node_modules/reduce-css-calc/',
  // An on-demand entry that an on-demand chunk also imports statically gets a chunk without a
  // facade, which ON_DEMAND_ENTRIES and HOUSEHOLD_SECTIONS can't name, so it was precached: a
  // rack (furniture and the map import its caption) and "Keep at least" (Consumables' list).
  '/src/components/places/rack.tsx',
  '/src/components/consumables/stock.household.tsx',
  '/packages/shared/src/consumables.ts',
  // What only server-reading screens import, each in a chunk of its own that no precached chunk
  // loads (1.14.16, 70 KiB out of the precache): AI's spending caps (AI settings, a location's
  // Track); the assistant's threads list with its search field; a share link's page (the public
  // page and Settings' preview); a vehicle's and the fuel log's words; the import's file parser
  // (the import, a vehicle's fuel import); Admin's Home Assistant backups; the authenticator's
  // setup; the export's, condition reports' and counts' own helpers.
  '/src/components/ai/caps.tsx',
  '/src/api/assistant/paths.ts',
  '/packages/shared/src/assistant.ts',
  '/react-aria-components/dist/private/SearchField.mjs',
  '/react-aria/dist/private/searchfield/',
  '/react-aria/dist/private/intl/searchfield/',
  '/react-stately/dist/private/searchfield/',
  '/src/components/sharelinks/shared-view.tsx',
  '/src/components/vehicles/words.tsx',
  '/src/components/vehicles/consumption.ts',
  '/src/components/fuel/labels.tsx',
  '/packages/shared/src/fuel.ts',
  '/packages/shared/src/decimal.ts',
  '/src/components/import/parse.ts',
  '/src/components/import/memory-list.ts',
  '/packages/shared/src/homebox.ts',
  '/packages/shared/src/csv-import.ts',
  '/src/components/ops/ops-words.ts',
  '/src/components/ops/kit-download.tsx',
  '/src/components/ops/home-assistant-backups.tsx',
  '/src/components/confirm-address-first.tsx',
  '/src/components/export/labels.ts',
  '/src/components/condition/labels.ts',
  '/packages/shared/src/condition.ts',
  '/src/api/counts/',
  '/src/components/private-address-link.tsx',
];
const chunkFileName = (chunk: { facadeModuleId: string | null; moduleIds: string[] }) => {
  // Named by language, which the service worker reads back (cataloguesToKeep, sw-routes.ts).
  const language = /\/locales\/([a-z]{2})\/messages\.po$/.exec(chunk.facadeModuleId ?? '')?.[1];
  if (language) return `assets/locales/${language}-[hash].js`;
  if (
    HOUSEHOLD_SECTIONS.some((m) => chunk.facadeModuleId?.endsWith(m)) ||
    HOUSEHOLD_ROUTES.some((r) => chunk.facadeModuleId?.endsWith(r)) ||
    ON_DEMAND_ENTRIES.some((m) => chunk.facadeModuleId?.endsWith(m)) ||
    (!chunk.facadeModuleId &&
      chunk.moduleIds.length > 0 &&
      chunk.moduleIds.every((id) => HOUSEHOLD_SHARED.some((m) => id.includes(m))))
  )
    return 'assets/household/[name]-[hash].js';
  if (
    chunk.facadeModuleId?.includes(LUCIDE_ICON) ||
    chunk.moduleIds.some((id) => id.endsWith(LUCIDE_DYNAMIC))
  )
    return 'assets/icons/[name]-[hash].js';
  return 'assets/[name]-[hash].js';
};

// The router plugin must run before react() so it can split route files (TanStack docs).
export default defineConfig(({ command }) => ({
  // Relative in a build (D273): index.html's <base href> decides where the assets are, `/` on
  // every install and the ingress prefix inside Home Assistant (apps/server/src/http/web.ts);
  // chunks load relative to their own module. The dev server and the Try build keep absolute ones.
  base: TRY ? TRY_BASE : command === 'build' ? './' : '/',
  plugins: [
    tanstackRouter({
      target: 'react',
      autoCodeSplitting: true,
      quoteStyle: 'single',
      codeSplittingOptions: {
        splitBehavior: ({ routeId }) =>
          COMPONENT_ONLY_ROUTES.has(routeId) ? [['component']] : undefined,
      },
    }),
    react(),
    lingui({ configPath }),
    babel({ presets: [linguiTransformerBabelPreset({ linguiConfig }, { configPath })] }),
    tailwindcss(),
    whatsNewPlugin({
      version: KEPT_VERSION ?? '0.0.0-dev',
      changelog: CHANGELOG,
      // A release image's build fails on a highlight's missing media; a demo shows its icon.
      strict: process.env.VITE_KEPT_DEMO !== '1',
    }),
    ...(TRY ? [tryHtml()] : []),
    // The service worker: src/sw.ts is
    // built to dist/sw.js with the precache manifest injected. The precache is the shell, the
    // fonts Kept renders (Latin, Cyrillic and Arabic), the icons and the scanner's wasm, so capture and scan
    // work offline (D101). Never /api or /f: authenticated responses stay out of the Cache API
    // (D181, sw.ts). scripts/check-bundle.mjs holds its size budget.
    // Not in the Try build (D246): see TRY above.
    !TRY &&
      serwist({
        swSrc: 'src/sw.ts',
        swDest: 'sw.js',
        globDirectory: 'dist',
        injectionPoint: 'self.__SW_MANIFEST',
        rollupFormat: 'iife',
        // The default is only '**/*.{js,css,html}', which leaves out the fonts and the wasm.
        globPatterns: ['**/*.{js,css,html,woff2,wasm,svg,png,webmanifest}'],
        globIgnores: [
          // Cached when first used (sw.ts): lucide's icons and its DynamicIcon map. The catalogues
          // are listed, and sw.ts keeps them out of the precache.
          'assets/icons/**',
          'assets/household/**',
          'sw.js',
          // What's new's pictures and clips (whats-new-plugin.ts): fetched when the card opens.
          'whats-new/**',
          // Font subsets no language of Kept's needs: they are Latin-script (Vietnamese among them,
          // whose subset is precached so it reads right offline), Arabic (D204) and Cyrillic
          // (Russian, Ukrainian). cyrillic-ext holds no Russian or Ukrainian letter, and the ₴ it
          // holds also comes in latin-ext, which is declared later and so is what's used; ₽ is in
          // latin-ext alone.
          'assets/ibm-plex-*-{cyrillic-ext,greek}-*.woff2',
        ],
      }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  // No data: URIs: the server's CSP is `default-src 'self'` (http/app.ts), which blocks inlined
  // fonts and images. Every asset ships as its own fingerprinted file under /assets/.
  build: {
    assetsInlineLimit: 0,
    // A chunk loaded on demand from assets/household/ isn't preloaded with its dependencies: their
    // names would sit in the precached chunk that imports it (about 5 KB for T26's screens, which
    // the precache budget can't spare), and the chunk is fetched once, then cached (sw.ts). Its
    // CSS is kept: the preload is the only thing that loads it (driver.js's, for the hints).
    modulePreload: {
      resolveDependencies: (filename, deps, { hostType }) =>
        hostType === 'js' && filename.startsWith('assets/household/')
          ? deps.filter((d) => d.endsWith('.css'))
          : deps,
    },
    rolldownOptions: {
      output: {
        chunkFileNames: chunkFileName,
        // driver.js's CSS goes with its chunk (ON_DEMAND_ENTRIES), and the map's and the graph's
        // with their own.
        assetFileNames: (asset) =>
          asset.names.some(
            (n) =>
              n.startsWith('driver-kit') || n.startsWith('map-view') || n.startsWith('graph-view'),
          )
            ? 'assets/household/[name]-[hash][extname]'
            : 'assets/[name]-[hash][extname]',
      },
    },
  },
  // The import's CSV worker (components/import/parse.ts) is on demand like the import itself, and
  // so is the scan sessions' decoder (camera/scan.worker.ts, #168): cached on first use; where it
  // can't load (offline before its first use), the scanner decodes on the main thread.
  worker: {
    rolldownOptions: {
      output: {
        entryFileNames: 'assets/household/[name]-[hash].js',
        chunkFileNames: 'assets/household/[name]-[hash].js',
      },
    },
  },
  // @kept/shared reads process.env.KEPT_VERSION for the server; the browser has no `process`, so
  // the build inlines it. The image's build sets it to the release's version (Dockerfile, D148),
  // so the client and its sync clientVersion say the real one; unset, KEPT_VERSION falls back to
  // 0.0.0-dev as on the server (a demo build reads the release tag: demoVersion above).
  define: {
    'process.env.KEPT_VERSION': KEPT_VERSION ? JSON.stringify(KEPT_VERSION) : 'undefined',
  },
}));

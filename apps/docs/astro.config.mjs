// Kept's documentation site (D102, D199): Starlight, built to static files in dist/.
//
// The locales are in src/locales.mjs: English at the root and complete; every other language has
// its own copy of the user, admin and install pages, Arabic right to left. What stays in English
// (the reference, developer and maintainer pages) falls back under Starlight's own "not translated
// yet" notice.
//
// The API reference is generated at build time from Kept's own OpenAPI document
// (scripts/openapi.ts, no database needed), into the git-ignored openapi/kept.json. The
// configuration reference is generated from the server's env schema into a committed page
// (scripts/env-reference.ts) so a drift check can compare them.
//
// The look is Kept's own kit (D131, D132, D135): the app's design tokens are loaded from
// apps/web/src/styles/tokens.css itself, so the docs and the app share one set of colours in both
// themes; src/styles/kept.css maps Starlight onto them, and the site title and the landing hero
// are component overrides (src/components/), as is the language menu (a flag beside each
// language, and a disclosure of links instead of Starlight's native <select>). Screenshots on
// the landing page are the app's demo build (fixture data, the Arabic household on Arabic pages),
// committed as small WebP files in src/assets/screens/.
//
// A link to the site shares as a card (src/route-data.ts): the image is public/social-card.png
// (public/social-card-ar.png on Arabic pages), drawn by scripts/render-social-preview.mjs.
//
// /try/map/ (D241) is the app's 3D map with a sample home: the engine, three.js and the map's
// .glb models are bundled from apps/web/src/map into that page's own chunk and assets, never
// loaded by any other page.
//
// /try/kept/ (D246) opens the whole app with a sample household: the web app's demo build, built by
// scripts/try-app.ts (run by `build`) into public/try/kept/app/ under this site's base, a page of
// its own that no other page loads anything from.
//
// Nothing here loads a remote font, script or stylesheet. Astro's telemetry is turned off by the
// package scripts (ASTRO_TELEMETRY_DISABLED=1), so a build makes no network call at all.
//
// Publishing (D199, .github/workflows/docs.yml): the site lives at https://keptinventory.info/, the
// GitHub Pages custom domain of keptinventory/kept (D245). The workflow
// passes that origin and base path as KEPT_DOCS_SITE and KEPT_DOCS_BASE; a local build has neither
// and is served from `/`.
//
// The sitemap is @astrojs/sitemap configured here rather than Starlight's own copy (Starlight adds
// its own only when none is configured): the same per-locale alternates, but only the pages that
// exist in their language. A locale's page that has no file of its own is the English text, so it
// stays out of it and its canonical link names the English page
// (src/route-data.ts, which keeps the hreflang alternates to the same pages). The 404 page is out.
import { existsSync, readdirSync } from 'node:fs';
import { satteri } from '@astrojs/markdown-satteri';
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import { defineConfig } from 'astro/config';
import { defineMdastPlugin } from 'satteri';
import starlightLinksValidator from 'starlight-links-validator';
import starlightOpenAPI, { openAPISidebarGroups } from 'starlight-openapi';
import { locales } from './src/locales.mjs';
import { sidebarLabels } from './src/sidebar-labels.mjs';

const site = process.env.KEPT_DOCS_SITE || undefined;
const base = process.env.KEPT_DOCS_BASE || '/';
const prefix = base.replace(/\/+$/, '');

/**
 * The pages each language has of its own, as paths under its folder ('' is the landing page),
 * by locale code. English is the root folder, so every page of its own is in the sitemap.
 */
const ownPages = Object.fromEntries(
  Object.keys(locales)
    .filter((code) => code !== 'root')
    .map((code) => {
      const folder = new URL(`./src/content/docs/${code}/`, import.meta.url);
      const files = existsSync(folder) ? readdirSync(folder, { recursive: true }) : [];
      return [
        code,
        new Set(
          files
            .filter((file) => /\.mdx?$/.test(file))
            .map((file) => file.replaceAll('\\', '/').replace(/(^|\/)index\.mdx?$|\.mdx?$/, '')),
        ),
      ];
    }),
);

/** Whether a built page belongs in the sitemap: its own language's text, and not the 404 page. */
function inSitemap(page) {
  let path = new URL(page).pathname;
  if (prefix && path.startsWith(`${prefix}/`)) path = path.slice(prefix.length);
  const [first = '', ...rest] = path.replace(/^\/+|\/+$/g, '').split('/');
  if (first === '404') return false;
  if (Object.hasOwn(ownPages, first)) return ownPages[first].has(rest.join('/'));
  return true;
}

// Pages link to each other as `/install/compose/`. Astro doesn't add the base path to Markdown
// links, so under a base this adds it, before the link check reads them (the check expects
// links that include the base).
const baseLinks = defineMdastPlugin({
  name: 'kept-base-links',
  link(node, ctx) {
    const url = node.url;
    if (url.startsWith('/') && !url.startsWith('//') && !url.startsWith(`${prefix}/`)) {
      ctx.setProperty(node, 'url', `${prefix}${url}`);
    }
  },
});

/**
 * A sidebar group with its label in every language (src/sidebar-labels.mjs, by the site's code for
 * the language), handed to Starlight by each language's BCP-47 tag (`zh` is `zh-CN`).
 */
const group = (label, items, extra = {}) => {
  const labels = sidebarLabels[label];
  if (!labels) throw new Error(`no sidebar labels for the group "${label}"`);
  const translations = Object.fromEntries(
    Object.entries(labels).map(([code, text]) => [locales[code]?.lang ?? code, text]),
  );
  return { label, translations, items, ...extra };
};
/** A page in the sidebar, under its own title. */
const page = (slug) => slug;
/** A group filled from a directory, in each page's `sidebar.order`. */
const dir = (directory) => [{ autogenerate: { directory } }];

// Four audiences: people who use Kept, people who run it, people who build
// on it, and people who maintain it. Pages keep their URLs (install/, admin/, reference/); the
// sidebar groups them by who reads them.
const sidebar = [
  group('Use Kept', [
    group('Install', dir('install')),
    page('users/getting-started'),
    page('users/features'),
    page('users/first-run'),
    page('users/home'),
    page('users/everyday-use'),
    page('users/photos-paperwork'),
    page('users/short-ids'),
    page('users/things'),
    page('users/spreadsheet'),
    page('users/locations'),
    page('users/modules'),
    page('users/search'),
    page('users/reminders'),
    page('users/vehicles'),
    page('users/tags'),
    page('users/location-map'),
    page('users/graph'),
    page('users/map-shapes'),
    page('users/room-photos'),
    page('users/scanning-sessions'),
    page('users/counts'),
    page('users/lending'),
    page('users/kits'),
    page('users/sharing'),
    page('users/moving'),
    page('users/condition-reports'),
    page('users/phone-app'),
    page('users/sign-in-security'),
    page('users/ai-providers'),
    page('admin/ollama'),
    page('users/mcp-clients'),
    page('users/home-assistant'),
    page('users/dashboards'),
    page('users/paperless'),
    page('users/import-export'),
    page('users/insights'),
    page('users/reports'),
    page('users/webhooks'),
    page('users/label-webhook'),
    page('integrations'),
    group('Backups and restore', [
      page('admin/backups'),
      page('admin/restore'),
      page('admin/read-with-restic'),
      page('admin/move-server'),
    ]),
    page('users/troubleshooting'),
    page('users/faq'),
    page('users/glossary'),
  ]),
  group('Run Kept', [
    page('reference/configuration'),
    page('admin/upgrades'),
    page('admin/verify-release'),
    page('admin/observability'),
    page('admin/monitoring'),
    page('admin/recovery-kit'),
    page('admin/security-model'),
    page('admin/storage'),
    page('admin/notifications'),
    page('admin/cli'),
    page('admin/troubleshooting'),
    page('admin/uninstall'),
  ]),
  group('Build on Kept', [
    page('developers/contributing'),
    page('developers/architecture'),
    page('developers/monorepo'),
    page('developers/local-setup'),
    page('developers/data-model'),
    page('developers/rls'),
    page('developers/migrations'),
    page('developers/auth'),
    page('developers/security'),
    page('developers/api'),
    page('developers/offline-sync'),
    page('developers/ai-providers'),
    page('developers/mcp'),
    page('developers/i18n-rtl'),
    page('developers/ui-kit'),
    page('developers/add-a-shape'),
    page('developers/testing'),
    page('developers/feature-walkthrough'),
  ]),
  group('Maintain Kept', [
    page('maintainers/releasing'),
    page('maintainers/signing'),
    page('maintainers/changelog'),
    page('maintainers/triage'),
    page('maintainers/security'),
    page('maintainers/cla'),
    page('maintainers/decisions'),
    page('maintainers/runbooks'),
  ]),
];

export default defineConfig({
  site,
  base,
  markdown: { processor: satteri({ mdastPlugins: prefix ? [baseLinks] : [] }) },
  // Try the map (D241, src/components/try-map/) bundles the app's own map, which imports
  // @kept/shared; that reads process.env.KEPT_VERSION for the server, and a browser has no
  // `process` (apps/web/vite.config.ts does the same).
  vite: { define: { 'process.env.KEPT_VERSION': 'undefined' } },
  integrations: [
    sitemap({
      filter: inSitemap,
      i18n: {
        defaultLocale: 'root',
        locales: Object.fromEntries(
          Object.entries(locales).map(([code, { lang }]) => [code, lang]),
        ),
      },
    }),
    starlight({
      title: 'Kept',
      description:
        'A self-hosted, open-source inventory of everything you own and where it is. Built-in AI assistant and MCP server.',
      logo: { src: './src/assets/logo.svg', alt: 'Kept' },
      favicon: '/favicon.svg',
      defaultLocale: 'root',
      locales,
      components: {
        SiteTitle: './src/components/SiteTitle.astro',
        Hero: './src/components/Hero.astro',
        LanguageSelect: './src/components/language/LanguageSelect.astro',
        Search: './src/components/Search.astro',
      },
      // The share card: og:image and twitter:image (absolute, from `site` and `base`), og:locale
      // per language, og:type website on the landing pages.
      routeMiddleware: './src/route-data.ts',
      customCss: [
        '@fontsource/ibm-plex-sans/400.css',
        '@fontsource/ibm-plex-sans/500.css',
        '@fontsource/ibm-plex-sans/600.css',
        '@fontsource/ibm-plex-sans-arabic/400.css',
        '@fontsource/ibm-plex-sans-arabic/600.css',
        '@fontsource/ibm-plex-mono/400.css',
        '@fontsource/ibm-plex-mono/600.css',
        '../web/src/styles/tokens.css',
        './src/styles/kept.css',
      ],
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/keptinventory/kept' },
        { icon: 'discord', label: 'Discord', href: 'https://discord.gg/g4WCXPfuNv' },
      ],
      plugins: [
        // fr/de/it are fallback pages by design, so links into them must not fail. The API
        // reference is injected routes the validator can't see, so links to it aren't checked
        // (findings 2 and 3). Under a base path, a root-relative link without the base
        // can only be a landing page's hero action (frontmatter, which baseLinks can't reach;
        // Hero.astro adds the base when it renders them): those are checked by a build without a
        // base (`pnpm docs:build` locally), not by this one.
        starlightLinksValidator({
          errorOnFallbackPages: false,
          // Try Kept's app (D246) is a static page in public/, not a content page.
          exclude: ({ link }) =>
            link.startsWith(`${prefix}/try/kept/app/`) ||
            link === `${prefix}/api/` ||
            link.startsWith(`${prefix}/api/`) ||
            (prefix !== '' && link.startsWith('/') && !link.startsWith(`${prefix}/`)),
        }),
        starlightOpenAPI([
          {
            base: 'api',
            schema: './openapi/kept.json',
            sidebar: { label: 'API reference' },
          },
        ]),
      ],
      sidebar: [...sidebar, ...openAPISidebarGroups],
    }),
  ],
});

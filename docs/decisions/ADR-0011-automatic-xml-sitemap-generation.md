# ADR-0011: Automatic XML sitemap generation

- **Status:** Accepted
- **Date:** 2026-11-10

## Context

Shorty builds static websites from project pages. Search engines benefit from an XML sitemap that makes relevant page URLs discoverable. Sitemap membership is independent of a site's navigation structure: a page may be absent from menus and still belong in the sitemap.

Sitemap inclusion is also distinct from whether a search engine is allowed to index a page.

## Decision

- Shorty generates an XML sitemap automatically as part of the build.
- Pages are included by default. A page may opt out with `sitemap: false` in its page data.
- `noindex: true` is a separate page property that emits a robots `noindex` directive and excludes the page from the sitemap. `noindex` takes precedence over sitemap inclusion.
- Sitemap generation is based on the project's page information, not on navigation menus.
- The sitemap feature does not require manual generation or maintenance by the developer.
- The absolute HTTP(S) base URL is configured as `site.url`; Shorty does not infer a domain.
- The build and `sitemap.xml` use the same page-to-output mapping. Pages use `<page-id>.html` by default. When `site.homePage` selects an existing internal page ID, that page is written only as `index.html` and its sitemap location is the website base URL with a trailing slash, including any configured subpath. Unknown IDs and output collisions are rejected. Sitemap inclusion rules apply equally to the home page.
- Optional `publicPath` in the page data maps a page without a home or error assignment to a directory URL and its `index.html` output. The sitemap resolves that directory URL against the configured base, preserving any deployment subpath. Validation and build reject invalid paths, reserved asset paths and duplicate outputs.
- URL components are encoded and XML special characters are escaped.
- The optional `site.notFoundPage` assignment writes `404.html` without a public page URL. It enforces `noindex` and sitemap exclusion even when page data requests inclusion.
- When a regular page layout calls `shorty_seo()`, the canonical URL and Open Graph URL use the same public URL as the sitemap mapping, independent of sitemap inclusion.

Custom canonical overrides and multilingual sitemaps remain outside the helper’s scope.

## Consequences

- Sitemap generation is a standard build capability.
- Navigation and sitemap membership remain independent.
- Projects can exclude individual pages without maintaining a separate sitemap file.
- The page data model can evolve; Shorty should not impose unrelated business-specific content structures.

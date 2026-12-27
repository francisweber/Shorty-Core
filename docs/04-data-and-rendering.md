# 4. Data and rendering

## 4.1 Core rule

**Components must not need to know where their data comes from.**

A component receives a defined data structure. In v1, Shorty loads that data from the project's JSON files, validates it against the relevant schema, and passes it explicitly to the template. Components do not load external data sources themselves.

For example, a reference component may receive a title, description, location, service/category, date or period, main image, before/after images, and a link.

The source could change in a later, concrete integration, provided the normalized data structure remains compatible. For v1, JSON files are the only required content source; a generic provider framework is not a goal.

## 4.2 Initial source: JSON

The first implementation uses JSON as the content source.

The internal page ID links the template to its data independently of the output filename. The template controls composition and order. The page JSON holds metadata, while each file-backed component instance has its own JSON file.

```text
pages/
├── home/home.tpl
└── not-found/not-found.tpl

data/
├── shared.json (optional)
└── pages/
    ├── home/
    │   ├── page.json
    │   └── components/
    │       ├── gallery-main.json
    │       ├── gallery-references.json
    │       └── teaser-intro.json
    └── not-found/page.json

components/
├── gallery/
│   ├── gallery.json
│   ├── gallery.tpl
│   └── gallery.scss
└── teaser/
    ├── teaser.json
    ├── teaser.tpl
    └── teaser.scss
```

The page template controls composition and order directly:

```twig
{% extends 'layouts/default.tpl' %}

{% block content %}
    {{ component('teaser', 'teaser-intro') }}
    {{ component('gallery', 'gallery-main') }}
    {{ component('gallery', 'gallery-references') }}
{% endblock %}
```

The second argument is the stable component instance ID and matches the JSON filename without the extension. The component helper resolves the component type and the corresponding instance data within the active page's data directory, validates the data against the component type's JSON Schema contract, and passes it explicitly to the component template.

The same component type can be used multiple times on a page with different instance IDs and data. Instance IDs are meaningful identifiers, not random values generated during rendering, and are not automatically used as HTML `id` attributes.

The `page.json` file contains page-level properties and configuration, such as the page title, selected layout, metadata, and SEO settings. It does not assemble the page from a JSON list of components; the page template remains authoritative for structure and order.

The page data structure is not a rigid, universally prescribed content model. Projects may extend it as their requirements evolve. Shorty defines and validates the technical conventions it needs, while project-specific properties remain possible. Content belongs where the project actually needs it, commonly in the relevant page or component instance. Page IDs, component type IDs, component instance IDs, and language identifiers must remain stable and meaningful so that developers and future tooling can locate the correct source data.

### Initial implemented build convention

The first platform build implementation uses `pages/<page-id>/<page-id>.tpl` for each page template and `data/pages/<page-id>/page.json` for its page context. Component instance files use `data/pages/<page-id>/components/<instance-id>.json`. The `shorty build` command discovers page directories, requires the matching template and page JSON, validates page metadata and component instances actually rendered through `component()`, and writes `<page-id>.html` files to the configured output directory by default. SCSS for used components is compiled into `assets/shorty.css`; their optional JavaScript modules are copied with local JavaScript dependencies and loaded from page-specific native ES-module entry points. The configured project `assets/` tree is copied under `assets/` in the configured output directory; non-partial SCSS files are compiled beside their source-relative paths there and linked into every page. Global JavaScript is copied with its relative files and may be included by page templates. The build also writes `sitemap.xml` to the configured output directory. The build and sitemap share the same page output mapping.

Put project-wide content in an optional `shared.json` in the configured data directory (normally `data/shared.json`). The file must contain a JSON object. Shorty reads it once per build and exposes it as `shared` in page templates, layouts, and the development showcase. Without the file, `shared` is empty. The file is validated by `shorty validate` and is a source file, not a published asset.

Page data remains under `page`. To pass shared content to a component, use the existing direct-data form, for example `{{ component('contact', shared.contact, 'footer-contact') }}`. The component receives the supplied fields under `data` and validates them against its existing schema. Page-local instance files and their two-argument calls remain supported.

New projects assign `home` and `not-found` in `shorty.config.json`. Existing projects without these assignments keep their original filenames, including `home.html` for a page named `home`.

With optional `site.homePage`, the selected internal page ID keeps its existing template and data paths. The build writes only `index.html` for that page. Its public URL is the website base `site.url` with a trailing slash, including any deployment subpath. Other pages keep their existing output paths. Validate and build reject an unknown home page ID or a collision with a separate `index` page. In local development, `/` serves `index.html` and returns 404 if that file is missing. Projects without `site.homePage` retain the existing preview fallback. Explicit links and canonical tags are rendered as authored.

The integrated project preview in Figma Importer 0.1.2 reserves `dist/index.html` for its overview. It cannot share that file with a website home page. Keep that workflow on its verified Core revision with classic page filenames. External tools consuming [build JSON v1](06-machine-readable-tooling-contracts.md#67-json-result-envelope) should use the reported filenames and keep review pages outside the production directory.

A page without a home or error assignment may set `publicPath` in its `page.json`, for example `"/references/example/"`. The build writes `references/example/index.html` without an additional `<page-id>.html` for that page. The development server serves the trailing-slash URL. The sitemap appends the same path to `site.url`, including any deployment subpath. Output checks in external tools must account for all configured routes.

Shorty adjusts generated CSS, module and `image()` URLs for the output directory depth. For URLs authored in regular page templates and layouts, `assetBase` is an empty string at the output root and a relative prefix on nested pages. For example, `{{ assetBase }}assets/images/logo.svg` becomes `../../assets/images/logo.svg` at `/references/example/`. Components that need project-authored URLs can receive them as data. Shorty leaves explicit links, canonical tags and asset references in authored markup as written.

In production, Shorty appends a content-derived `?v=<hash>` to stylesheet links it generates for the component bundle, compiled project SCSS, and copied project CSS. The version is computed from the final CSS bytes, so unchanged output keeps the same URL. CSS filenames and relative paths inside the stylesheets stay the same. Development builds and references written directly in templates keep their existing URLs. When publishing a build, deploy the assets before switching the HTML to the new versions.

### Individual component CSS

Run `npm exec -- shorty build --component-css` to also write `assets/component-<id>.css` inside the configured production output directory. The ID comes from the registered component directory. Shorty emits a file for each component actually rendered in the build, including nested components, and writes an empty file if a used component emits no CSS. The additional output uses the same Sass compilation and asset paths as `assets/shorty.css`. The existing bundle and stylesheet links in generated pages stay the same.

A consuming system can load the individual files in the same component ID order as the bundle (ascending JavaScript `localeCompare` order), then load the usual global stylesheets in their existing order, including the project Foundation where applicable. When using the individual files, omit the bundle from that page. Keep the structure under `assets/` so relative paths resolve to the same files. Individual exports contain the CSS produced by each component entry point, including CSS from its Sass imports. The export covers rendered components and uses the existing component IDs as the file mapping.

The opt-in build reports collisions with project assets at the generated paths. Each successful build replaces the output directory, removing exports for unused components and, when run without the option, all previously generated individual stylesheets. A failed build retains the last successful output.

### Website 404 page

`site.notFoundPage` selects a regular project page for `404.html`. Without that setting even a page named `not-found` retains its ordinary route. Shorty adds no navigation entry. The assigned page always has effective `noindex` and stays out of the sitemap. `shorty_seo()` emits only the available title and description, without canonical or Open Graph tags. Handwritten metadata remains project-owned.

The browser keeps the unknown request URL. On this page `assetBase` is `/` in development and the deployment path from `site.url` in production, e.g. `/portfolio/`. Generated stylesheet, module and responsive image URLs use this prefix, including every `srcset` candidate. Use it for local favicon links, navigation and form actions. Pass project URLs as explicit component data, for example:

```twig
{{ component('nav', { home: assetBase, logo: assetBase ~ 'assets/images/logo.svg' }, 'error-nav') }}
```

This example assumes the home page is at the site root. Otherwise append its actual path, e.g. `assetBase ~ 'home.html'`. Keep local fragments such as `#info` and external URLs unchanged. Relative backgrounds, fonts and module imports resolve against their own CSS or JavaScript files.

`shorty serve` returns the error document with HTTP 404 and Live Reload for missing page URLs, without redirecting. Missing assets and technical endpoints keep their own responses. A direct request for `/404.html` returns HTTP 200.

In production configure the host to serve the document internally with status 404. For Apache use `ErrorDocument 404 /404.html` at the domain root or `ErrorDocument 404 /portfolio/404.html` for a deployment under `/portfolio/`. Keep missing asset responses separate. Shorty writes no server configuration. For a CMS, use the rendered page as the design reference for its native 404 handler.

### Optional SEO and Open Graph metadata

To opt in, place `{{ shorty_seo() }}` once in the base layout's `<head>` and remove the corresponding hand-authored tags from that layout. Layouts without this call keep their existing metadata and canonical tags. The synthetic component showcase has no public SEO URL.

- **Title and description** resolve in order from `page.seo.title` and `page.seo.description`, the existing `page.title` and `page.description`, then `shared.seo.title` and `shared.seo.description`. Each field falls back independently. The renderer omits absent title and description fields.
- **Canonical and `og:url`** on regular pages use the same public route and `site.url` as the sitemap, including the home page, custom paths and deployment subpaths.
- **Sharing image** comes from `page.seo.image` or `shared.seo.image`. A page image replaces the entire shared object. Supply `url`, positive integer pixel dimensions `width` and `height`, and nonempty descriptive `alt` text. Absolute HTTP(S) URLs and deployment-relative asset paths such as `assets/social/cover.jpg` are accepted. A single leading slash on a local path still resolves under the deployment base. Use a published asset with the supplied dimensions.
- **Open Graph** is emitted when a resolved Open Graph title, public URL and valid sharing image are available. The type is `website`. For each of `title` and `description`, Shorty first looks in `page.seo.openGraph`, then in `shared.seo.openGraph`, then uses the corresponding resolved SEO value. Set either field independently. These overrides affect only the social tags. If no description resolves, Shorty omits `og:description`. Explicit values must be nonempty strings. The [Open Graph text schema](../schemas/page-data.schema.json#/$defs/openGraphText) describes the opt-in object for tooling.

SEO values used by the helper are validated during rendering. Errors identify the page and field and preserve the last successful build. `shorty validate` keeps its existing scope. Schema.org JSON-LD remains open for later work.

### Sitemap and indexing

Automatic XML sitemap generation is part of every successful build. The project configuration must provide an absolute HTTP(S) base URL as `site.url`; initialization deliberately uses an empty placeholder that must be replaced before validation or build. Shorty derives sitemap entries from discovered pages and their public paths, independently of navigation. Regular pages are included by default. The assigned error page is always excluded. In `data/pages/<page-id>/page.json`, optional `sitemap: false` excludes that page, while `noindex: true` emits `<meta name="robots" content="noindex">` and excludes the page regardless of `sitemap`. The sitemap is written inside the build staging output and promoted with the rest of the output, so a failed build retains the last successful output. URL components are encoded and XML special characters escaped.

`shorty serve` sends `X-Robots-Tag: noindex` on HTML responses. Assets, redirects and the live-reload event stream keep their own headers. This HTTP policy applies at serve time. Configure the equivalent header at the hosting layer for statically hosted previews.

Navigation data is maintained separately from page discovery. Project-authored navigation uses explicit URLs for internal pages, external websites, and local assets. Automatic resolution of navigation references remains a future design described in [ADR-0012](decisions/ADR-0012-navigation-link-model.md).


### Future direction: multilingual pages and page data

A logical page has a stable identity across language versions, while its content, URL/slug, and language-specific metadata may differ. A page does not have to exist in every configured language. The page template may be shared across language versions when the composition is the same; if a language genuinely needs a different composition, a language-specific template override may be considered. Missing content must not silently be copied from another language.

The page data organization must keep language-specific page properties and component-instance data associated with the relevant language. A representative structure is:

```text
pages/
└── services/
    └── services.tpl
data/
└── pages/
    └── services/
        ├── de/
        │   ├── page.json
        │   └── components/
        │       └── teaser-intro.json
        └── en/
            ├── page.json
            └── components/
                └── teaser-intro.json
```

The precise language configuration, URL strategy, canonical and hreflang generation, and multilingual sitemap details remain to be specified during implementation. The architecture must preserve the distinction between a logical page and its language-specific representation.

### Future direction: navigation data and language resolution

Navigation is a registered component and is included at the layout, page, or component level, depending on its purpose. Global navigation instances are referenced by the layout configuration; page-specific navigation is included by the page template; a component may include a navigation component as part of its own composition. All use the same component system.

A layout configuration identifies global navigation instances and their layout positions, rather than embedding menu content. Positions and navigation references are optional. If a position is not configured, Shorty renders nothing there. The same navigation instance may be reused by multiple layouts.

Navigation data is authored separately from the discovered page list. A shared instance can store language-specific data files, for example `data/shared/components/navigation-main/de.json` and `en.json`. Shorty chooses the file matching the active language. No fallback to another language is performed when the file is missing; the navigation is omitted for that language and an informational message is written to the build log. The build continues.

Navigation items may refer to stable logical page IDs or explicit URLs. An internal reference is resolved against the active language. If the logical page exists in the project but not in the active language, the item is omitted and an informational message is logged. If it has valid child items, it remains as a non-linked grouping item; empty groupings are omitted. If the page does not exist in the project at all, Shorty reports a build diagnostic. External URLs and local asset URLs are retained. Navigation and sitemap generation remain independent.

### Build diagnostics and resilient optional data

Shorty should distinguish between data that is required for a valid build and data that is optional. Missing optional values, optional component features, or optional navigation positions must not cause runtime template errors or stop the build. Components should use documented defaults where appropriate, omit optional markup when data is absent, or render a safe empty state.

The proposed diagnostic categories are:

- **Error:** required or structurally invalid input prevents Shorty from producing a valid result. An error may stop the build when continuing would produce broken or misleading output.
- **Warning:** a problem should be reviewed, but the build can continue safely.
- **Information:** optional content or configuration is absent, or a recoverable condition is being handled. The build continues.

The severity must reflect the actual consequence, not merely the fact that a value or file is missing. For example, a missing optional navigation language file or an unconfigured optional layout navigation position is informational. An optional image that is absent should not produce a broken image element; whether its absence merits an informational message depends on the component's contract. A required asset or required data field that makes rendering invalid should produce an actionable diagnostic.

Diagnostics should identify the affected page, component type/instance, data file, or asset where possible, and explain what Shorty did or what the developer needs to correct. Exact policies for individual component fields and asset-processing cases will be specified with the relevant contracts and build features.

## 4.3 Future API data

API integration is a possible later capability, not a v1 requirement. It should be introduced only for a concrete use case. A future build-time integration could retrieve data from a REST or GraphQL API and normalize it into the existing component data contracts. Shorty does not need a broad provider framework for databases, headless CMS platforms, and hypothetical sources before it is needed.

## 4.4 Build-time API access versus runtime API access

These are different execution models.

### Build-time access

The provider fetches API data during the build. Twig renders the resulting data into static HTML. The hosting environment needs no runtime API integration unless the site separately uses client-side scripts.

New source data requires another build to appear in the generated output.

### Runtime access

A browser application fetches data from an API while the application is running. The UI updates based on the response.

This requires runtime JavaScript, including loading and error states, authentication where needed, caching, and data refresh behaviour. It is not part of the initial static-only output target. If dynamic application development becomes a substantial goal, it may be better served by a separate application-oriented tool or a later major version.

## 4.5 Data contracts and schemas

Component contracts should be source-independent and described using JSON Schema.

The schema should cover, as applicable: field names and types, required fields, nested objects and arrays, defaults, enumerations and allowed values, and descriptions for developers and future tooling.

Component metadata and embedded data schemas use JSON Schema Draft 2020-12. The component validator uses AJV 2020 to validate metadata and each embedded `dataSchema`; the build validates component-instance JSON against the corresponding component schema.

## 4.6 Rendering with Twig

Twig is the fixed template engine for Shorty 2.0. Page templates, layouts, component templates, and partials use Twig syntax and the .tpl extension.

Node.js owns the Core and build orchestration. PHP executes Twig during the build inside the Docker Runtime; PHP is not required on the host. The Twig integration should be a clearly organized internal module/service, not a pluggable renderer architecture.

Generated static sites must not require PHP. The Twig worker enables HTML autoescaping and strict-variable checks. These settings are part of the implemented rendering path. A future template-technology change may require deliberate template migration and is not assumed to be a drop-in replacement.

## 4.7 Future framework targets

Vue, React, and Angular targets will require framework-native components and runtime behaviour. They cannot be produced merely by swapping a Twig template extension.

The reusable inputs should be framework-neutral contracts and metadata. Each target will implement the component presentation and behaviour in its own technology.

Shorty 2.0 does not need to provide native framework output. The generated frontend can be used as the visual and structural reference when integrating into a framework. If native application output becomes a real requirement, evaluate it separately rather than adding a general renderer abstraction to v1.


## 4.8 AI-agent-compatible content structure

Shorty does not include a built-in AI agent. However, the project data model and development workflow must be usable by external AI agents from the beginning. Agent compatibility is an architectural requirement, not a promise to add automated editing to v1.

The source project must remain explicit and machine-readable:

- Stable logical page IDs identify pages independently of their output URLs.
- Component type IDs identify reusable implementations.
- Stable component instance IDs identify concrete uses of components.
- Language identifiers make the active language and language-specific data explicit.
- Predictable JSON file locations allow tools to find the source data without inspecting generated output.
- JSON Schema defines valid data structures and can validate proposed changes.
- Component metadata explains the purpose, inputs, and declared capabilities of each component.

An external agent should be able to follow a bounded workflow:

1. Inspect the project configuration and discover available pages and components.
2. Read the relevant component metadata and schema.
3. Locate the correct page- and language-specific instance data.
4. Propose a narrowly scoped change to structured source data.
5. Run explicit schema validation and the project build.
6. Interpret diagnostics and prepare the result for developer review.

The agent must not treat generated HTML, CSS, or JavaScript as the source of truth. Ordinary content changes should target the appropriate structured data. Template or component implementation changes should be made only when the task actually requires them.

Shorty must expose predictable commands and actionable diagnostics so external tools can operate without undocumented knowledge of internal modules. The exact CLI commands and machine-readable output formats remain to be specified in the CLI and architecture design.

Validation and build checks apply equally to human-authored and agent-authored changes. An agent must not bypass schemas, component contracts, or project build rules. Previewing and publishing remain explicit steps; editing source data must not implicitly publish a website.


## Build-time `image()` utility

With `images.enabled: true`, Twig can request local static JPEG/PNG/WebP variants:

```twig
{% set media = image(data.src, '(min-width: 1024px) 50vw, 100vw') %}
<img src="{{ media.src }}"
    {% if media.srcset %}srcset="{{ media.srcset }}" sizes="{{ media.sizes }}"
    width="{{ media.width }}" height="{{ media.height }}"{% endif %}
    alt="{{ data.alt }}" loading="lazy" decoding="async">
```

This is a neutral asset utility, **not an Image component or an additional component data schema**. `src` is the largest configured variant, `srcset` lists its actual encoded widths, and `width`/`height` are the oriented source dimensions. Twig's normal escaping remains enabled. Existing component schemas and project content may remain unchanged; projects can add a layout-owned `sizes` field if useful. For SVG the utility returns the original URL, empty `srcset`/`sizes` and null dimensions, without rasterisation; preserve the component's existing SVG dimensions where needed.

Raster `sizes` must be a non-empty explicit string. Shorty cannot infer an image's rendered width from its intrinsic size, component name or a bounding box. The string is not a full CSS-layout validation. Components must describe their real slots and browser-test them. For CSS-expanded crops and `object-fit: cover`, sufficient source resolution may exceed the visible frame width; account for this when choosing sizes. A plain `100vw` is suitable only when the component layout justifies it, not a universal card default. The first utility version uses project-wide widths/quality and does not add a per-image optimisation options language.

Orientation is normalised, aspect ratio retained and output converted to sRGB; ancillary source metadata is not copied into derivatives. Source files are retained unchanged. Cropping/overlays/Figma filters are not reapplied by Core. WebP is lossy at the default quality; photography, text/line art, transparency and brand assets need visual review. SVG remains vector. Alt text, decorative semantics, loading and fetch priority remain component responsibilities; above-fold images must not be automatically made lazy by this utility.

The utility is available in normal pages, nested components and the development component page. Requests are batched into the existing transactional build; a failed encode never replaces the last good output. Calling it while disabled produces an explicit error. No image library is delivered to the generated browser page or required on the webserver. See [ADR-0017](decisions/ADR-0017-build-time-image-processing.md).

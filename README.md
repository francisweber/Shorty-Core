# Shorty 2.0

**Form follows function. Code makes it work.**

**An AI-assisted, component-based, CMS-independent frontend development platform.**

![Shorty Core combines reusable Twig, SCSS and JSON components into a responsive website for desktop and mobile devices.](docs/assets/shorty-core-overview.svg)

Shorty gives developers and their AI agents a shared way to build, review, and hand off reusable frontends. Use the same component model for projects that will be integrated into a CMS or backend and for standalone static websites. Shorty Core also works with a fully manual workflow.

## Two ways to start

### Start with Figma

Use the published [Shorty Figma Importer](https://github.com/francisweber/Shorty-Figma-Importer) to turn a prepared design capture and explicit mappings into editable Shorty components and page compositions. A developer and an AI agent interpret the design together. The importer generates a source bundle, and the developer reviews it before integrating it into a project.

### Start from scratch

Build with your own components and use the [Shorty Starter Kit](https://github.com/francisweber/Shorty-Starter-Kit) for reusable UI such as buttons, icons, and form controls. The kit is released separately. Its main branch also includes a scroll-snap slider. See the [Starter Kit guide](docs/08-starter-kit-installation.md#optional-starter-kit) for local installation and reuse details.

![The Shorty Figma Importer and Starter Kit both lead to Shorty Core for composition, preview, validation, and build of a CMS-independent frontend.](docs/assets/shorty-core-workflow.svg)

## What Core provides

- **Reusable components.** Keep Twig templates, SCSS, optional JavaScript, and JSON data contracts together. Compose pages from project-owned components with explicit inputs.
- **Responsive layout.** Use an editable CSS Grid and Subgrid foundation with project-defined breakpoints, columns, and gutters.
- **Browser previews.** Review rendered component examples on the Component Page. The Inspector shows the active grid and reports placement problems and Subgrid overflow on supported layouts. Live Reload picks up source changes in the development server.
- **Validation.** Check project configuration, page data, and component metadata before building. The build also validates component instance data referenced by templates.
- **Image optimisation.** Opt in to responsive WebP variants at build time while keeping the original source images.
- **Static output.** Build HTML, CSS, JavaScript, assets, and an XML sitemap. The generated site can be hosted without Shorty, PHP, Node.js, or Docker.

### Shorty Core 2.2.0

New projects map `home` to `index.html` and `not-found` to `404.html`. Existing projects keep their routes unless you configure `site.homePage` or `site.notFoundPage`. The development server returns HTTP 404 for unknown pages. Configure your [production server or CMS](docs/04-data-and-rendering.md#website-404-page) to serve the error page at the requested URL with the same status.

Use `npm exec -- shorty build --format json` for [resolved routes, rendered component types and diagnostics](docs/06-machine-readable-tooling-contracts.md#67-json-result-envelope). Add `--component-css` to export individual stylesheets in the same build. Text remains the default.

**Figma Importer 0.1.2:** Its integrated project preview reserves `dist/index.html` and conflicts with the new home page. Keep the existing Core pin and classic routes for that preview. The separate source bundle workflow remains available.

### What’s new in Shorty Core 2.1.0

Choose a home page with `site.homePage`, publish individual pages at directory URLs with `publicPath` and share content through `data/shared.json`. Opt in to canonical and Open Graph tags with `{{ shorty_seo() }}`. Production stylesheet URLs now include a content hash. Use `npm exec -- shorty build --component-css` to export styles for rendered components alongside the usual bundle. See [routing, metadata and CSS output](docs/04-data-and-rendering.md#initial-implemented-build-convention).

<a name="quick-start-shorty-200"></a>

## Quick Start: Shorty 2.2.0

You need Git with HTTPS access to GitHub, Node.js 24 or later, npm 10.2.0 or later, and a running Docker Engine. The commands below use Mise to select Node.js 24.22.2. PHP and Composer are provided by the Docker build environment. The workflow has been verified on macOS with Apple Silicon.

### Initialise a project

This Quick Start installs **Shorty Core 2.2.0** from a verified public Git commit over HTTPS. No GitHub login is required. Start with a new website directory. `shorty init` creates a home page, a 404 page and an editable grid foundation. It installs Shorty locally and records the exact Git commit in the npm lockfile.

```sh
export SHORTY_CORE_COMMIT=cf8ce51e8b3c9bf7b135e9b4502effd531ccb7e5
SHORTY_BOOTSTRAP_DIR="$(mktemp -d)"
SHORTY_SITE_DIR="$HOME/Sites/my-shorty-site"

git clone --no-checkout \
  https://github.com/francisweber/Shorty-Core.git "$SHORTY_BOOTSTRAP_DIR"
git -C "$SHORTY_BOOTSTRAP_DIR" checkout --detach "$SHORTY_CORE_COMMIT"

mkdir -p "$HOME/Sites"
mkdir "$SHORTY_SITE_DIR" &&
  mise exec node@24.22.2 -- node \
    "$SHORTY_BOOTSTRAP_DIR/bin/shorty.js" init "$SHORTY_SITE_DIR" &&
  cd "$SHORTY_SITE_DIR"
```

If `init` detects an older npm on your system, run `export PATH="$(mise where node@24.22.2)/bin:$PATH"` in the same shell. Retry `init` and run the remaining commands without the `mise exec node@24.22.2 --` prefix.

Set `site.url` in `shorty.config.json` to the canonical HTTP(S) base URL of your website before validating or building. Shorty uses it to generate absolute sitemap URLs.

### Build and preview

From the website project directory, install from the lockfile and build the pinned Docker image explicitly. Then validate, build, and start the development server.

```sh
mise exec node@24.22.2 -- npm ci
mise exec node@24.22.2 -- npm exec -- shorty image build
mise exec node@24.22.2 -- npm exec -- shorty validate
mise exec node@24.22.2 -- npm exec -- shorty build
mise exec node@24.22.2 -- npm exec -- shorty serve
```

The build writes to `dist/` by default. Preview the site at [http://127.0.0.1:3000/](http://127.0.0.1:3000/) and open [the Component Page](http://127.0.0.1:3000/components.html) as you add components. If port 3000 is busy, run `export SHORTY_PORT=4173` before starting the server and use port 4173 in both URLs. Press Ctrl+C to stop the server. Project commands use the locally built image.

## Documentation

- [Development conventions](CONVENTIONS.md) for developers and external agents
- [Component system and Inspector](docs/03-component-system.md) and [shared Grid Foundation](docs/decisions/ADR-0018-shared-layout-foundation.md)
- [Project configuration](docs/07-project-configuration.md) and [data and rendering](docs/04-data-and-rendering.md)
- [CLI commands and contracts](docs/06-machine-readable-tooling-contracts.md#610-initial-command-surface) and [Docker runtime](docker/runtime/README.md)
- [Starter Kit installation](docs/08-starter-kit-installation.md) and [Figma Importer workflow](https://github.com/francisweber/Shorty-Figma-Importer/blob/main/docs/WORKFLOW.md)
- [Architecture](docs/02-architecture.md), [decision records](docs/decisions/), and [roadmap](docs/05-roadmap.md)

## License

Shorty Core is licensed under the [MIT License](LICENSE). Third-party build dependencies retain their respective licenses. See [Third-Party Notices](THIRD-PARTY-NOTICES.md).

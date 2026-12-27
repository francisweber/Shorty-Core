# 2. Architecture

## 2.1 Architectural direction

Shorty 2.0 is an independent, project-agnostic frontend development environment. It provides the tooling, conventions, component system, rendering pipeline, and development workflow used to build standalone frontend projects.

Shorty is not a CMS, an all-in-one website platform, or a customer-specific application. It does not own customer content or depend on a particular customer project. Its purpose is to provide a predictable environment in which developers and external tools can create, validate, and build frontend projects.

The architecture separates the **Shorty platform** from every **generated project**:

- The **Shorty platform repository** contains the Core, CLI, technical project contracts, documentation, tooling, and project initializer.
- A **project repository** is initialized from a selected Shorty version. It contains its own configuration, templates, components, data, assets, and Git history.
- Once initialized, a project has its own lifecycle and does not depend on a live Shorty platform installation.
- A project does not automatically inherit changes from later Shorty versions. Updates are deliberate project-level decisions.
- Shorty itself must remain useful without any particular customer project being present in its repository.

Test projects are temporary validation environments. They may be created, replaced, archived, or discarded at any time. They are not permanent platform dependencies, architectural reference customers, or prerequisites for developing Shorty Core.

A Shorty development session operates in the context of one active project at a time. Shorty is not a multi-project workspace in which several customer projects are loaded and managed together. Switching projects means opening a different project repository and its own context.

Shorty 2.0 has one initial output target: a static website rendered through Twig. Twig syntax is part of the project source. A different template technology would require a deliberate migration and may belong in a future major version.

## 2.2 Shorty build flow

A project source tree contains project configuration, Twig page templates, registered components, JSON page and instance data, SCSS, JavaScript, fonts, and media.

The regular project-local entry point is `npm exec -- shorty`. The host launcher uses Node.js/npm and delegates validation, builds, and the development server to the Docker runtime. The Runtime image is built locally and explicitly with `shorty image build`; ordinary Shorty commands do not build or download an image.

1. The host launcher finds the website project and its pinned Shorty Git dependency.
2. Docker runs the selected Shorty Runtime image with the website project mounted from the host.
3. The Container CLI loads the project configuration and discovers its components.
4. JSON content is loaded and validated against JSON Schema.
5. Twig templates are rendered through PHP inside the container.
6. SCSS, JavaScript, and required assets are processed inside the container.
7. Shorty writes static HTML, CSS, JavaScript, assets, and an XML sitemap into the configured output directory in the host project. The sitemap uses discovered page data and the configured `site.url`; it is independent of navigation.

The project source remains in the developer's working tree and is edited with the normal editor or IDE. PHP and Composer are not host prerequisites. The generated output can be deployed as a standalone CMS-free website. It does not require Mise, Docker, Shorty, PHP, Node.js, or a database at runtime.

The build flow must be deterministic and explicit: given the same project source and pinned Shorty Runtime image, the build should produce equivalent output. Diagnostics must identify the relevant project file, component, or data instance wherever practical.

### 2.2.1 Project configuration and path resolution

Every project has a root-level `shorty.config.json`. It identifies the project and may override the standard managed directory paths. The configuration contract and its JSON Schema are defined in [Project configuration](07-project-configuration.md) and [shorty-config.schema.json](../schemas/shorty-config.schema.json).

The standard paths are `components`, `pages`, `layouts`, `data`, `assets`, `schemas`, and `dist` (build output). Path overrides are optional and partial; omitted entries always use these defaults. New projects created by `shorty init` use the standard structure.

Shorty Core owns the complete configuration lifecycle: locating the project root, parsing and validating the configuration, merging defaults, resolving paths against the project root, and checking containment, collisions, and filesystem requirements. Paths never depend on the shell's current working directory. Absolute paths and traversal outside the project are rejected.

Core creates one normalized project context and passes it to all participating modules. No module may independently read the configuration, apply defaults, or resolve project paths. This keeps path semantics consistent across the CLI, component registry, data loader, renderer, and build pipeline.

The configuration describes project identity, the absolute HTTP(S) base URL in `site.url`, optional home and error page assignments and the directory layout. The base URL is required for validation and builds; initialization leaves it empty as an explicit placeholder, and Shorty never guesses a domain. Dependency manifests, tool versions, content, and component contracts remain in their respective files and systems.

The build resolves each page once for file output, relative asset URLs, sitemap entries and optional SEO metadata. Page IDs and source paths stay stable. The [rendering contract](04-data-and-rendering.md#initial-implemented-build-convention) covers shared data, nested routes and component stylesheet export. Both CSS outputs reuse the same compiled fragments and build transaction.

## 2.3 Core responsibilities

Shorty Core owns the reusable project-level capabilities:

- Loading and validating the configuration of one active project.
- Providing the active project context to other modules.
- Reading the Shorty version metadata recorded in the project.
- Component discovery and registration.
- Page and layout orchestration.
- Component metadata and data-contract access.
- JSON data loading and schema validation.
- Useful diagnostics for invalid configuration, templates, and component data.
- Static build orchestration and output generation.
- Version metadata for projects initialized from a Shorty release.

Core modules must not contain customer-specific content, components, templates, or assumptions. They must be testable without a particular customer project.

Project initialization from a Shorty release belongs to the platform's project-initialization workflow. Once a project has been created, it has its own repository and lifecycle.

The Core's project, component, and data-management modules should not depend on PHP. Twig-specific rendering and PHP process handling belong in a clearly organized internal rendering module.

The CLI is the user-facing command interface to Shorty capabilities. It should coordinate commands and expose stable operations without duplicating Core business logic.

## 2.4 Template rendering with Twig

Twig is the fixed template engine for Shorty 2.0. Page templates, layouts, component templates, and internal partials use Twig syntax and the `.tpl` file extension. The Core uses a clearly organized internal Twig rendering module; this is not a pluggable renderer contract.

The internal Twig rendering module should cover at least:

- Render a page/layout using a named template and explicit context.
- Resolve registered component templates and internal partials.
- Resolve a registered component type with either a named page-local instance-data file or an explicit data map and parent-scoped local key. Both use the same schema validation and render-time resource registration; ordinary includes remain partials.
- Report template errors with useful source locations where possible.
- Apply consistent escaping and strict-variable policies.
- Support development and production rendering modes where needed.

The host launcher runs on the website project's Node.js installation. PHP and Twig run only in the Shorty Docker Runtime, whose exact Node.js, npm, PHP, Composer, and dependency versions are pinned in the Runtime Dockerfile and lockfiles; a website project does not declare a separate PHP toolchain. The current renderer invokes one PHP worker per page, not per component. Twig rendering remains an internal implementation boundary, not a pluggable renderer contract.

## 2.5 Content data and contracts

For v1, the Core loads project, page, and component-instance data from JSON files and validates it against the relevant schemas. API access may be added later for a concrete use case. Shorty does not need a generic provider framework for hypothetical databases, headless CMSs, and other sources before they are required.

Component metadata and JSON Schemas are machine-readable contracts. They define the inputs a component accepts and provide a shared source of truth for validation, tooling, documentation, and external agent workflows.

Stable identifiers must make it possible to locate a page, component type, and component instance without relying on visual guesswork or fragile filename inference.

## 2.6 Output targets

### Static HTML target — v1

The first target produces complete HTML, CSS, JavaScript, and asset files. The output must be deployable to ordinary static hosting and must not need Shorty, PHP, Node.js, Mise, Docker, or a database at runtime.

### Browser JavaScript

Shorty remains JavaScript-library-neutral. Prefer native browser APIs and vanilla JavaScript in ES modules. Keep JavaScript logic in separate modules where practical and use Twig templates for markup and data bindings. Frontend libraries and frameworks are project-specific decisions.

### Integration into frontend frameworks

A generated static frontend can be used as the visual and structural reference when integrating a project into React, Vue, Angular, or another application. The integrator implements the target-specific components, data bindings, and runtime behaviour. Native framework output is not a v1 requirement and does not justify a pluggable renderer architecture now.

Preserve the [component boundaries](03-component-system.md#34-component-boundaries-and-partials) during integration, including independent placement, data ownership and composition relationships. If the target requires merging, splitting or fixing the placement of a unit, document the affected mapping, the reason and how the impact was checked. The target's implementation may use its own templates, data bindings and runtime.

## 2.7 Build-time and runtime data

These modes must be kept conceptually separate:

- **Build-time retrieval:** an API/provider is queried during a build. Changes become visible after another build.
- **Runtime retrieval:** a generated application queries an API while it is running and updates its UI. This requires a runtime-capable output target and is outside the static-only v1 scope.

## 2.8 Component Page and Inspector

The Core generates `/components.html` for development and renders the real Twig templates with page-local example instances. Optional preview partials supply the full set of examples for their component. An existing project page named `components` takes precedence.

The page and Inspector share two groups. **UI Components** shows available Colors and Typography plus registered Icons, Buttons, and Form Elements. **Components** contains all other registered components. The preview omits empty groups. Pages and layouts stay outside the component registry. The Core reads computed project color tokens and renders typography samples with the project's loaded styles. Typographic samples are currently single-column. A two-column presentation and further visual refinement are deferred.

The Inspector controls visibility for all preview areas, either group, the Form Elements subgroup, and individual areas. Its optional outlines label preview areas. Visibility changes hide markup in the browser without rerendering components. A single iframe provides Full, 768 px, and 390 px presets so media queries respond to the preview width. The Inspector runs as separate browser modules.

Each project has one centrally configured layout foundation. CSS Grid is the standard for raster-based outer placement, with Flexbox as a complementary tool; the project-owned Sass map supplies responsive values and SCSS generates shared layout classes. `shorty init` provides the editable Grid Foundation source for new projects, and `shorty install foundation` offers the same source to existing projects without overwriting files. Components own internal styling, while nested layout-relevant components respect the shared geometry. These principles also apply to Starter-Kit projects, Figma imports and runtime CMS placement. See [ADR-0018: Shared layout foundation](decisions/ADR-0018-shared-layout-foundation.md) for the accepted contract, implemented Core support, and Inspector diagnostic limits. Projects can provide an optional showcase layout that places the preview itself on the project grid. The Core keeps its neutral styling and uses the default layout when a project supplies no wrapper.

The grid overlay measures an actual CSS grid marked with `data-guide-grid`, using its resolved tracks, gap, and position. When the marked grid uses the Core Foundation, the development Inspector also checks responsive placement and nested Subgrid boundaries from active CSSOM values and browser geometry. The Colors and Icons grids connect to the marked grid through full-width Subgrid wrappers when the showcase uses the Foundation layout. The diagnostic checks only directly connected Foundation grids and subgrids. It reports errors, uncertain placements, and cases where no placements were checked. The diagnostic is development-only; production output contains no Inspector diagnostic code. See [ADR-0018](decisions/ADR-0018-shared-layout-foundation.md) for its scope and limits and [Starter-Kit installation and preview conventions](08-starter-kit-installation.md) for the overlay marker.

The build uses a separate preview CSS bundle and loads preview-only project assets from `assets/preview/`. The production build excludes the automatic page, its sitemap entry, the Inspector, and preview-only resources. Rebuilding replaces the previous output transactionally.

## 2.9 Build and development environment

ADR-0014 makes Docker the standard environment for Shorty validation, builds, and the development server. The host requires Node.js `>=24`, npm `>=10.2.0`, Git access to the public repository for `init`, and Docker for Runtime image builds and project commands that use containers. The host launcher checks Node.js and npm for valid commands, checks Git before `init`, and skips toolchain checks for help output. It does not install or update host tools. PHP, Composer, Twig, and Sass run inside the Docker Runtime; PHP and Composer are not host prerequisites.

Each website project pins Shorty through its public GitHub dependency and `package-lock.json`. The local Runtime image is associated with that Shorty version and Git commit. The developer builds or refreshes it explicitly with `shorty image build`; `validate`, `build`, and `serve` do not trigger an automatic image build or pull. Website files stay on the host and are mounted into the container, and build output is written back to the host project.

Mise can select a host Node.js version. Docker remains the standard runtime. The supported platform is macOS Apple Silicon, where the Docker implementation has been exercised. Native support for macOS Intel, Windows, and Linux has not been established; those platforms are possible later expansions and must not be presented as supported before testing. Apache and a database are not required for the static-site workflow. The generated website is independent of Shorty and the development environment at runtime.

## 2.10 Developer and AI-agent interface

Shorty is designed to be used by developers and by external AI agents. AI-agent compatibility is an architectural requirement; Shorty does not need to include or operate its own AI agent.

The same documented project structure and interfaces must be usable by both. An external agent should be able to discover what exists, understand what inputs are required, make a bounded change, validate that change, and report the result without depending on undocumented internal knowledge.

This requires:

- A predictable and documented project directory structure.
- Stable identifiers for pages, component types, and component instances.
- Machine-readable component metadata and JSON Schemas.
- Explicit configuration and data contracts.
- CLI commands with documented arguments, expected inputs and outputs, and meaningful exit codes.
- Actionable diagnostics that identify the source file and relevant component or data instance.
- Repeatable validation and build commands.
- A clear distinction between source files and generated output.
- No hidden dependence on a particular customer project or developer machine.

External agents are tools operating on a project; they are not part of Shorty Core. They must use the same validation and build mechanisms as a human developer. Changes should be reviewable, and publication must remain an explicit project workflow rather than an implicit side effect of editing.

## 2.11 Decisions still open beyond the 2.0.0 Core release

The following items do not describe missing pieces of the implemented 2.0.0 Core workflow:

- Component variants and variant discovery, if required by a future extension.
- Optional extension discovery, installation, compatibility, and versioning.
- A deliberate convenience workflow such as `shorty update <version>`; existing projects can select and install a version explicitly through their package manifest and lockfile.
- Broader machine-readable CLI output and diagnostic contracts for external tools and agents.
- Native platform validation and file-permission behaviour before support is claimed for macOS Intel, Windows, or Linux.

The current Core already has a PHP/Twig worker lifecycle, asset processing, a Docker Runtime, separate Host and Container CLIs, a static build, and sitemap generation. These implemented capabilities are described in the sections above and are not unresolved architecture decisions.

## 2.12 Project initialization

A new project is initialized from a selected stable Shorty release using the Shorty CLI.

The intended command convention is:

```bash
shorty init [project-directory]
```

- `shorty init my-project` — initialize the supplied project directory.
- `shorty init` — initialize the current directory.

Square brackets in documentation indicate an optional argument; they are not typed in the actual command.

Initialization creates the project configuration and source structure, installs Shorty as a local dependency from the selected public Git commit, and writes a neutral, working scaffold with a minimal home page, a 404 page and the editable SCSS Grid Foundation. It does not generate a styleguide, prebuilt UI components, or a Starter Kit.

The resulting project:

- Has its own project configuration and source files.
- Records the Shorty version from which it was initialized.
- Can be maintained in its own Git repository and independent history; `shorty init` does not create that Git repository.
- Uses the project-local Shorty dependency and its npm lockfile; it does not require PHP or Composer on the host.
- Does not require the Shorty platform repository at runtime.
- Does not automatically receive changes when the Shorty platform evolves.

Both initialization paths use the same site defaults and page files. Existing projects keep their routing until explicitly configured. A separately installable Starter Kit is outside the Core initializer.

## 2.13 Starter-Kit integration

The following describes the implemented ownership and installation model following [ADR-0016](decisions/ADR-0016-shorty-2-release-scope-and-extensions.md). The Component Page and Component Inspector belong in the Core as development features. This long-term ownership leaves the Shorty 2.0 release scope in ADR-0016 unchanged.

- The Core provides the Component Page, Component Inspector, and one-time installation mechanism. The Starter Kit supplies project resources as an independently maintained extension of a Shorty project.
- The existing Shorty Component Contract governs all Starter-Kit components. Twig composition and page-local instance data follow [ADR-0008](decisions/ADR-0008-component-instances-and-page-local-content.md). External AI tools use the same contracts and project workflow described in [ADR-0013](decisions/ADR-0013-external-ai-agent-compatibility.md).
- The installer includes the catalog’s required resources and lets the user select components. Existing resources are protected from overwrite. Installed resources become project files. The installation has no ongoing package management, synchronization, or automatic updates.
- Development pages and Inspector resources are excluded from production builds. [ADR-0014](decisions/ADR-0014-docker-only-standard-environment.md) continues to govern runtime operations, validation, builds, and the development server.

The installer accepts local sources. Direct installation from Git remains open. See [Starter-Kit installation](08-starter-kit-installation.md).

## Shared component conventions: ownership

Core owns component/data contracts, validation and resource registration,
nesting, development tooling and central semantic guidance. The authoritative
shared guidance is [Component system, shared conventions](03-component-system.md#317-shared-component-conventions-and-architectural-ownership);
its technical requirements are distinct from semantic recommendations and project
choices. Each component's `dataSchema` alone defines valid instance data.

The independent Starter Kit provides reference components, design values
and representative examples. The independent Figma workflow interprets semantic
roles, masters and source evidence, generates individual templates/styles/data,
and derives project tokens/layouts. Recognition and derivation can require agent
judgment or project mappings; they are responsibilities, not a claim of fully
automatic implementation. Neither extension requires the other. The importer
must not install a Starter Kit only to overwrite its components. Individual
customer components remain first-class, using the same contracts.


## Optional build-time image processing

`src/core/images.js` extends the existing pipeline rather than creating a second builder. When explicitly enabled, one batched Node worker reads local image metadata before rendering. The source catalogue is passed to the existing PHP/Twig worker; `image()` returns deterministic variant URLs and registers requests. Only requested variants are encoded by a second batched worker in the existing output staging directory. `buildProject()` remains synchronous; transactional promotion/rollback and normal component registration stay intact. There is no process per image and no implicit HTML rewrite.

Sharp and its platform-specific libvips/codec packages belong to the locked Docker build runtime, not the host launcher, Starter Kit, Importer or website runtime. Source hashes, target width, quality and encoder identity determine derivative names. Identical source bytes/settings deduplicate across paths. Managed source-only publication is opt-in and separate from retaining originals in the project. Known raw references are checked before publication; this is not general dead-asset elimination.

The initial implementation supports static JPEG/PNG/WebP input and WebP output, keeping SVG unchanged. AVIF, external image fetching, arbitrary transformations and persistent caches are deliberately outside this implementation. See [ADR-0017](decisions/ADR-0017-build-time-image-processing.md) for acceptance results and tradeoffs.

# Shorty 2.0 – Development Conventions

These are shared, agent-independent working conventions for developers and external tools, under ADR-0013 and ADR-0015. They do not define a privileged agent API or a component library. AGENTS.md is only the mandatory entry point; it must not maintain a parallel rulebook.

Ownership: Core owns technical contracts, installation/build conventions and the shared project-quality baseline below. The independent Figma importer owns design analysis, capture/mapping/provenance and its production workflow. A customer project owns its actual tokens, layout decisions, content and integrations. The Starter Kit is an optional reference, never a prerequisite. Explicit user instructions govern the authorized task; accepted ADRs/schemas govern architecture. Report genuine conflicts before changing affected contracts. Do not copy these rules into project-specific agent files.

## Scope and availability

Sections are shared unless explicitly marked Core-maintenance-only. In customer projects, paths in this guide's documentation list are relative to the installed shorty-cli package, not the customer project or a developer checkout. Read the actual technical contracts at that installed revision. Never edit node_modules as project source; use project files and deliberate dependency upgrades.

The versioned guide and Markdown contract documentation ship in the Core package. A fresh init creates only a thin project AGENTS.md referring here. Existing AGENTS.md entries are preserved without merging (including symlinks); init reports the missing automatic integration. Review and add the reference manually if needed. No automatic retrofitting or guide copying into projects. npm ci restores the package guide after checkout; it does not recreate a deleted project entry point. Commit that entry with project sources.

Core repository CLI implementation details, release gates and historical reports describe platform development; they are not extra customer-project installation steps. The shared customer-delivery baseline is section 15. Starter Kit/Figma rules only apply when those optional workflows are actually used.

## 1. Product identity and scope

Shorty 2.0 is an independent, CMS-independent, component-based frontend development and build system.

Shorty is:
- Static-first.
- Component-based.
- Based on Twig templates and JSON content.
- Orchestrated by a Node.js Core and CLI.
- Designed to generate complete static websites.
- Independent of any specific CMS, customer project, AI provider or editor.

Shorty is not:
- A CMS or backend framework.
- A TYPO3-specific framework.
- A replacement for React, Vue or Angular.
- A built-in AI agent.
- A runtime dependency of generated websites.

External AI agents are tooling clients. They must use the same documented project structures, contracts, validation and build workflows as human developers.

## 2. Platform and customer-project separation

Always distinguish between:

- The Shorty platform repository: Core, CLI, documentation, schemas, tooling and project foundations.
- Independent customer projects: initialized from a Shorty release, with their own configuration, components, templates, data, dependencies and Git history.
- Temporary test projects: validation environments, not permanent platform dependencies.

The Shorty platform must remain usable without any particular customer project.

A customer project does not automatically inherit changes from later Shorty versions.

A development task must clearly identify which repository and project context it concerns.

## 3. Protected project areas (Core maintenance only)

The following paths are protected:

- Customer projects and their local backup files.
- The repository-root `components/` directory containing local, untracked test components.

Do not modify, delete, rename, move, overwrite, format or commit files in these areas.

Do not use them as the assumed implementation of Shorty Core or as the authoritative definition of Shorty's architecture.

Only inspect or modify protected areas when the user explicitly authorizes a specific task involving them.

Preserve all existing untracked files. Never clean up local files merely because they are untracked or appear temporary.

## 4. Documentation and architecture authority (shared)

Before proposing or implementing architectural changes, consult the relevant documentation and accepted ADRs.

Primary documentation:

- `README.md`
- `docs/01-vision-and-goals.md`
- `docs/02-architecture.md`
- `docs/03-component-system.md`
- `docs/04-data-and-rendering.md`
- `docs/05-roadmap.md`
- `docs/06-machine-readable-tooling-contracts.md`
- `docs/07-project-configuration.md`

Relevant decisions include:

- ADR-0001: Twig as the fixed template engine.
- ADR-0002: Independent customer projects initialized from Shorty releases.
- ADR-0003: CLI command and syntax convention.
- ADR-0004: Component identity and project-local discovery.
- ADR-0005: Twig page composition and JSON content.
- ADR-0006: Template file extension.
- ADR-0014: Docker as the standard runtime (supersedes ADR-0010).
- ADR-0011: Automatic XML sitemap generation.
- ADR-0012: Navigation component and data model.
- ADR-0013: External AI-agent compatibility.
- ADR-0015: Agent-independent design integration.
- ADR-0008: File-backed and inline nested component instances.
- ADR-0017: Opt-in build-time image processing.

Accepted ADRs and explicit architecture decisions take precedence over assumptions inferred from implementation details.

If documentation conflicts with implementation, report the discrepancy. Do not silently decide which one should change.

Do not invent architecture decisions or treat suggestions as accepted decisions.

## 5. Implementation status: planned versus implemented

Always distinguish documented target architecture from existing implementation.

Implemented: initialization, metadata/configuration validation, registry, Twig rendering, file-backed and inline nested component data, component resources, SCSS processing, static builds, component preview/Inspector, development server and Live Reload. Opt-in WebP processing and browser-local Inspector persistence are implemented. Their limits are documented in the corresponding rendering/component/configuration docs and ADR-0017.

Not implied by implementation: autonomous interpretation of arbitrary designs, a shipped UI library, a persistent image derivative cache, AVIF output or successful qualification on every platform. Check actual code/tests and report passed, failed, unrun and environment-blocked checks separately. Native diagnostic runs do not establish standard Docker end-to-end acceptance.

## 6. Technical decisions

Follow these established decisions:

- Node.js owns Core logic, CLI orchestration, project management and build orchestration.
- Twig is the fixed template engine for Shorty 2.0.
- Twig templates use the `.tpl` extension.
- PHP executes Twig in the Docker build runtime. Native execution is an explicitly identified diagnostic/test path, not a second production standard.
- SCSS is compiled using Dart Sass.
- JavaScript uses native ES Modules.
- JSON is the initial content/data format.
- JSON Schema Draft 2020-12 is used for data contracts.
- Node.js >=24, npm and Git provide the host installation/launcher; Docker is the standard build/validate/serve runtime under ADR-0014. Mise may select host tools but is not a parallel runtime strategy.
- Generated websites must not require Shorty, PHP, Node.js, Mise, Docker or a database at runtime.

Do not introduce abstractions for hypothetical future requirements without a concrete use case.

## 7. Project configuration and paths

Every active Shorty customer project has a root-level `shorty.config.json`.

The standard managed paths are:

- `components`
- `pages`
- `layouts`
- `data`
- `assets`
- `schemas`
- `dist`

Project paths are resolved relative to the project root, never relative to the shell's current working directory.

Project configuration loading, validation, default merging and path resolution belong centrally in Core.

Modules must consume the normalized project context instead of independently resolving paths or reading configuration.

Do not silently change configuration contracts, standard paths or compatibility behaviour.

## 8. Component conventions

A component is a reusable registered unit.

Its required files are:

- `<id>.json`
- `<id>.tpl`
- `<id>.scss`

Its JavaScript module `<id>.js` is optional.

Component identity is derived from its directory name. Do not introduce a duplicate manually maintained ID in metadata.

Component type IDs and component instance IDs are different concepts.

Editorial instance data belongs in the appropriate page or shared data directory, not in reusable component implementation directories.

Component templates use Twig. Components receive explicit data and must not depend on undocumented inherited parent context.

Use the documented metadata and JSON Schema contracts. Do not invent competing metadata formats.

Use the [component boundary criteria](docs/03-component-system.md#34-component-boundaries-and-partials) when deciding whether content belongs in a component, a composition or an existing template.

Define the [supported content combinations](docs/03-component-system.md#required-fields-and-flexible-content) when designing the component. Identify the smallest meaningful example and justify each required field independently of the design mockup.

## 9. CLI conventions

Follow ADR-0003 and the documented CLI contract.

Examples:

- `shorty init`
- `shorty build`
- `shorty serve`
- `shorty component:create`
- `shorty component:validate`

Related subcommands use a colon. Arguments are separated by spaces.

Preserve established command behaviour and exit codes.

Do not add commands merely to increase the CLI surface. New commands must solve a documented, concrete workflow requirement.

## 10. Implementation and change workflow (shared)

Before changing files:

1. Understand the requested task and its scope.
2. Inspect the relevant implementation, tests and documentation.
3. Identify affected files and dependencies.
4. Explain the proposed approach and any architectural implications.
5. Execute authorized technical work autonomously. Check the actual contracts, test your assumptions and report unresolved risks. Never infer design approval from a successful build. Bundle only material unresolved design/content/function questions; obtain a decision before fundamental architecture/contract changes, substantial new dependencies or scope expansion. Do not request approval solely because work spans several files.

During implementation:

- Make the smallest coherent change.
- Preserve existing behaviour unless the task explicitly changes it.
- Avoid unrelated refactoring.
- Do not modify protected project areas.
- Do not overwrite local user work.
- Do not change generated output as a substitute for source changes.
- Do not add dependencies without explaining why they are needed.

After implementation:

1. Run relevant tests.
2. Run the complete test suite when appropriate.
3. Inspect the Git diff.
4. Report changed files, test results, limitations and remaining work.
5. Do not commit unless the user explicitly requests it.

## 11. Tests and quality

Tests are part of every implementation milestone.

Add or update tests for changed behaviour.

Do not weaken, delete or bypass tests simply to obtain a passing test run.

Never claim a test passed unless it was actually executed and its result was observed.

Diagnostics should be actionable and identify the affected file, component or data context where practical.

## 12. Git and local environment safety (shared)

Automatic commits are disabled.

Never execute destructive commands without explicit approval.

In particular, do not run commands such as:

- `git reset --hard`
- `git clean`
- `git checkout --`
- Recursive deletion commands
- Commands that overwrite existing user files

Do not stage or commit untracked files automatically.

Always inspect the Git status and relevant diff before proposing a commit.

The user retains control over staging, committing, merging and publishing.

## 13. Communication

Communicate in German unless the user requests another language.

Be precise and distinguish:

- Verified facts.
- Existing implementation.
- Documented target architecture.
- Open decisions.
- Suggestions and assumptions.

Resolve ordinary technical details from existing evidence and contracts. Ask only when the unresolved decision materially affects architecture, scope, design, content or promised functionality; continue independent work.

Prefer small, reviewable steps over broad autonomous changes.


## 14. Environment preflight and project initialization (shared)

Before project implementation, identify the target repository and record Git/lock/runtime state. Read the existing project configuration and relevant contracts. For a new customer project use the documented Core bootstrap/init workflow at an explicit Git revision, retaining package.json and package-lock.json; verify npm ci. Do not silently upgrade existing projects or distribute a copied/frozen runtime. Inspect CLI help instead of assuming commands exist.

Verify the actual host Node/npm/Git requirements, source/tool access and Docker availability. Build the matching runtime explicitly with `shorty image build`; establish a minimal validate/build/serve path, including a real project bind mount and HTTP preview, before expensive design implementation. An image build or docker info alone does not establish a working project mount. Diagnose environmental failures separately; never silently replace the standard environment or weaken tests. See README, ADR-0014 and configuration docs for commands rather than duplicating installation recipes here.

## 15. Shared customer-project production baseline

These are project-delivery requirements, not instructions to add a visual system to Core. Use the existing component/resource contracts; no new schema or frontend framework is required.

### Foundation before component proliferation

Establish one project SCSS foundation covering recurring design tokens, typography roles, content containers, actual grid/flex relationships, spacing and named breakpoints. The file split is project-specific; reuse existing suitable files. Components consume the shared foundation and own internal arrangement/visual variants. Keep legitimate unique values local; do not tokenize every measurement. Do not duplicate recurring breakpoint literals throughout components. Use shared Sass variables/mixins for media conditions; CSS custom properties alone cannot define ordinary media-query thresholds.

The raster must actually govern its intended content, not merely appear in an unused stylesheet or Inspector overlay. No mandatory 12-column system, fixed outside dimensions or universal breakpoint choice is imposed. Source design, intrinsic layout and explicit project decisions determine values. Keep semantic heading levels separate from visual typography roles. See the shared-conventions section of docs/03-component-system.md for technical conventions rather than defining competing component schemas here.

Where design guidance is missing, prefer the project's existing design patterns, grid and layout mechanisms. In the project acceptance notes, clearly identify any significant design decisions made during implementation to fill those gaps.

### Optional project utilities

When a project needs recurring presentation choices across sections, add only the required classes in `assets/styles/_utilities.scss` and load that partial from the existing project foundation (normally `assets/styles/base.scss`). Static templates and CMS output can use the same classes. Ship no utility library or extra CSS by default. Under [ADR-0018](docs/decisions/ADR-0018-shared-layout-foundation.md), the Grid Foundation owns placement and gutters. Keep project utilities separate from its class generator and configuration.

- **Section spacing.** Omit the utility class by default to preserve the approved design. Use `space-after-none`, `space-after-small`, `space-after-medium` or `space-after-large` on the preceding section to control only the space after it. Reuse project tokens and put responsive values inside each class. Use semantic names without measurements or breakpoint suffixes. No editor-supplied pixel values or negative margins.
- Give each interval one owner. Account for adjacent margins and Grid or Flexbox gaps before offering an override. A zero margin cannot cancel a parent gap. Ensure omitted, empty or hidden sections leave no unintended gaps, including after the last visible section. Keep component padding internal.
- **Backgrounds.** Select only needed roles from `bg-primary`, `bg-secondary`, `bg-accent`, `bg-muted`, `bg-light` and `bg-dark`. Reuse existing colour tokens. Verify contrast for foregrounds, links, buttons, icons, borders and interaction states on each supported background.

Keep structural and component-specific design in component variants. Do not routinely add layout fields to content contracts. No CMS-specific Core stylesheets, automatic utility generation or central utility configuration. Introduce other categories only for a demonstrated project need.

### Website 404 page

Provide a working, responsive 404 page for every complete website. Component-only projects and technical prototypes are exempt. Follow the supplied design. Where none exists, reuse project layouts, components, typography, colours and spacing. Avoid unnecessary components and unrequested decoration. Explain the missing page in plain language and offer a working link home. Never expose technical errors to visitors.

The frontend owns the design. The production web server or CMS must serve it for unknown page URLs with HTTP 404, preserving the requested URL without a redirect home. Keep the error page out of regular navigation and the XML sitemap and mark the directly accessible page `noindex`. Test unknown URLs at different depths, including deeply nested paths under a deployment subdirectory. Verify internal links, assets and the actual HTTP status. A direct visit to the error document does not test the fallback.

New projects include a minimal [website 404 page](docs/04-data-and-rendering.md#website-404-page). Check the response status, home link and resources on a deep unknown URL at the actual deployment path.

### Component page is a deliverable

Before declaring a project component library complete, provide valid representative example data for every registered component using `data/pages/components/components/<id>.json` and, where needed, `layouts/components/<id>.tpl`. Reuse real templates/helper calls; do not maintain alternative showcase implementations. Cover actual structural/state variants without duplicating examples solely for different content. Render project color tokens and typography roles through the existing showcase facilities, including any documented missing fonts/media.

Open the development component page over HTTP: verify that components actually render, rather than only registry headings appearing. Verify Inspector visibility/reset/persistence and the project grid through the existing `[data-guide-grid]` hook where applicable. Demonstrate narrow/wide parents and meaningful content growth. A registered component count, an empty auto-generated overview or a successful build alone is not this acceptance. Production must omit development resources. No Inspector fork or new editor.

### Structural acceptance

Review the source and representative rendered pages alongside visual and functional acceptance. Record the evidence and any deliberate exceptions in the existing project acceptance notes.

- Check that independently positionable content has a component or explicit composition boundary, including single-use areas. For representative units, verify through the page composition or an existing preview that they can be placed, reordered or omitted without changes to unrelated components. Check that grouping follows shared editorial meaning or a deliberate layout relationship.
- Check that suitable content or UI components and the Grid Foundation are reused. For a new specialized component or layout rule, explain the contract or layout requirement that existing code cannot meet.
- Check that component templates, styles, optional scripts and data contracts have a clear owner. Verify that representative variants have explicit inputs and that styles or behaviour work in their intended context without accidental page-specific dependencies.
- Check representative content combinations against the schema, Twig output and styles. Compare full and minimum valid content, omit optional groups and exercise both sides of relevant field dependencies. For collections, check zero, one and several items as applicable. Expect validation errors for invalid inputs and safe output for allowed empty states. Scale these checks to the component's actual features.
- For a subsequent integration, compare the target composition with the source boundaries and record any justified departures as described in the [integration conventions](docs/02-architecture.md#integration-into-frontend-frameworks).

### Functional and production acceptance

Interpret clear UI semantics as native HTML with CSS and local JavaScript only where required. Keep local interaction/data presentation separate from missing business/backend requirements. Reuse actual child components through the validating helper; includes remain partials. Test labels, keyboard/focus, independent instances, optional/long data and transitions from missing to supplied real values/targets. A screenshot is not functional acceptance. Figma-specific link/control policies belong to the importer's existing production ADR, not a second Core rulebook.

Compare full and reduced examples in narrow and wide containers on the component page and in representative page layouts. Check reading width, image sizing, empty space, heading hierarchy, accessible names and keyboard operation where applicable.

Run relevant validation/build/tests; compare source evidence and rendered output; check overflow, clipping and actual image delivery. Components own layout-based sizes, alt text, crop and loading; use the existing optional Core image pipeline, not a parallel encoder. Preserve sources and pin versions for reproducible outputs. Establish the foundation and usable component page before claiming complete page delivery; report deliberate exceptions. Never equate unresolved placeholders with a production-ready integration.

### Performance and quality acceptance

Performance checks are required for website delivery. These Lighthouse scores are guidance. No individual score automatically blocks publication.

| Category | Mobile | Desktop |
| --- | ---: | ---: |
| Performance | 90 | 95 |
| Accessibility | 95 | 95 |
| Best Practices | 95 | 95 |
| SEO | 95 | 95 |

1. Run Lighthouse against the locally served **production build** and any protected customer preview or staging site. Inspector and Live Reload runs cannot establish production performance. Match production performance, cache and security conditions wherever possible. Keep access and indexing protections in place and record intentional SEO differences.
2. Once the site is approved and public, check mobile and desktop with PageSpeed Insights. For a CMS integration, also compare against the accepted Shorty frontend under equivalent conditions.
3. At each applicable stage, select representative page types. Run each type three times per device class and report the median per category. Record tool version, environment, network and cache state. Compare before and after changes when a baseline exists. Investigate drops of more than five Performance points under comparable conditions. Document deviations, limitations and justified exceptions in the project acceptance notes.

For each measured page, record compressed bytes actually transferred and HTTP request counts for HTML, CSS, JavaScript, fonts, images, other resources and the total. State units, compression and cache conditions. Separate the initial load from additional transfers triggered by scrolling or interaction. No fixed size budgets apply.

Inspect responsive image formats and delivery, lazy loading and priority of key images, unused or duplicate assets, CSS and JavaScript output, font loading, layout shifts and browser errors. Verify compression, caching, [stylesheet versioning](docs/04-data-and-rendering.md#initial-implemented-build-convention) and cache invalidation after an update. Check real browser behaviour, semantic HTML, keyboard operation, visible focus, contrast and accessible labels alongside the [functional checks](#functional-and-production-acceptance). Automated scores cannot replace these checks.

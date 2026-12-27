# 3. Component system

This document separates implemented technical contracts, recommended semantic conventions, project choices and future directions. Component discovery, schema validation, both component helper forms, development component pages and the Inspector are implemented. The Core provides no UI library or multilingual build pipeline. ADR-0016 retains its historical release scope with a dated implementation amendment.

## 3.1 Component definition

A Shorty component is a registered, reusable unit with:

- Its own template file (\`.tpl\`).
- Its own SCSS source.
- An optional JavaScript module.
- A component-named JSON metadata file containing technical metadata and its data contract.
- Variants represented by properties in the existing data schema; no metadata-v1 variant or dependency fields.
- Optional component-specific assets.

Example:

\`\`\`text
components/
├── navigation/
│   ├── navigation.json
│   ├── navigation.tpl
│   ├── navigation.scss
│   └── navigation.js       # optional
├── gallery/
│   ├── gallery.json
│   ├── gallery.tpl
│   ├── gallery.scss
│   └── assets/             # optional
└── teaser/
    ├── teaser.json
    ├── teaser.tpl
    └── teaser.scss
\`\`\`

Shorty 2.0 uses Twig as its fixed template engine. The .tpl extension is the consistent filename convention for Twig templates; it does not make template syntax renderer-independent.

## 3.2 Component identity and automatic discovery

Every component lives in its own directory directly below the active project's component directory.

The directory name is the component type's unique technical ID. For example, \`components/gallery/\` has the ID \`gallery\`.

The ID is derived from the directory name. The component metadata file uses the same name, for example \`gallery/gallery.json\`; the ID is not duplicated as a separately maintained field inside that file.

Shorty discovers component directories automatically and registers valid components. Developers do not maintain a central manual import list.

The registry is project-local: it scans the component directory of the one active customer project. Components are part of that independent project; there is no runtime lookup in the Shorty platform repository or a global component catalogue.

At discovery/registration time, Shorty requires `<id>.json`, `<id>.tpl`, and `<id>.scss` in each component directory. The template and stylesheet must be regular, non-empty files. The metadata file must be valid JSON, conform to the component metadata v1 schema, and contain a valid Draft 2020-12 data schema. Missing required files are reported as an incomplete component; malformed or invalid metadata is reported as invalid. `component:list` reports these statuses and diagnostics, while `component:validate` runs the same inspection for one component. The component CLI tests exercise creation and listing valid, incomplete, and invalid components; they do not cover every validator branch. Discovery provides the project-local component entries used by the build and CLI. Only [the production build](06-machine-readable-tooling-contracts.md#67-json-result-envelope) reports rendered component IDs as JSON. The discovery registry remains internal. The development component page and Inspector use the same registry.

Registered components become available to page templates and nested composition. The development component page and Inspector consume the same registry.

## 3.3 Component type versus component instance

A component type and a concrete use of that component on a page are different things:

- **Component type ID:** identifies the reusable implementation, e.g. \`gallery\`.
- **Component instance ID:** identifies one particular use of that component on a page, e.g. \`gallery-main\` or \`gallery-references\`.

The same component type can appear multiple times on one page. File-backed uses have stable instance IDs; direct child uses have scoped local keys (see below). Instance IDs are meaningful project/page identifiers, not random values generated at render time.

The instance ID is also the basename of the JSON file containing that instance's editorial data. For example:

\`\`\`text
data/
└── pages/
    └── home/
        └── components/
            ├── gallery-main.json
            └── gallery-references.json
\`\`\`

A page template invokes the component type and names the data instance explicitly:

\`\`\`twig
{{ component('gallery', 'gallery-main') }}
{{ component('gallery', 'gallery-references') }}
\`\`\`

The Shorty component helper resolves the registered component type, loads the corresponding instance data in the active page context, validates it against the component's data contract, and renders the component template with that explicit data.

The instance ID is not automatically written as an HTML \`id\` attribute. Component markup uses reusable CSS classes such as \`component-gallery\`. An HTML \`id\` is only added when the markup actually needs one, and must then be unique in the rendered document.

### Direct data, nesting and render identity

Both forms use the project-local registry, the component's existing `dataSchema`
(Draft 2020-12), the same AJV validator and the same resource collection:

```twig
{{ component('button', 'contact-submit') }}
{{ component('icon', {name: data.icon, size: 'sm'}, 'icon') }}
{% for card in data.cards %}
    {{ component('card', card, card.key) }}
{% endfor %}
```

- **File form:** exactly two arguments, a component type string and an instance-ID
  string. It still loads `data/pages/<page>/components/<instance>.json`. Both IDs
  may be Twig expressions, but must be valid kebab-case IDs at runtime. Only
  registered component types are allowed; no template path can be selected.
- **Direct form:** exactly three arguments, a registered type string, a data map
  (including an empty map), and a nonempty local string key without control
  characters. Nonempty lists, scalar/null data and missing keys are rejected. Twig
  represents empty maps and empty lists identically; at the top-level direct-data
  boundary an empty value is treated as an empty map. The complete
  map is validated: a `card.key` property passed inside `card` must itself be
  permitted by that component's schema; the helper does not remove properties.
- Each render invocation creates a child scope. Direct keys must be unique in
  that scope, including across different child types. Their render identity is
  the parent render identity plus the local key. At page level, the page is the
  parent scope. Use stable keys for repeated data.
- File identity remains type/instance in the page context. Each *occurrence* of
  that instance has its own child render scope; calling the same file-backed
  parent twice does not collide with its direct children's keys. Occurrences are
  counted deterministically within their parent; they are not persistent CMS IDs.
- Render identities are internal diagnostics, not automatically emitted HTML IDs.
  Templates remain responsible for unique DOM IDs, labels and ARIA references.
- Nesting may combine both forms at any level. File-backed active type/instance
  cycles are rejected. The existing Twig render-depth limit also bounds direct
  recursion, includes and inheritance; this is a safety bound, not a proof that
  arbitrary recursive data terminates.
- Actually rendered component types are collected once for SCSS, per-page JS
  imports and component-owned assets. Importing a JS module once does not provide
  automatic per-instance DOM initialization.
- Ordinary `{% include ... with ... only %}` remains template reuse: no implicit
  component detection, instance validation or component resource registration.
  Use `component()` for a real component and includes for dependent
  partials. Inactive branches do not register resources.

`shorty component:validate` checks component files, metadata and schema validity.
`shorty validate` checks project/page configuration and component definitions; it
is not an exhaustive check of render-dependent instances. `shorty build` resolves
and validates each rendered file-backed/direct instance. No separate child-data
schema or component-dependency format is introduced.

## 3.4 Component boundaries and partials

- **Content component.** An independently positionable content area has its own component boundary or is a clearly defined composition of components. A content area with its own purpose and data can qualify even when the project uses it only once.
- **UI component.** An independently reusable control or presentation element, such as a button or icon, can be nested in content components. Reuse an existing component where its semantics, data contract and supported variants fit.
- **Cohesive data group.** Fields or list items that belong to one editorial unit can stay in its data contract. A gallery's title and image list, for example, belong to the gallery. An internal Twig partial can render each item while the gallery owns the list and its behaviour.
- **Layout-bound composition.** A page or layout can group components when their relationship is specific to that composition. Use the existing Grid Foundation for outer placement and keep the component boundaries within it. Layout wrappers, semantic HTML sections and internal fragments can stay in their owning template.

Keep a registered component's templates, styles, optional JavaScript and data contract with that component. Use the shared Foundation for shared layout rules and project-wide design values. A composition owns its placement rules and uses the existing component helper for registered children.

## 3.5 Page structure and content data

The page structure is authored directly in templates. The developer decides in the page template which components appear on a page and in which order. Shorty does not require pages to be assembled from a JSON list of component instances.

JSON supplies editorial/content data to concrete component instances. Page-specific data is stored with the page, not inside the reusable component implementation. Global content can live in `data/shared.json`.

This separation means the same component type can be used multiple times on one page or across different pages, with a separate data file for every instance.

A future visual editor is not part of v1 and must not be assumed by this decision.

## 3.6 Explicit data contracts

Components receive explicit data. They should not silently depend on variables inherited from a parent template.

Shorty validates both [file-backed and directly supplied instance data](#direct-data-nesting-and-render-identity) against the component's JSON Schema before rendering. Use `shorty build` to exercise rendered instances. Independent validation of proposed data before rendering remains a [workflow goal](#316-external-developer-and-ai-agent-workflow).

## 3.7 Editorial data versus technical metadata

The component-named JSON file inside the component directory (for example, \`components/gallery/gallery.json\`) describes its name, category, description, metadata version and data schema. Variants belong in that schema; defaults, examples and installation dependencies must not be invented as additional metadata-v1 fields.

Editorial content belongs in page-specific instance JSON files, not in the component metadata or component template. This includes labels such as “Kontakt aufnehmen” when they are content that should vary by project or page.

Invariant technical markup and implementation details can remain in templates.

## 3.8 Repeatable content

Arrays are used to represent repeatable content structures inside an instance's data file, such as gallery images, team members, accordion entries, testimonials, references, and feature or service lists.

The developer defines fields and presentation. A future editor may add, remove, edit, and reorder entries while staying within that defined structure.

Shorty v1 does not include a CMS-style content editor or a built-in AI agent. Stable page IDs, component type IDs, component instance IDs, and predictable JSON file locations are required from the beginning so developers and external AI agents can locate and validate content reliably.

## 3.9 Variants and defaults

Components may define visual or behavioural variants, along with sample/default data for development and inspection.

The precise format and relationship between component defaults, project data, and inspector preview data remain open. A separate \`preview.json\` has been considered for inspector sample data, but this is not yet a final decision.

## 3.10 Styling and behaviour

Each component owns its SCSS source. Styles are expected to be compiled into a central CSS output by default, with shared design tokens available across components.

A component may provide a JavaScript ES module if it needs behaviour. Components without behaviour do not need an empty JavaScript file.

Component-specific JavaScript should only be included/initialized when the component is present in the relevant output.

## 3.11 Component assets

A component may optionally contain an \`assets/\` directory for files intrinsic to its design or implementation. These files are part of the component source and are removed with the component.

Editorial images and media do not belong in component directories. They are stored in the project's central asset area and referenced by the relevant page-instance JSON data.

During a build, Shorty copies required component assets into the public output under a component-specific path. The public output is regenerated on a full build so assets from removed components do not remain as stale files.

## 3.12 Implemented development component page and Inspector

The development build renders registered components using their actual templates
and page-local example data. Optional `layouts/components/<id>.tpl` showcase
partials select representative variants; they are not alternative component
implementations. The Inspector operates on this rendered preview. Production
builds omit generated development pages and preview/Inspector resources while
preserving customer-authored pages. The [Core architecture](02-architecture.md#28-component-page-and-inspector)
describes the shared grouping and project design samples.

### Browser-local Inspector preferences

The existing Inspector persists area visibility, grid-overlay visibility, outlines,
preview width (Full / 768 / 390), pinned panel state and expanded/collapsed
categories and groups. Temporary hover opening is not a preference. There are no
manual grid-column or gap controls: the overlay continues to read the actual
project grid CSS, including after CSS Live Reload. When a marked grid uses the
Core Foundation, the development Inspector can also report out-of-range
responsive placements and local Subgrid overflows. It does not correct them;
cases whose CSSOM rules or geometry are ambiguous are labelled not uniquely
checkable. Production output excludes this diagnostic code.

Preferences use localStorage key `shorty:inspector:v1:<project-hash>`. The host
launcher hashes the canonical project root and passes only that hash to the
serve container (`SHORTY_INSPECTOR_PROJECT_ID`); otherwise every Docker project
would appear to be `/workspace`. Native development builds hash the loaded
project root. Only development HTML contains this opaque identity. Custom Docker
launchers mounting distinct projects at the same path must also forward a
stable, distinct 64-character hexadecimal identity. No project configuration or
content files are written.

Visibility uses stable preview IDs (`data-guide-id`). Components use their
registered IDs and the Core design samples have their own IDs. New components
start visible. Removed IDs are pruned on restore. Category and group visibility
are derived from their children. Disclosure
state uses category/group names, so renaming a group reopens it without losing
component visibility. Custom areas with missing or duplicate IDs remain usable
in the session but cannot be independently persisted.

Manual reload and Shorty EventSource Live Reload both restore the same state.
The preview iframe stays invisible until restoration completes, with a 3-second
CSS fail-open fallback if scripts cannot load. The **Einstellungen zurücksetzen**
button restores all areas, Full width, open groups, grid/outlines off and an
unpinned panel; it removes only this project's preferences.

Storage is optional: blocked access, quota errors, corrupt JSON and unknown state
versions fall back safely to defaults/session operation. A missing project
identity disables persistence. Browser storage is additionally origin-bound:
changing host/port, moving the project or clearing browser data starts fresh.
Preferences do not travel with Git and are not synchronized between open tabs.
Production builds emit neither the Inspector HTML nor its state/helper assets.

See `tests/core/inspector-state.test.js` and `tests/host/inspector-grid-diagnostics.test.js` in the source checkout for storage, isolation and grid checks.

This is development tooling, not a component library or content editor. A future
visual editor and multilingual rendering remain separate, unimplemented work.

## 3.13 Future direction: project icon-font integration

An icon-font workflow is not implemented in Shorty 2.0 Core. If a project adopts one, it may use font files generated outside Shorty with an external tool or service, for example Fontello. Shorty does not generate font files itself.

In such a project, generated font files can be placed in its `assets/fonts/` directory and the project can maintain an icon map from semantic names to glyph code points. Automated CSS-class generation and a styleguide icon overview are future tooling ideas, not current Shorty behaviour.

The integration therefore consists of three separate parts:

- externally generated font files;
- project-maintained semantic icon-to-glyph definitions;
- Optional future CSS-class generation and styleguide output based on those definitions.

The exact external generator and font file formats are not fixed. Shorty must not be coupled to Fontello specifically.


## 3.14 Navigation component

A project may implement navigation as a regular registered Shorty component. Shorty does not ship a navigation component in its neutral Core scaffold. In a project-authored implementation, markup, styling, responsive presentation, and interaction behaviour belong to the component; menu structure and labels belong to its component-instance JSON data.

Core renders project-authored links as supplied. The following navigation model in section 3.14 describes the design in [ADR-0012](decisions/ADR-0012-navigation-link-model.md). Automatic destination resolution, navigation state, language selection and related diagnostics remain future work.

### Navigation data and destinations

Navigation data is authored explicitly and independently of page discovery and sitemap generation. Shorty must not automatically turn every discovered page into a menu entry. A project may define multiple navigation instances, such as a primary site navigation, footer navigation, service navigation, sidebar navigation, in-page jump navigation, or a floating utility/navigation panel.

Each navigation item has a visible `label` and may have:

- `page`: a reference to an internal Shorty page by its stable logical page ID; Shorty resolves it to the current language's output URL during the build;
- `url`: a URL for an external destination or a project asset such as a PDF or image;
- `children`: nested navigation items;
- standard link attributes such as `target`, `rel`, `title`, and `download`, where applicable;
- `class`: optional project-defined CSS and/or JavaScript hook classes.

An item uses either `page` or `url`, not both. If neither is present, the item is a grouping/parent item without its own link destination. An item may have a destination and children at the same time. A parent may therefore link to its own overview page while also containing submenu entries.

The optional `class` field may be provided on the navigation instance and, where useful, on individual menu items. Shorty outputs these classes without interpreting them. CSS and JavaScript in the component/project define their meaning. There are no built-in JSON switches such as single-open/multiple-open or hover/click modes; these are presentation and interaction decisions implemented by the component. If no class is provided, the component's default presentation and behaviour apply.

The `target` attribute supports normal link behaviour, including `_blank`; `download` may be used for downloadable assets. These attributes are independent of the destination type.

### Navigation state and interaction

The component derives the following states from the current logical page and the navigation tree:

- `active`: the item's internal page is the current page;
- `active-parent`: the item is an ancestor of the current page in the navigation tree;
- `default`: neither of the above.

These states are independent of visual styling. The component may expose them through CSS classes or other appropriate markup.

The component owns its interaction and responsive presentation. Desktop hover behaviour, click/tap behaviour, submenu presentation, mobile off-canvas or dropdown layouts, and other responsive variants are implemented through the component's template, CSS/SCSS, and JavaScript. Shorty does not prescribe a particular visual pattern or hard-code these behaviours into navigation JSON. The same navigation data can therefore be presented differently by different component designs.

Navigation markup and interaction must use appropriate semantic HTML and support keyboard operation. Where applicable, the component provides correct relationships and state attributes such as `aria-expanded`, supports keyboard focus and activation, and allows an open submenu to be closed with Escape. Optional accessibility labels or descriptive attributes may be omitted; their absence must not make the navigation fail to render or operate.

### Where navigation components are included

The same registered navigation component can be used at different levels:

1. **Layout-level/global navigation:** Navigation instances that belong to the overall site experience are included by the layout. This is not limited to a single “main navigation”; examples include header, footer, service, language-selection, and floating/side-mounted navigation or utility panels.
2. **Page-level navigation:** A navigation needed only on particular pages is included directly in that page's template.
3. **Component-level navigation:** A navigation that belongs to a particular component may be included from that component's template.

These are different inclusion locations, not separate navigation systems. Navigation remains an ordinary registered component in all three cases. Components may compose other registered components where appropriate.

A layout declares which global navigation instances it uses and the layout positions in which they are rendered. The layout configuration references navigation instance IDs; it does not contain the menu entries themselves. Different layouts may reference different navigation instances, and the same instance may be reused by more than one layout. Positions are optional: an omitted position or instance means that nothing is rendered there, not that an empty placeholder is required. The exact configuration file location and final schema remain implementation details to be specified.

### Future direction: multilingual navigation (not in Shorty 2.0)

Navigation data is language-specific. A shared navigation instance may have one data file per language, for example:

```text
data/
└── shared/
    └── components/
        └── navigation-main/
            ├── de.json
            ├── en.json
            └── fr.json
```

The layout references the logical navigation instance; Shorty selects the data for the active language. This keeps layout configuration independent of language while allowing labels, menu structure, and destinations to differ between language versions. The same language-aware data principle applies to navigation components included by pages or nested components.

Internal `page` references use stable logical page IDs, not language-specific URLs. Shorty resolves each reference against the page available in the active language. Not every logical page is required to exist in every language.

If a referenced internal page does not exist in the active language, that menu item is omitted and a build-log information message is emitted. The build continues. If the item has valid children, it remains as a non-linked grouping item so those children remain reachable. If filtering leaves a grouping item with no valid children and it has no valid destination, it is omitted. Other sibling items are unaffected. External `url` destinations are retained; Shorty does not infer whether an external destination is translated.

If the navigation data file for the active language is missing, that navigation instance is not rendered for that language and Shorty emits an informational build-log message only. It does not stop the build, issue a warning, or silently fall back to another language's labels or menu data.

### Future direction: validation and sitemap independence

Shorty validates internal page references during the build. A reference to a page that does not exist in the project at all is a diagnostic; a page that exists in other languages but not the active language follows the informational omission behaviour described above. Sitemap generation remains independent of navigation data and menu structure.

## 3.15 Machine-readable component contracts

Component metadata and its JSON Schema form the machine-readable contract for a registered component. They are not merely descriptive documentation.

The contract must allow Shorty and external tools to determine, without inspecting template source:

- The component's stable type ID and human-readable name/description.
- Its category and any supported variants.
- Which files belong to the component and which are optional.
- The data schema, including required fields, types, nested structures, allowed values, and descriptions.
- Defaults or preview data, where those are explicitly supported.
- Declared dependencies and relevant asset or JavaScript requirements, where applicable.

The component metadata v1 envelope is implemented in [component-metadata.schema.json](../schemas/component-metadata.schema.json) and validated during discovery, `component:validate`, and project `validate`. The embedded Draft 2020-12 data schema is checked against its meta-schema. Component-instance data is validated against that contract during `shorty build`; the current project-wide `shorty validate` checks page metadata and component structure, but does not traverse every template to validate all referenced instances. Variants use instance schema properties, and preview data/Inspector are implemented through the existing development workflow. Dedicated metadata fields for defaults, variants and dependency graphs and generic documentation generation remain future contract work. These consumers must not maintain competing descriptions of the same implemented component metadata.

A component with an invalid or unsupported contract must not be silently registered as if it were valid. Diagnostics should identify the component directory and the invalid property or file.

## 3.16 External developer and AI-agent workflow

The component system must be understandable and operable through documented, stable interfaces. Shorty does not provide its own AI agent; external agents use the same project files, schemas, CLI operations, and validation rules as developers.

For a component-related task, an external tool should be able to:

1. Discover available component types and read their metadata.
2. Identify the component template, styles, optional behaviour, and declared dependencies.
3. Read the data schema before creating or changing an instance.
4. Locate a page's component instance through its stable instance ID and predictable data path.
5. Run `shorty build` to validate rendered instances. Independent validation of arbitrary proposed instances remains a future capability.
6. Run the relevant build or Inspector workflow and interpret actionable diagnostics.

The component type ID, instance ID, page ID, and language context must remain explicit. Tools must not need to infer identity from rendered HTML, visual position, or arbitrary template parsing.

External agents are not trusted sources of valid project changes by default. Their output must pass the same schema validation and build checks as changes made by a developer. Generated output is not the source of truth and must not be edited as a substitute for the structured project source.


## 3.17 Shared component conventions and architectural ownership

### Authority and scope

**Binding technical contracts:** the project-local component file/identity rules,
metadata-v1 schema, embedded Draft 2020-12 `dataSchema`, helper signatures,
validation, scoped render identity and resource registration described above.
The checked-in metadata schema and each component's own `dataSchema` remain the
machine-readable authorities. This section adds no required schemas or fields.

**Recommended semantic conventions:** the vocabulary below promotes predictable
interfaces. It does not require these seven components to exist, prescribe their
IDs, or override a project's schema. Use the same names for the same meaning
where practical; document justified project-specific differences. These are
quality/authoring conventions, not new Core validator capabilities.

| Role | Recommended instance vocabulary and meaning |
|---|---|
| Button | `label` for accessible caption, `href` for a known link target, `type` for native button action; `variant`, `size`, `disabled` for presentation/state. Do not invent an unknown destination or form action. |
| Icon | `name` for symbol identity, `size` for size; optional `label` for meaningful standalone imagery. Decorative icons are hidden from assistive technology. |
| Input | `id`, `name`, `label`, `type`, `value`; `placeholder` is not a label. Native `required`, `disabled`, `readonly`; `help`, `invalid`, `error` where supported. |
| Textarea | `id`, `name`, `label`, string `value`; `rows`, `placeholder` and the applicable field states. |
| Select | `id`, `name`, `label`, `options` with separate `value` and `label`, optional option `disabled`; selected `value` separate from display text. |
| Checkbox | Unique DOM `id`, `name`, submitted `value`, visible `label`, boolean `checked`; native required/disabled where supported. |
| Radio | Unique DOM `id` per option, common `name` within a group, distinct submitted `value`, `label`, `checked`. Group identity is not DOM identity. |

Reference: the seven actual schemas/templates in the independent Starter-Kit
(`components/button`, `icon`, `input`, `textarea`, `select`, `checkbox`, `radio`).
Their exact enums and field combinations are reference implementation choices,
not Core mandates. In particular, checkbox/radio do not currently expose the
Starter-Kit's text-field help/error API. Never claim that every role shares all
states. Schema validity alone does not establish accessibility: templates must
associate labels/help/errors, retain keyboard operation and meaningful native
semantics, and avoid duplicate DOM IDs. Unknown interactions require an explicit
project decision or an honestly static preview.

### Reuse, variants and identity

An independently reusable functional unit is a component; a dependent fragment
is a partial. Similar elements should share one definition with different
instance data when their semantics, structure and supported variants agree.
Visual similarity alone is insufficient. Do not fragment every wrapper or label
into a component. Variants use ordinary schema properties rather than duplicated
component implementations unless their actual contracts differ.

Use the extended `component()` helper for actual nested components, including
runtime arrays. Use explicit-context Twig includes for ordinary partials. The
helper validates child data and registers child resources; an include does not.
Distinguish type ID, file-backed instance ID, scoped render identity and DOM ID;
see the precise identity rules in section 3.3. Never embed Figma IDs as necessary
runtime component behavior; source bindings belong in importer provenance.

### Required fields and flexible content

A design mockup shows one supported combination of content. Require a field
only when the component needs it to function, convey its meaning or meet a
confirmed business requirement. Develop meaningful alternatives alongside
the full example. A project can restrict editorial choices later within the
combinations the component supports.

For example, a text-and-image component might support a heading, text and
image together, text and image without a heading, heading and text without
an image, text alone, image alone, or heading and image without body text.
Choose the combinations that preserve the intended function, design and
semantics for the project. There is no obligation to support every combination.

Use the existing Draft 2020-12 `dataSchema` to express these choices.

- Keep unconditional `required` lists minimal. Optional fields and groups
  must still satisfy their schemas when supplied. For example, an optional link object
  can require both a label and a destination. Use nested `required`,
  `dependentRequired` or `if`/`then` as appropriate. Check that the parent
  supplies valid data to each child it renders.
- Distinguish an absent property from `null`, an empty string and whitespace
  alone. `required` checks presence. For text that needs a non-whitespace
  character, `minLength: 1` alone is insufficient. Allow intentional empty
  values where meaningful, such as empty alt text for a decorative image.
- Base collection limits (`minItems`, `maxItems`) on the purpose of the
  collection. Decide separately whether it may be omitted, whether an empty
  list is valid and what each item requires.
- Give configuration options sensible defaults where possible. Apply them
  explicitly in the composition or template, preserving meaningful `false`
  and `0` values. Shorty's instance validator does not insert values from
  the JSON Schema `default` annotation.

Follow the [optional data and diagnostics rules](04-data-and-rendering.md#build-diagnostics-and-resilient-optional-data).
Keep invalid input visible as a validation error. For valid omissions, guard
optional Twig accesses and render only the content that remains. The template
that owns a wrapper must omit it and its spacing when its content disappears.
Omit empty headings, unused text or image columns, empty lists and their
gaps, and decoration without its content. Render links only with usable
destinations and controls only with defined actions. Preserve intentional
disabled states. A valid empty component must leave no unintended visible
output, including outer spacing added by a parent composition.

Keep text readable and images responsive as the available space changes.
For instance, when a lone image expands to full width, check its `sizes`
against that width. Preserve heading structure, accessible names and
keyboard behaviour in every supported combination.

### Project design system and layout

Every project uses one centrally configured layout foundation for its outer
placement. CSS Grid is the standard for raster-based layouts; Flexbox is
complementary, and projects must not maintain competing grid systems. The
project configuration defines its own column count, horizontal and vertical
gaps, outer margins, maximum content width and breakpoints, with responsive
values for all relevant parameters. Shorty prescribes no column count or
spacing values. SCSS generates the shared responsive layout classes from this
configuration. Templates and CMS output use those classes for placement without
per-instance CSS rules or runtime SCSS compilation.

Layout classes own outer placement; component styles own their internal visual
design and arrangement. Layout-relevant nested components respect the shared
grid geometry. The system supports full-width regions whose content remains
aligned to the project grid. The Inspector visualizes the grid actually used by
the project. Changing the global column count does not require automatic
conversion of existing placements. These principles apply to manually built
projects, Starter-Kit projects and Figma imports. The Figma importer configures
the existing project system rather than introducing a separate grid; consistent
Figma variable names may help mapping but are not an import requirement. A CMS
can select pre-generated placement classes at runtime without recompiling SCSS.
Shorty pages may serve as example CMS page compositions.

The Starter Kit can supply design values for the Core Foundation. It does not install a second grid.
The Inspector visualizes an actual marked CSS grid by reading its computed
tracks, gap and position; this does not itself configure or generate the
project's grid. Its Foundation placement diagnostics follow nested Core `.grid`
and `.subgrid` roles within that marked grid and leave component internal
grids outside those roles alone. The Core contract and diagnostic limits are
recorded in [ADR-0018](decisions/ADR-0018-shared-layout-foundation.md).

ADR-0018 also defines the project-authored Sass map, generated class names,
responsive inheritance, container responsibilities, and Subgrid semantics. These
are accepted project-facing conventions. The Core generator, Sass validation,
new-project provisioning, conflict-safe installation for existing projects,
and development Inspector placement diagnostics are implemented.

The Starter-Kit's token values, `sk-` prefix, icon set and variant enums are not
Core standards. The Foundation's default column count is an example value.
The Figma workflow configures the project's shared layout foundation; a grid
must govern its intended layout, not merely exist as an unused stylesheet. No
Starter-Kit installation/overwrite step is required for importing.

### Project production conventions

These project conventions add no metadata fields or Core validators. ADR-0018 defines the shared layout foundation.

- **Page composition:** Where a site has a Header or Footer, each is a separate
  reusable component. Pages and layouts are not registered components; they are
  represented through regular page views. A page or layout must not be registered
  merely to make it appear in the component overview. Components remain nestable
  without an added depth or category restriction.
- **Inspector groups:** The Inspector has two main groups: `UI
  Components` and `Components`. `UI Components` contains Colors and Typography
  rendered from the actual project foundation, plus Icons, Buttons, and Form
  Elements when those resources or components exist. These foundation entries
  do not require artificial component registration. `Components` contains all
  other registered components; do not subdivide it into Content and Section
  groups. Both main groups and every individual entry can be toggled separately.
- **Icons and typography:** Reusable icons take their size from the use context
  or explicit instance presentation data; shared asset selectors must not impose
  unintended global dimensions. Project typography roles centrally define
  family, weight, size, line-height, tracking, and responsive values. Visual
  roles do not determine semantic heading levels; HTML heading structure remains
  content- and document-semantic.
- **Component independence and previews:** Components must not rely on accidental
  page-specific selectors or undocumented inherited values. Explicit use of the
  shared project foundation, including documented tokens and layout classes, is
  valid. A component preview supplies the semantic parent/context needed by its
  markup and shows representative variants; for example, an `li` component is
  previewed inside a list. Use the existing `layouts/components/<id>.tpl`
  showcase contract rather than an alternative component implementation.
- **SCSS foundation for new projects:** Prefer `base.scss` as the entry point,
  with `_variables.scss` for shared values, `_colors.scss` for colors and roles,
  `_typography.scss` for font faces and typography roles, `_grid.scss` for the
  grid, container, breakpoints and ADR-0018 layout classes, and `_reset.scss`
  for browser normalization. `shorty init` supplies these files as editable
  project source from the Core foundation. Existing projects are not migrated.
  Avoid duplicate definitions. Declared SCSS partial support in the Figma
  importer remains an open implementation task.
- **Foundation previews and quality gates:** Reusable previews should use the
  existing showcase contract to display actual project colors, typography,
  icons, buttons, and form elements where present, with consistent typography
  sample text and representative component variants. Preview-only resources
  remain excluded from production builds; Starter-Kit installation is not
  required. Keep the Importer's existing six production phases and apply their
  foundation, component/Inspector, composition, and final acceptance gates to
  these criteria. Technical validity is not visual design approval; no second
  QA pipeline is introduced.

Use the existing resource contract: editorial media/global fonts in project
assets, intrinsic component resources in `components/<id>/assets/`. Reuse SVGs
and icons where meaning and source permit; avoid duplicated asset copies.
Register actual components through the helper. Install-time dependencies and
importer provenance/dependency manifests do not replace render-time resource
registration. The importer's current W path allowlist is narrower than the Core
resource contract; this remains an importer compatibility task, not a change to
the Core asset layout. No new resource format is introduced here.

### Evolving the conventions

1. Define a reusable unit and inspect existing project components/contracts.
2. Apply the common conventions; define its authoritative local `dataSchema`.
3. If a concrete use case yields a general semantic convention, add it here;
   avoid copying property schemas into a central competing catalogue.
4. Develop Starter-Kit and Figma tooling independently. Reuse an existing project
   component when its contract fits; otherwise generate/author an individual one.

New components may originate in a Starter Kit, a Figma design or a customer
project. Core owns shared technical rules and semantic guidance, not the separately maintained
reference implementations. There is no automatic synchronization, cross-package
runtime lookup, mandatory component library or new metadata registry.

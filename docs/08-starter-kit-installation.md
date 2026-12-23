# Starter-Kit installation

## Core Foundation for existing projects

An existing project can install the shared Core SCSS Grid Foundation without a Starter-Kit source:

```sh
npm exec -- shorty install foundation
```

The command uses the same six Core SCSS files as `shorty init` and places them under the project's configured `assets/styles/` path. Missing files are added, byte-identical files are skipped, and all differing files are reported before any write occurs. Conflicts cause the operation to stop without partial installation. The installer does not merge, migrate, or synchronize project styles, and never overwrites existing files. Run the normal Docker `shorty build` command afterward to validate the installed SCSS.

This command is independent of the Starter-Kit catalog and does not change `shorty install starter-kit`.

## Optional Starter-Kit

The [Shorty Starter Kit](https://github.com/francisweber/Shorty-Starter-Kit)
is released separately. Its main branch includes buttons, icons, form controls
and a slider. Check the catalog at your chosen Kit revision before selecting components. Its source is distributed under the
[Starter Kit MIT License](https://github.com/francisweber/Shorty-Starter-Kit/blob/main/LICENSE).
Keep the Kit's license and copyright notice with the Kit source you redistribute.

Run the command inside an initialized Shorty project with its matching Docker Runtime image. Use a separate local source directory. The launcher mounts the source read-only and the installer runs without network access.

```sh
shorty install starter-kit --source ../Shorty-Starter-Kit
shorty install starter-kit --source ../Shorty-Starter-Kit --all
shorty install starter-kit --source ../Shorty-Starter-Kit --components button,icon,input
```

Only the selected components and their transitive catalog dependencies are installed; Button and Icon are not implicitly required. With a terminal and no selection flag, the installer lists available components and prompts for IDs. It then prints a preflight with selected components, dependencies, existing items, files to add, conflicts and skipped items. Confirm with `j` to proceed; the default response (`N`) aborts without writing. `--dry-run` prints the same preflight and never changes files. For automated, non-interactive use, pass `--all` or `--components <ids>`; no confirmation prompt is used.

Examples:

```sh
shorty install starter-kit --source ../Shorty-Starter-Kit --components input
shorty install starter-kit --source ../Shorty-Starter-Kit --components input --dry-run
shorty install starter-kit --source ../Shorty-Starter-Kit --all
```

## Source catalog

The source root contains `starter-kit.json` and files laid out in the standard Shorty directories. Catalog paths use forward slashes and are relative to the source root. The installer maps them to the target project's configured paths.

```json
{
  "foundation": {
    "components": [],
    "files": [
      "assets/styles/_form-controls.scss"
    ],
    "designValues": [
      { "source": "assets/styles/design-values/_variables.scss", "target": "assets/styles/_variables.scss" },
      { "source": "assets/styles/_colors.scss", "target": "assets/styles/_colors.scss" },
      { "source": "assets/styles/_typography.scss", "target": "assets/styles/_typography.scss" }
    ]
  },
  "components": {
    "button": {},
    "icon": {},
    "image": {},
    "card": {
      "requires": ["image", "button"],
      "resources": [
        "data/pages/components/components/card.json",
        "data/pages/components/components/card-wide.json",
        "layouts/components/card.tpl",
        "assets/preview/card.svg"
      ]
    }
  }
}
```

Each catalog key refers to a standard component directory that is copied as a unit, including its own assets. Use `resources` for explicitly owned files outside that directory. The default preview uses the component ID as its instance ID. If the component provides a preview partial, that partial defines the entire preview, including any default example it wants to show. Use ordinary instance data and literal component calls. To enable the optional Inspector grid overlay, a preview may include an element marked with `data-guide-grid` and styled as the actual project grid. Mark the grid that defines the tracks, inside the project's container if the grid uses one. If the project already owns the page ID `components`, the installer leaves its page and preview resources alone.

`foundation.files` contains ordinary new Foundation resources such as shared component mixins. It never replaces existing files. Optional `foundation.designValues` entries map a source file to one of the three allowed Core files: `_variables.scss`, `_colors.scss`, or `_typography.scss`. Their sources contain only the Kit's global design values; `_variables.scss` source must not declare `$grid` or another `$grid-*` variable.

For design values, the installer compares the target byte-for-byte with the corresponding Core Foundation source. It replaces only an exact Core placeholder, appends the variable source after the existing Core `$grid` map, and adds a missing target only when `base.scss`, `_grid.scss`, and `_reset.scss` are present. An already initialized identical file is skipped. Any other existing contents are preserved and reported as a conflict; no SCSS merge, migration, later synchronization, or update is performed. Preflight lists each design file as an addition, one-time initialization, identical skip, conflict, or blocked by missing Foundation prerequisites. Dry-run uses the same plan without writing.

An ordinary Foundation file conflict stops installation before writing. A design-value conflict protects that individual file while allowing unrelated selected components and values to install. Optional dependents are skipped when a requirement is unavailable. The report lists additions, automatically selected dependencies, design-value results and skip reasons. The project keeps the Core `base.scss` entry point; the Starter Kit does not add a parallel global entry point.

An optional `layouts/components/showcase-layout.tpl` can wrap the preview in the project container and grid. Place the `showcase` Twig block on the grid marked `data-guide-grid`. The Core renders its content across the grid and omits the fallback horizontal padding. Projects can also mark an existing grid to enable the overlay independently. The Core owns the shared design samples and displays them under UI Components. Colors uses computed project custom properties whose values are valid colors. Typography uses the project styles when `assets/styles/_typography.scss` contains more than comments. The Core owns the page, Inspector, and overlay. Preview-specific files belong in `assets/preview/` and are excluded from production.

For Foundation diagnostics, put the `showcase` block directly inside the marked `.grid`. The Core connects the Colors and Icons sections to that grid through full-width subgrid wrappers. Their tiles use the project's generated placement classes. The standard tiles use `col-6` and `md-3`. Projects without an `md` breakpoint use the base span for Colors and the standard Icon example. Project preview partials can use the responsive classes generated for their own breakpoints. The diagnostic remains scoped to directly connected Foundation grids.

For optional visual grouping, a showcase layout can supply a `<template data-guide-members="first second">`. Its root has `data-guide-group` with the group label and contains a `data-guide-group-items` element. The Inspector groups matching sections under **Components** in the listed order. An empty group is omitted. This is preview markup and it does not affect the component contract or installation dependencies.

The Component Page and Inspector organize entries into **UI Components** and **Components**. The first presents the available Colors and Typography samples, registered `icon` and `button` components, and registered `input`, `select`, `textarea`, `checkbox`, and `radio` components under **Form Elements**. The second presents other registered components. Pages and layouts do not become component entries. The showcase still renders project Twig templates and example data. The old `layouts/components/design-system.tpl` hook is superseded by the shared design samples. Optional visual group templates remain available for other registered components.

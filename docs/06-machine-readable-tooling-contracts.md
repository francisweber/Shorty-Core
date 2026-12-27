# 6. Machine-readable component and CLI contracts

**Status:** Component metadata v1 and build result v1 implemented. Other JSON commands are proposals.\
**Scope:** Shorty 2.0 v1\
**Purpose:** Define the minimum stable interfaces used by Shorty itself, developers, and external tools/AI agents.

This document turns the architectural requirements in [ADR-0013](decisions/ADR-0013-external-ai-agent-compatibility.md) into a concrete starting contract. It deliberately separates decisions that can be made now from details that still need implementation validation.

Metadata v1 and embedded schemas are binding implemented interfaces. Semantic guidance lives centrally in [the component system](03-component-system.md#317-shared-component-conventions-and-architectural-ownership) and adds no schema fields. Only `build` implements the JSON CLI envelope described below.

## 6.1 Contract principles

1. A component has one authoritative, machine-readable metadata file.
2. JSON Schema is the authoritative definition of valid component-instance data.
3. Component identity is derived from its project path, not duplicated in metadata.
4. The CLI exposes the same operations to humans and external tools.
5. The production build provides structured output and documented diagnostic codes.
6. Standalone validation of arbitrary component instances remains a goal. The build validates the instances it renders.
7. Human-readable output remains the default. Machine-readable output is explicitly requested.
8. A contract change must be deliberate and versioned. Unknown major contract versions must not be silently interpreted as the current version.

## 6.2 Component identity and files

A component lives in a directory directly below `components/`. The directory name is its stable component type ID and must follow the existing kebab-case naming convention.

Example:

```text
components/
└── feature-grid/
    ├── feature-grid.json
    ├── feature-grid.tpl
    ├── feature-grid.scss
    ├── feature-grid.js       # optional
    └── assets/               # optional
```

The metadata filename is the component ID plus `.json`. The ID is derived from the directory name and is exposed by discovery results. It is not repeated as an editable `id` property in the metadata file.

The required files and their roles are:

| File | Requirement | Purpose |
|---|---|---|
| `<id>.json` | Required | Machine-readable component metadata and data contract |
| `<id>.tpl` | Required | Twig component template |
| `<id>.scss` | Required | Component styles |
| `<id>.js` | Optional | Component behaviour |
| `assets/` | Optional | Component-owned assets |

The metadata filename and required-file convention are authoritative. A component with missing required files or invalid metadata is not registered as valid.

## 6.3 Metadata document — initial v1 shape

The metadata document uses JSON and contains these required properties:

| Property | Type | Meaning |
|---|---|---|
| `metadataVersion` | integer | Version of the metadata contract; initially `1` |
| `name` | string | Human-readable component name |
| `description` | string | Short explanation of the component's purpose |
| `category` | string | Project-defined component category |
| `dataSchema` | object | JSON Schema for the component-instance data |

The metadata document is validated against the checked-in platform schema at `schemas/component-metadata.schema.json`. This schema is the authoritative definition of the metadata v1 envelope. The embedded `dataSchema` is a separate JSON Schema document; the runtime validates it against the JSON Schema Draft 2020-12 meta-schema before using it to validate component instances.

The initial shape is intentionally small. The component ID comes from the directory name. The metadata does not repeat file paths that can be derived from the component convention.

Example:

```json
{
  "metadataVersion": 1,
  "name": "Feature Grid",
  "description": "Displays a group of features in a responsive grid.",
  "category": "content",
  "dataSchema": {
    "$schema": "https://json-schema.org/draft/2020-12/schema",
    "type": "object",
    "properties": {
      "headline": {
        "type": "string",
        "description": "Optional heading displayed above the grid."
      },
      "items": {
        "type": "array",
        "items": {
          "type": "object",
          "properties": {
            "title": { "type": "string" },
            "text": { "type": "string" }
          },
          "required": ["title", "text"],
          "additionalProperties": false
        }
      }
    },
    "required": ["items"],
    "additionalProperties": false
  }
}
```

### Validation rules

- Metadata must be valid JSON and conform to `schemas/component-metadata.schema.json`.
- `metadataVersion` must be supported by the running Shorty version.
- Required string properties must not be empty or whitespace-only.
- `dataSchema` must be a valid JSON Schema using the JSON Schema 2020-12 dialect.
- Component-instance JSON referenced by templates is validated against `dataSchema` during `shorty build`.
- Unknown metadata properties are rejected in v1.
- The component ID is derived from the directory name; a conflicting manually declared ID is not possible because the metadata shape does not contain one.

The exact allowed category vocabulary is project-defined in v1. Shorty may display categories in the Inspector but must not require a global fixed list of categories.

## 6.4 Component discovery result

Internal discovery uses a normalized registry entry. This is not a public JSON CLI response. Consumers must use this result rather than independently reconstructing component information from directory contents.

A valid entry contains:

- `id`: directory-derived component type ID.
- `name`, `description`, and `category`: metadata values.
- `directory`: project-relative component directory.
- `files`: normalized project-relative paths for metadata, template, stylesheet, and optional JavaScript.
- `dataSchema`: the parsed JSON Schema.
- `variants` and `dependencies`: omitted until their contract is defined.

Discovery reports invalid components as diagnostics. It must not silently skip them or expose them as valid registry entries. Whether discovery continues after finding an invalid component is a command-level policy; the diagnostics must retain every detected issue.

## 6.5 Instance data contract

File-backed instances use `component(type, instanceId)` and retain their page-local JSON identity. Direct instances use `component(type, dataMap, localKey)`. Both forms validate against the same embedded `dataSchema`; no parallel data contract is introduced. Type and instance IDs may be runtime expressions, but must resolve to valid registered types / valid instance IDs. Direct keys are local to the parent render invocation, unique across child types, and are not HTML IDs.

The component-system document's “Direct data, nesting and render identity” section defines signatures, key scopes, repeated parents, recursion bounds and resource registration. Ordinary Twig includes remain partials with no implicit schema check or registration.

AJV validation remains independent of Twig, but selecting the actual instances requires rendering. `component:validate` and project `validate` check definitions/configuration, not all possible direct/file-backed data. The build validates the instances it actually renders; errors identify the type, file or scoped render identity and failing data path.

## 6.6 CLI output modes

Text remains the default. The host launcher and container CLI support the following production builds:

```sh
shorty build
shorty build --format text
shorty build --format json
shorty build --component-css
shorty build --component-css --format json
shorty build --format json --component-css
```

Each option may appear once, in either order. `--format` takes one separate value, `text` or `json`. Unknown, incomplete, duplicate or conflicting options fail with exit code 2. If the arguments explicitly contain `--format json`, even usage errors use JSON. Other commands retain their existing interfaces.

JSON mode is non-interactive. Standard output contains a single JSON document. Technical logs and compiler warnings go to standard error. The host waits for Docker to finish and rejects incomplete or inconsistent results.

## 6.7 JSON result envelope

The build reports its results only after the output transaction succeeds. This example uses `https://example.test/portfolio/` as the deployment base.

```json
{
  "schemaVersion": 1,
  "ok": true,
  "command": "build",
  "data": {
    "output": "public/site",
    "deploymentPath": "/portfolio/",
    "pages": [
      { "pageId": "about", "filename": "about.html", "urlPath": "about.html", "assetBase": "", "components": [] },
      { "pageId": "detail", "filename": "references/example/index.html", "urlPath": "references/example/", "assetBase": "../../", "components": ["button", "icon"] },
      { "pageId": "home", "filename": "index.html", "urlPath": "./", "assetBase": "", "components": ["button", "hero", "icon"] },
      { "pageId": "not-found", "filename": "404.html", "urlPath": null, "assetBase": "/portfolio/", "components": [] }
    ]
  },
  "diagnostics": []
}
```

All fields shown are required. Paths use forward slashes.

| Field | Type | Meaning |
|---|---|---|
| `schemaVersion` | integer | CLI result version `1`, independent of the metadata version |
| `ok` | boolean | True exactly when the command exits successfully |
| `command` | string | `build` |
| `data` | object or null | Build data on success, always `null` on failure |
| `diagnostics` | array | Structured diagnostics, empty on success |
| `data.output` | string | Configured output directory relative to the project root |
| `data.deploymentPath` | string | Path from `site.url` with leading and trailing slashes, e.g. `/` or `/portfolio/` |
| `data.pages` | array of objects | Production pages in Core page-ID order, including `noindex` and sitemap exclusions. No development showcase or Inspector entries. |
| `pageId` | string | Internal page ID, independent of the output name |
| `filename` | string | HTML file relative to `data.output` |
| `urlPath` | string or null | URL reference relative to `deploymentPath`. `./` selects the home URL. Only the assigned 404 page has `null`. |
| `assetBase` | string | Prefix used during rendering, including the empty string at the root, `../` segments for nested output and the deployment path on the error page |
| `components` | array of strings | Unique component type IDs in Core render-result order (sorted by ID). Includes rendered nested, file-backed and direct instances. Empty when none rendered. |

The result reuses the [resolved routes and rendered components](04-data-and-rendering.md#initial-implemented-build-convention). It contains no instance content or dependency tree. An ID in `components` does not imply a separate CSS file in the default build. Changing the output format adds no production files or markup and leaves CSS versions and asset references unchanged.

For example, run `npm exec -- shorty build --format json > build-result.json` from the project root. Keep the report outside the production directory. Check the command status and inspect the result with Python:

```python
import json
from pathlib import Path
from urllib.parse import urljoin

result = json.loads(Path("build-result.json").read_text(encoding="utf-8"))
if result["schemaVersion"] != 1 or result["command"] != "build" or not result["ok"]:
    raise SystemExit(result["diagnostics"])
data = result["data"]
pages = {page["pageId"]: page for page in data["pages"]}
for page_id, page in pages.items():
    file = Path(data["output"]) / page["filename"]
    route = page["urlPath"]
    url = None if route is None else urljoin(data["deploymentPath"], route)
    print(page_id, file, url, page["components"])
```

A failed build never reports files from an earlier successful build. The existing output transaction still protects the previous production tree.

```json
{
  "schemaVersion": 1,
  "ok": false,
  "command": "build",
  "data": null,
  "diagnostics": [
    { "severity": "error", "code": "SHORTY_PAGE_ASSIGNMENT_INVALID", "message": "site.homePage verweist auf eine unbekannte Seite: 'missing'." }
  ]
}
```

## 6.8 Diagnostic contract

Build failures include at least one error diagnostic. This example shows a schema error for a file-backed component instance. The build supplies optional context only where available.

```json
{
  "severity": "error",
  "code": "SHORTY_COMPONENT_SCHEMA_INVALID",
  "message": "must be string",
  "file": "data/pages/home/components/feature-grid-home.json",
  "pointer": "/items/0/title",
  "componentId": "feature-grid",
  "instanceId": "feature-grid-home",
  "pageId": "home"
}
```

Required properties are `severity`, `code`, and `message`. Other properties are optional and omitted when they cannot be determined.

- `severity`: `error`, `warning`, or `info`.
- `code`: stable, documented machine-readable identifier. Consumers must not parse the human-readable message to determine error type.
- `message`: concise human-readable explanation.
- `file`: project-relative path where applicable.
- `line` and `column`: one-based integer positions where available. Other diagnostic fields are strings.
- `pointer`: JSON Pointer to the invalid value where applicable.
- `componentId`, `instanceId`, `pageId`, and `language`: contextual identifiers where applicable.

Use `code` for automation. Diagnostic wording may change. In addition to existing `SHORTY_PROJECT_*` configuration and lock errors, build v1 reports:

- `SHORTY_BUILD_USAGE`, `SHORTY_HOST_TOOLCHAIN`, `SHORTY_DOCKER_UNAVAILABLE` and `SHORTY_RUNTIME_ERROR` for invocation or runtime failures.
- `SHORTY_PAGE_ASSIGNMENT_INVALID`, `SHORTY_PAGE_OUTPUT_COLLISION` and `SHORTY_PAGE_DATA_INVALID` for page errors.
- `SHORTY_COMPONENT_INVALID` and `SHORTY_COMPONENT_SCHEMA_INVALID` for component definitions and instance validation.
- `SHORTY_RENDER_FAILED`, `SHORTY_SASS_FAILED` and `SHORTY_ASSET_CONFLICT` for rendering, compilation and asset failures.
- `SHORTY_BUILD_FAILED` for other build failures.

The error document contains no partial output list. Configuration values, compiler source excerpts and stack traces are not part of this interface.

## 6.9 Exit codes

The build uses these exit codes in text and JSON modes:

| Exit code | Meaning |
|---|---|
| `0` | Command completed successfully; no errors |
| `1` | Operation failed, including validation or build errors |
| `2` | Invalid command usage or arguments |
| `3` | Project or legacy lock schema unavailable, or required Twig runtime dependency missing |

The host preserves nonzero Docker and process exit codes, including 127 for a missing executable and 130/143 for forwarded interrupts. In JSON mode a handled failure always has `ok: false`. A missing runtime image requires an explicit `shorty image build`. A process killed before it can respond cannot guarantee a document.

Warnings and informational diagnostics do not by themselves cause a non-zero exit code. A command that cannot complete because of an error must return a non-zero code.

## 6.10 Initial command surface

The following commands define the intended public interface. The implementation status below distinguishes commands already available in the current CLI from commands that remain planned.

| Command | Purpose | Machine-readable result |
|---|---|---|
| `shorty component:list` | Discover and list registered components | Text output implemented; JSON output planned |
| `shorty component:validate <id>` | Validate one component's metadata, files, and contract | Text output implemented; JSON output planned |
| `shorty validate` | Check configuration, page metadata, output routes, shared data and component definitions | Text output. Rendered instances and opt-in SEO are checked during the build. |
| `shorty init [directory]` | Create the neutral project scaffold and pin Shorty from the public Git repository to a full commit | Text output implemented; JSON output planned |
| `shorty build [--component-css] [--format text\|json]` | Generate static HTML pages, assets, and sitemap | Twig HTML, page/component instance schema validation, component/global SCSS, copied project assets, component ES modules, and XML sitemap implemented. `--component-css` emits [individual component stylesheets](04-data-and-rendering.md#individual-component-css). Build JSON v1 is implemented (sections 6.6–6.9). |
| `shorty serve [port]` | Build, serve locally, and rebuild on source changes | Text output implemented; JSON output planned |
| `shorty component:create <id>` | Create a component scaffold | Text output implemented; JSON output planned |
| `shorty image build` | Build and verify the local Shorty Runtime image explicitly | Implemented; no implicit build or download from ordinary project commands |
| `shorty install foundation` | Add the shared Core SCSS Foundation to an existing project | Text output implemented; reports conflicts before writing |
| `shorty install starter-kit` | Install selected components and applicable design values from a separate local source | Text output implemented; supports dry-run, selection, and preflight |

Existing command names remain subject to ADR-0003. Adding JSON output must not change the meaning of existing text-mode commands.

## 6.11 Compatibility and evolution

These rules apply to component metadata v1 and build result v1. JSON output for other commands remains a proposal.

- Version CLI result envelopes independently of component metadata.
- Adding an optional property is normally a compatible change.
- Removing or changing the meaning/type of a required property is a breaking contract change.
- Diagnostic codes are stable; message text is not a machine interface.
- Unsupported major contract versions produce an actionable error rather than best-effort interpretation.
- External tools should tolerate unknown optional properties and should not assume undocumented fields.

## 6.12 Deliberately deferred

The following are not fixed by this initial contract:

- Component variants and their schema.
- Preview/default data format and whether it lives in metadata or a separate file.
- Dependency declarations and asset dependency graphs.
- A fixed category taxonomy.
- Exact discovery continuation policy after invalid components.
- Complete diagnostic code catalogue.
- Payloads for commands other than `build`.
- Which additional commands will support JSON output.

These details should be resolved through implementation and tests, while preserving the stable principles. The build result v1 contract remains in effect.

## 6.13 Current CLI implementation — component commands

The first implemented CLI milestone covers component scaffolding, component validation, and component discovery. The current implementation uses the metadata contract and central schema described above.

### Implemented commands

```bash
node bin/shorty.js component:create <id>
node bin/shorty.js component:create <id> --with-js
node bin/shorty.js component:validate <id>
node bin/shorty.js component:list
node bin/shorty.js --help
```

- `component:create` creates the required `<id>.json`, `<id>.tpl`, and `<id>.scss` files.
- The optional `--with-js` flag also creates `<id>.js`.
- The metadata scaffold is validated before files are written. If creation fails partway through, the command attempts to remove the files it created.
- `component:validate` checks the component name, required files, metadata JSON, the metadata envelope schema, and the embedded JSON Schema Draft 2020-12 meta-schema.
- `component:list` inspects component directories and reports each component as `valid`, `incomplete`, or `invalid`, including detected diagnostics.
- Required `.tpl` and `.scss` files must exist as regular, non-empty files. The metadata file must exist and contain valid JSON.
- The metadata envelope and embedded data schema are validated with AJV 8 using its Draft 2020-12 implementation.

### Component creation and listing behaviour

The current scaffold and listing commands follow these rules:

- Component IDs must use lowercase kebab-case: start with a lowercase letter and contain lowercase letters, digits, and single hyphen-separated segments.
- `component:create` creates the three required files in the configured components directory. It must not overwrite an existing component directory.
- `--with-js` adds the optional JavaScript scaffold; without the flag, no JavaScript file is created.
- Unknown options and extra positional arguments are usage errors (exit code `2`).
- `component:list` sorts component directories by ID and reports each component as `valid`, `incomplete`, or `invalid`. It includes per-component diagnostics and a total status summary.
- An incomplete or invalid component does not make the listing operation itself fail; use `component:validate` or `validate` to obtain a validation exit code.

The CLI integration tests cover scaffold contents, optional JavaScript generation, invalid names, duplicate creation, sorted status reporting, empty component directories, and argument errors.

### Current exit-code behavior

| Exit code | Current component CLI meaning |
|---|---|
| `0` | Command succeeded; validation passed |
| `1` | Component validation or operation failed |
| `2` | Invalid command usage or arguments |
| `3` | Central component metadata schema is missing |

### Current scope and limitations

Component commands use human-readable output. Only `shorty build` supports `--format json` and the versioned result described in sections 6.6–6.9. Component instances are checked during rendering.

## 6.14 Current CLI implementation — project initialization

The initial project initializer is available as:

```bash
shorty init
shorty init <project-directory>
```

- Without an argument, the current working directory is initialized.
- With a directory argument, the target is resolved relative to the current working directory.
- The project name is derived from the target directory name.
- The initializer creates `shorty.config.json` and all seven standard directories defined by the project configuration contract.
- The initializer creates a private local npm project and installs `shorty-cli` from the public GitHub repository using the full immutable Git commit of the currently installed Shorty version.
- `package.json` records the Shorty version and exact Git commit; npm creates `package-lock.json` from the actual installation. New projects do not create `shorty.lock.json` as a second version authority.
- `.npmrc` contains `allow-git=root` for npm 12 Git dependency approval. Existing compatible `.npmrc` settings are preserved.
- `init` runs on the host because it creates static files and performs the local npm installation. It does not require Docker or the runtime image.
- If package files already exist, `init` proceeds only when they already bind the same Shorty version and commit and that package is installed. A mismatched or partial package setup is not overwritten.
- The initializer adds a neutral base layout, editable home and error pages with data and [site assignments](07-project-configuration.md#77-configuration-schema), and the six editable SCSS Grid Foundation files from `src/core/project/grid-foundation/assets/styles/`. The project files are copied from the package's single Core source rather than duplicated in the starter template. The configured Sass map is project-owned and can be edited before rebuilding. Init does not add UI components, a styleguide, preset design tokens, or a Starter Kit.
- Existing standard directories are preserved.
- An existing `shorty.config.json` is never overwritten.
- An existing `shorty.lock.json` is never overwritten.
- Existing files at any starter-file path are never overwritten; initialization stops before writing if one is present.
- If a standard directory path is occupied by a regular file, initialization stops before writing the configuration.
- The initializer writes the supported v1 configuration shape with `site.url` intentionally empty as a placeholder. The user must set an actual HTTP(S) base URL before `validate` or `build`; existing projects without `site.url` must migrate their configuration. Project validation runs inside the Docker Runtime.

The first invocation in an empty directory uses a temporary clean checkout selected by full commit: clone the public Git repository without checking out a moving branch, detach at the selected commit, then run its `bin/shorty.js init` with Node. The initializer installs the matching dependency into the website project and verifies npm's resolved lock entry. It does not publish to npm, install Shorty globally, build or download the Docker image, or automatically update an existing Shorty version. After initialization, `npm exec -- shorty image build` explicitly builds the local runtime image. The starter files are ordinary editable project source, not a centrally maintained component library.

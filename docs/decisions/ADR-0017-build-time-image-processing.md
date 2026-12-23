# ADR-0017 – Build-time image derivatives

Status: **Accepted and implemented.**

Date: 2026-12-02. The original proposal is retained as history. See the [rendering contract](../04-data-and-rendering.md#build-time-image-utility) for current usage.

## Verified baseline before implementation

- `src/core/site-builder.js::processProjectAssets()` compiles SCSS and copies other global assets unchanged. `writeAssets()` copies assets of registered components. Neither resizes or transcodes images.
- `renderPage()` delegates to `src/core/render/twig-worker.php`; its current helper is `component()`. Core has no standard Image component or responsive image data schema. Project components own their HTML/dataSchema, including alt text, dimensions, loading and crop presentation.
- `buildProject()` stages output transactionally before promotion. Its synchronous interface and rollback behaviour should remain intact.
- Runtime Node dependencies are AJV/Sass (`docker/runtime/package.json`); the standard Dockerfile has no image encoder. Development/production isolation already exists; image optimisation is not implemented merely because production output excludes Inspector assets.

The reference project was tested at a fixed revision. The reported 146.4 MiB output is explained by original high-resolution rasters, not by Inspector resources. Lazy loading defers bytes; it does not reduce complete-page transfer.

## Approved decision

Add **Sharp as a pinned build dependency of the Docker runtime**, with platform-specific optional packages retained in the lockfile. No dependency on Figma Importer or Starter Kit, no encoder on the generated website and no host tool requirement. This material native dependency was explicitly approved before installation.

Sharp documents JPEG/PNG/WebP/AVIF support, transparency, no-enlargement resize, and prebuilt Linux musl ARM64/x64 binaries. The completed installation qualification is recorded below. Relevant primary documentation:

- https://sharp.pixelplumbing.com/install/
- https://sharp.pixelplumbing.com/api-resize/
- https://sharp.pixelplumbing.com/api-output/

Alternatives: PHP GD would also add native runtime dependencies and offer a narrower implementation. The locally installed `cwebp`/macOS `sips` tools are not standard Docker capabilities and must not become hidden host prerequisites. An external image CDN is unnecessary for this static build requirement.

## Small integration within the existing build

- Introduce an opt-in neutral Twig image utility returning source/srcset data, not a Core Image component and not arbitrary rewritten HTML. Existing components may adopt it without changing their public content schemas; the implemented API is specified below.
- Read source metadata once per build, expose the source catalogue to rendering, collect derivative requests during Twig rendering, and encode only requested variants in the existing staging transaction. Batch Node image work so there is no process per image. Keep the synchronous `buildProject()` API and atomic promotion; no new parallel project/build pipeline.
- Accept only regular local files in configured project asset roots or registered component asset directories; reject traversal, symlink escapes, malformed/oversized inputs and output collisions. No automatic external downloads.
- Keep source images immutable. Derivative identity includes source SHA-256, transform options and pinned encoder identity; identical bytes/settings share output. No timestamps or source absolute paths in names.
- Leave old project output unchanged unless optimisation is explicitly enabled/adopted. No global automatic HTML/CSS interpretation, viewport measurement or component-name inference.

## Proposed defaults and limits

- JPEG/PNG/WebP static rasters first; WebP quality 80, alpha quality 100; width candidates 320/640/960/1280/1920 px. Configurable project width list and quality, no enlargement, deduplicated capped widths. Treat these as proposed defaults to qualify visually, not a guarantee of correct quality for every image.
- Preserve aspect ratio. Do not recrop or double-apply Figma filters. Existing CSS crop/overlay and intrinsic layout remain component responsibilities; normalise orientation/colour handling explicitly and test it.
- SVG remains SVG. Animated inputs and unsupported formats are reported/preserved rather than silently flattened. AVIF deferred initially to avoid two encoder/quality regimes and longer builds before WebP is qualified.
- `srcset` describes actual encoded widths. **`sizes` belongs to the layout:** cropped elements may be wider than their visible frame. Core cannot reliably infer it from intrinsic dimensions. Missing sizes must be visible in diagnostics; any conservative fallback must be documented.
- Keep loading/alt/fetch priority under component control. No global lazy-loading of likely above-fold images.
- Derivatives alone do not shrink the folder if originals are also published. Preserve legacy copying by default. Allow an explicit source-only publication policy for managed images in an opted-in project; do not remove unknown/unmanaged assets through filename or usage heuristics. Mixed raw/helper references require diagnostics and retention or failure, not broken output. This policy must be explicit in the reference project test copy.
- Byte determinism is required within the same pinned runtime/encoder. Cross-platform or encoder-upgrade equivalence must not be promised without evidence.

## Implementation and historical acceptance

Core uses Sharp 0.35.6 in the Docker runtime. WebP output is opt-in. The defaults are widths of 320, 640, 960, 1280 and 1920 pixels, quality 80 and publication of originals. The project controls which assets use the helper. Animated inputs are rejected.

The initial reference comparison confirmed smaller transfers and repeatable output at the cost of more encoding time. Results depend on source media, layout and browser selection. The checks covered local assets, orientation, transparency, no upscaling, path safety and preservation of the last successful output. No cross-platform byte guarantee is implied.

### Follow-up backlog: derivative cache

Not implemented in this change: persist generated derivatives between builds and
reuse unchanged variants. Cache invalidation must include source bytes, effective
optimization parameters (widths, quality, format/orientation handling) and encoder
version. CSS-, template- and JSON-only edits should not trigger fresh encoding
when image requests and sources are unchanged. Keep this inside the existing
image pipeline; preserve source assets and transactional output safety.

## Historical verification (2026-12-02)

The image and Inspector snapshot passed its Docker test target and deterministic output checks. A local bind-mount timeout prevented completion of the Docker integration test at that time. For current qualification use the [runtime test procedure](../../docker/runtime/README.md#complete-test-coverage-host-plus-container) at the exact revision under review.

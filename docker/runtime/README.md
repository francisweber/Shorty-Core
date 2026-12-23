# Shorty Docker Runtime Image

The Dockerfile in this directory builds Shorty's local runtime image. The normal `shorty image build` command uses the installed Shorty package as its build context; it does not copy the active website project into the image and does not pull or publish an image. The image tag is tied to the installed Shorty version and Git commit. Images are rebuilt only after the explicit `shorty image build` command; normal `validate`, `build`, and `serve` commands do not update them.

## Runtime toolchain

- Node.js `24.22.2` and npm `12.2.2` are installed in the image.
- PHP `8.5.12` runs the Twig worker.
- `package.json` and `package-lock.json` pin the container-side AJV and Sass dependencies.
- `composer.json` and `composer.lock` pin Twig and its PHP dependencies.
- Composer `2.11.1` is downloaded only during image construction. `scripts/prepare.js` verifies its SHA-256 checksum, installs the locked Composer dependencies without development packages, and checks Twig's autoloader.
- The final runtime runs as UID/GID `1000:1000` and receives the website project as a host bind mount. Generated output is written to that host project.

The PHP worker loads the Composer autoloader from `docker/runtime/vendor/autoload.php` in the image.

## Build targets and contexts

The default `runtime-final` target is the image used by `shorty validate`, `shorty build`, and `shorty serve`. The host launcher builds it locally only when the user runs `shorty image build`. It does not use a registry or a moving `latest` tag.

The `test` target runs all container-suitable tests via `npm run test:container` (`tests/cli/` and `tests/core/`). This includes rendering, nested components, validation, assets, installation, init/serve and runtime preparation. Build it from the full Shorty repository checkout, for example:

```sh
docker build --target test --file docker/runtime/Dockerfile .
```

The test target copies `tests/` from that repository context. Tests are intentionally excluded from the normal npm package installed in a website project, so the test target is not buildable from the installed website package. The regular `runtime-final` target remains buildable from that package without tests.

## Complete test coverage: host plus container

`tests/host/` contains the host launcher/bootstrap tests (Git required) and the
Docker end-to-end/identity tests (Git checkout and Docker daemon required).
They deliberately do not run inside the runtime image. The production runtime
needs neither Git nor a Docker client/socket. No test cases were removed.

Run the host group from a disposable full Core checkout. The Inspector browser test uses Sass from the locked runtime dependencies and a local Chrome installation. Allow loopback connections. The Docker test target above runs the complementary CLI and Core groups, including PHP/Twig rendering.

```sh
npm ci --prefix docker/runtime --ignore-scripts
node --test tests/host/*.test.js
```

The host group skips the live Docker case by default. For full qualification, first initialize a disposable website at the same published commit, run `npm ci` and explicitly build its image with `npm exec -- shorty image build`. Back in the clean Core checkout, run:

```sh
SHORTY_DOCKER_INTEGRATION=1 \
SHORTY_IMAGE="shorty-runtime:$(node -p "require('./package.json').version")-$(git rev-parse HEAD)" \
node --test tests/host/*.test.js
```

The integration test checks the image tag and OCI labels against the CLI version and checkout HEAD. It never builds or pulls an image. An uncommitted source tree cannot establish this release identity. A native `npm test` also needs the rendering dependencies on the host. The split workflow above keeps PHP and Composer in Docker.

## Optional image encoder

The runtime manifests lock **Sharp 0.35.6**, including platform-specific optional packages. Use the existing `npm ci --ignore-scripts` image construction; do not omit optional dependencies. Runtime build/final smoke checks require the WebP codec, and the Docker test target exercises encoding, alpha, orientation, component assets, determinism and failure handling. No Homebrew utilities, PHP GD or host image tools are needed.

The implemented image feature is opt-in through `shorty.config.json`; see [project configuration](../../docs/07-project-configuration.md). Sharp is a build tool, not a dependency of the published static website. Linux ARM64/musl was exercised here with a fresh locked installation; other supported architectures still need native qualification rather than an assumed cross-platform byte identity.

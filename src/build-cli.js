// Shared by the dependency-free host launcher and the container CLI.
function wantsBuildJson(argv) {
    return argv[0] === "build" && argv.some((arg, i) => arg === "--format" && argv[i + 1] === "json");
}

function parseBuildOptions(args) {
    let componentCss = false;
    let format;
    for (let i = 0; i < args.length; i++) {
        if (args[i] === "--component-css" && !componentCss) {
            componentCss = true;
        } else if (args[i] === "--format" && format === undefined && ["text", "json"].includes(args[i + 1])) {
            format = args[++i];
        } else {
            return { error: "Fehler: build benötigt keine zusätzlichen Argumente. Erlaubt sind jeweils einmal --component-css und --format text oder --format json." };
        }
    }
    return { componentCss, format: format || "text" };
}

function buildResult(data, diagnostics = []) {
    return { schemaVersion: 1, ok: data !== null, command: "build", data, diagnostics };
}

function buildFailure(code, message, context = {}) {
    return buildResult(null, [{ severity: "error", code, message, ...context }]);
}

module.exports = { wantsBuildJson, parseBuildOptions, buildResult, buildFailure };

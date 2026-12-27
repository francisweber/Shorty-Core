const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const CLI_PATH = path.resolve(__dirname, "../../bin/shorty-container.js");

function createBuildProject(context, instanceData = { heading: "A <useful> card" }) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shorty-build-"));
    context.after(() => fs.rmSync(root, { recursive: true, force: true }));

    fs.writeFileSync(path.join(root, "shorty.config.json"), JSON.stringify({
        configVersion: 1,
        project: { name: "build-test" },
        site: { url: "https://example.test/" }
    }));

    const componentDirectory = path.join(root, "components", "card");
    fs.mkdirSync(componentDirectory, { recursive: true });
    fs.writeFileSync(path.join(componentDirectory, "card.json"), JSON.stringify({
        metadataVersion: 1,
        name: "Card",
        description: "Build test component.",
        category: "content",
        dataSchema: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "object",
            properties: { heading: { type: "string" } },
            required: ["heading"],
            additionalProperties: false
        }
    }));
    fs.writeFileSync(path.join(componentDirectory, "card.tpl"), "<article>{{ data.heading }}</article>\n");
    fs.mkdirSync(path.join(componentDirectory, "assets"), { recursive: true });
    fs.writeFileSync(path.join(componentDirectory, "assets", "card.svg"), "<svg class=\"card\"></svg>\n");
    fs.writeFileSync(
        path.join(componentDirectory, "card.scss"),
        ".card { color: red; background-image: url('./assets/card.svg'); }\n"
    );
    fs.writeFileSync(
        path.join(componentDirectory, "card.js"),
        "import './helper.js';\ndocument.documentElement.dataset.cardModule = 'loaded';\n"
    );
    fs.writeFileSync(path.join(componentDirectory, "helper.js"), "export {};\n");

    const pageDirectory = path.join(root, "pages", "home");
    fs.mkdirSync(pageDirectory, { recursive: true });
    fs.writeFileSync(
        path.join(pageDirectory, "home.tpl"),
        "<!doctype html><h1>{{ page.title }}</h1>{{ component('card', 'intro') }}<script type=\"module\" src=\"assets/scripts/site.js\"></script>\n"
    );

    const globalAssets = path.join(root, "assets");
    fs.mkdirSync(path.join(globalAssets, "styles"), { recursive: true });
    fs.mkdirSync(path.join(globalAssets, "scripts"), { recursive: true });
    fs.mkdirSync(path.join(globalAssets, "img"), { recursive: true });
    fs.writeFileSync(path.join(globalAssets, "styles", "_tokens.scss"), "$brand: #123456;\n");
    fs.writeFileSync(
        path.join(globalAssets, "styles", "site.scss"),
        '@use "tokens"; body { color: tokens.$brand; background-image: url("../img/bg.svg"); }\n'
    );
    fs.writeFileSync(path.join(globalAssets, "img", "bg.svg"), "<svg></svg>\n");
    fs.writeFileSync(path.join(globalAssets, "scripts", "site.js"), "import './helper.js';\n");
    fs.writeFileSync(path.join(globalAssets, "scripts", "helper.js"), "export {};\n");

    const pageDataDirectory = path.join(root, "data", "pages", "home");
    const componentsDataDirectory = path.join(pageDataDirectory, "components");
    fs.mkdirSync(componentsDataDirectory, { recursive: true });
    fs.writeFileSync(path.join(pageDataDirectory, "page.json"), JSON.stringify({
        title: "A <page>"
    }));
    if (instanceData !== null) {
        fs.writeFileSync(
            path.join(componentsDataDirectory, "intro.json"),
            JSON.stringify(instanceData)
        );
    }

    return root;
}

function addPage(root, pageId, pageData, template = "<html><head></head><body><h1>{{ page.title }}</h1></body></html>\n") {
    const templateDirectory = path.join(root, "pages", pageId);
    const dataDirectory = path.join(root, "data", "pages", pageId);
    fs.mkdirSync(templateDirectory, { recursive: true });
    fs.mkdirSync(dataDirectory, { recursive: true });
    fs.writeFileSync(path.join(templateDirectory, `${pageId}.tpl`), template);
    fs.writeFileSync(path.join(dataDirectory, "page.json"), JSON.stringify(pageData));
}

function runBuild(cwd, args = ["build"]) {
    return spawnSync(process.execPath, [CLI_PATH, ...args], {
        cwd,
        encoding: "utf8"
    });
}

function runDevelopmentBuild(cwd, env = process.env) {
    const builder = path.resolve(__dirname, "../../src/core/site-builder.js");
    const loader = path.resolve(__dirname, "../../src/core/project/project-loader.js");
    return spawnSync(process.execPath, ["-e",
        "const { buildProject } = require(process.argv[1]); "
        + "const { loadProject } = require(process.argv[2]); "
        + "buildProject(loadProject(), { development: true });", builder, loader], { cwd, encoding: "utf8", env });
}

function snapshotFiles(root) {
    const snapshot = new Map();
    if (!fs.existsSync(root)) return snapshot;

    for (const filePath of collectFiles(root)) {
        snapshot.set(path.relative(root, filePath), fs.readFileSync(filePath));
    }
    return snapshot;
}

function collectFiles(root) {
    if (!fs.existsSync(root)) return [];
    const files = [];
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
        const entryPath = path.join(root, entry.name);
        if (entry.isDirectory()) files.push(...collectFiles(entryPath));
        else if (entry.isFile()) files.push(entryPath);
    }
    return files;
}

function assertSnapshotsEqual(actual, expected) {
    assert.deepEqual([...actual.keys()].sort(), [...expected.keys()].sort());
    for (const [relativePath, contents] of expected) {
        assert.deepEqual(actual.get(relativePath), contents, `Unexpected output change: ${relativePath}`);
    }
}

function setOutputPath(root, output) {
    const configPath = path.join(root, "shorty.config.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    config.paths = { output };
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);
}

function createInterruptedTransaction(root, options) {
    const outputRoot = path.join(root, options.output || "dist");
    const outputName = path.basename(outputRoot);
    const outputParent = path.dirname(outputRoot);
    const outputKey = crypto.createHash("sha256")
        .update(path.relative(root, outputRoot))
        .digest("hex")
        .slice(0, 16);
    const id = crypto.randomUUID();
    const prefix = `.${outputName}.shorty-${outputKey}-${id}`;
    const journalPath = path.join(outputParent, `.${outputName}.shorty-${outputKey}.transaction.json`);
    const stagePath = path.join(outputParent, `${prefix}.stage`);
    const backupPath = path.join(outputParent, `${prefix}.backup`);
    const markerName = `${prefix}.marker`;

    fs.mkdirSync(outputParent, { recursive: true });
    if (options.stage !== false) fs.mkdirSync(stagePath);
    if (options.backup) {
        fs.mkdirSync(backupPath);
        fs.writeFileSync(path.join(backupPath, "home.html"), options.backup);
    }
    if (options.promotedOutput) {
        fs.mkdirSync(outputRoot, { recursive: true });
        fs.writeFileSync(path.join(outputRoot, "home.html"), options.promotedOutput);
        fs.writeFileSync(path.join(outputRoot, markerName), `${JSON.stringify({ id })}\n`);
    }
    fs.writeFileSync(journalPath, `${JSON.stringify({
        version: 1,
        id,
        pid: 2147483647,
        state: options.state,
        hadOutput: options.hadOutput,
    })}\n`);
    return { outputRoot, journalPath, stagePath, backupPath, markerName };
}

test("build renders Twig pages and components into escaped static HTML", (context) => {
    const root = createBuildProject(context);
    const result = runBuild(root);

    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Build erfolgreich: 1 Seite/);

    const html = fs.readFileSync(path.join(root, "dist", "home.html"), "utf8");
    assert.match(html, /<h1>A &lt;page&gt;<\/h1>/);
    assert.match(fs.readFileSync(path.join(root, "dist", "sitemap.xml"), "utf8"), /<loc>https:\/\/example\.test\/home\.html<\/loc>/);
    assert.match(html, /<article>A &lt;useful&gt; card<\/article>/);
    assert.doesNotMatch(html, /&lt;article&gt;/);
    assert.match(html, /href="assets\/shorty\.css\?v=[0-9a-f]{16}"/);
    assert.match(html, /href="assets\/styles\/site\.css\?v=[0-9a-f]{16}"/);
    assert.match(html, /type="module" src="assets\/pages\/home\.js"/);
    assert.match(
        fs.readFileSync(path.join(root, "dist", "assets", "shorty.css"), "utf8"),
        /\.card\{color:red;background-image:url\(["']?components\/card\/assets\/card\.svg["']?\)\}/
    );
    assert.equal(
        fs.readFileSync(path.join(root, "dist", "assets", "pages", "home.js"), "utf8"),
        'import "../components/card/card.js";\n'
    );
    assert.match(
        fs.readFileSync(path.join(root, "dist", "assets", "components", "card", "card.js"), "utf8"),
        /dataset\.cardModule/
    );
    assert.equal(
        fs.readFileSync(path.join(root, "dist", "assets", "components", "card", "helper.js"), "utf8"),
        "export {};\n"
    );
    assert.match(
        fs.readFileSync(path.join(root, "dist", "assets", "styles", "site.css"), "utf8"),
        /color:#123456/
    );
    assert.equal(
        fs.readFileSync(path.join(root, "dist", "assets", "scripts", "helper.js"), "utf8"),
        "export {};\n"
    );
    assert.equal(
        fs.readFileSync(path.join(root, "dist", "assets", "img", "bg.svg"), "utf8"),
        "<svg></svg>\n"
    );
    assert.equal(
        fs.readFileSync(path.join(root, "dist", "assets", "components", "card", "assets", "card.svg"), "utf8"),
        "<svg class=\"card\"></svg>\n"
    );
});

test("build copies component assets without a component JavaScript entry", (context) => {
    const root = createBuildProject(context);
    fs.unlinkSync(path.join(root, "components", "card", "card.js"));

    const result = runBuild(root);

    assert.equal(result.status, 0, result.stderr);
    const output = path.join(root, "dist");
    assert.equal(
        fs.readFileSync(path.join(output, "assets", "components", "card", "assets", "card.svg"), "utf8"),
        "<svg class=\"card\"></svg>\n"
    );
    assert.match(
        fs.readFileSync(path.join(output, "assets", "shorty.css"), "utf8"),
        /components\/card\/assets\/card\.svg/
    );
    assert.doesNotMatch(fs.readFileSync(path.join(output, "home.html"), "utf8"), /assets\/pages\/home\.js/);
    assert.equal(fs.existsSync(path.join(output, "assets", "pages", "home.js")), false);
    assert.equal(fs.existsSync(path.join(output, "assets", "components", "card", "helper.js")), false);
});

test("development component page groups examples and publishes only the resources it uses", (context) => {
    const root = createBuildProject(context);
    addPage(root, "home", { title: "Home" });
    const data = path.join(root, "data/pages/components/components");
    fs.mkdirSync(data, { recursive: true });
    fs.writeFileSync(path.join(data, "card.json"), '{"heading":"Standard card"}');
    fs.writeFileSync(path.join(data, "card-wide.json"), '{"heading":"Wide card"}');
    fs.writeFileSync(path.join(data, "nested.json"), '{"heading":"Nested icon"}');
    const card = path.join(root, "components/card");
    const icon = path.join(root, "components/icon");
    fs.cpSync(card, icon, { recursive: true });
    const iconMetadata = JSON.parse(fs.readFileSync(path.join(card, "card.json"), "utf8"));
    fs.writeFileSync(path.join(icon, "icon.json"), JSON.stringify({
        ...iconMetadata, name: "Icon <example>", category: "ui",
    }));
    fs.writeFileSync(path.join(icon, "icon.tpl"), '<span>{{ data.heading }}</span>');
    fs.writeFileSync(path.join(icon, "icon.scss"), '.icon { background: url("./assets/card.svg"); }');
    fs.renameSync(path.join(icon, "card.js"), path.join(icon, "icon.js"));
    fs.writeFileSync(path.join(card, "card.tpl"), "<article>{{ data.heading }}{{ component('icon', 'nested') }}</article>");
    const input = path.join(root, "components/input");
    fs.mkdirSync(input);
    fs.writeFileSync(path.join(input, "input.json"), JSON.stringify({
        ...iconMetadata, name: "Input <example>", category: "ui",
    }));
    fs.writeFileSync(path.join(input, "input.tpl"), '<input value="{{ data.heading }}">');
    fs.writeFileSync(path.join(input, "input.scss"), ".input { display: block; }");
    fs.writeFileSync(path.join(root, "assets/styles/_typography.scss"), 'h1 { font-size: 4rem; }');
    const partials = path.join(root, "layouts/components");
    fs.mkdirSync(partials, { recursive: true });
    fs.writeFileSync(path.join(partials, "card.tpl"), "{{ component('card', 'card') }}{{ component('card', 'card-wide') }}");

    const previewAssets = path.join(root, "assets/preview");
    fs.mkdirSync(previewAssets, { recursive: true });
    fs.writeFileSync(path.join(previewAssets, "demo.svg"), "<svg/>");
    fs.writeFileSync(path.join(previewAssets, "demo.scss"),
        '@use "styles/tokens"; .demo { color: tokens.$brand; background: url("./demo.svg"); }');

    fs.writeFileSync(path.join(partials, "showcase-layout.tpl"),
        '<div class="project-grid" data-guide-grid>{% block showcase %}{% endblock %}</div>'
        + '<template data-guide-members="card absent"><section data-guide-group="Examples">'
        + '<div data-guide-group-items></div></section></template>');
    const development = runDevelopmentBuild(root);
    assert.equal(development.status, 0, development.stderr);
    const output = path.join(root, "dist");
    const customerHtml = fs.readFileSync(path.join(output, "home.html"), "utf8");
    const inspector = fs.readFileSync(path.join(output, "components.html"), "utf8");
    assert.match(inspector, /assets\/pages\/inspector\/inspector\.js/);
    assert.match(inspector, /assets\/pages\/inspector\/inspector\.css/);
    assert.ok(fs.existsSync(path.join(output, "assets/pages/inspector/inspector.js")));
    assert.ok(fs.existsSync(path.join(output, "assets/pages/inspector/grid-diagnostics.js")));
    assert.ok(fs.existsSync(path.join(output, "assets/pages/inspector/showcase.js")));
    assert.match(fs.readFileSync(path.join(output, "assets/pages/inspector/inspector.js"), "utf8"), /grid-diagnostics\.js/);
    assert.match(inspector, /id="grid-overlay" type="checkbox" disabled/);
    assert.match(inspector, /data-width="768" aria-pressed="false">768 px/);
    assert.match(inspector, /data-width="390" aria-pressed="false">390 px/);
    const html = inspector.match(/<iframe[^>]+srcdoc="([^"]*)"/)[1]
        .replaceAll("&quot;", '"').replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&amp;", "&");
    assert.match(html, /class="project-grid" data-guide-grid>[\s\S]*<main id="shorty-guide" data-guide-project-layout class="subgrid">/);
    assert.match(html, /id="shorty-guide"/);
    assert.match(html, /<template data-guide-members="card absent">/);
    assert.match(html, /assets\/pages\/inspector\/showcase\.css/);
    assert.doesNotMatch(html, /<iframe|inspector\.js/);
    assert.deepEqual([...html.matchAll(/<h2 data-guide-category-name>([^<]+)<\/h2>/g)].map((match) => match[1]),
        ["UI Components", "Components"]);
    assert.match(html, /<h2 data-guide-category-name>Components<\/h2>[\s\S]*<h3 data-guide-name>Card<\/h3>[\s\S]*components\/card/);
    assert.match(html, /data-guide-id="core:colors" data-guide-colors hidden[\s\S]*data-guide-id="core:typography"[\s\S]*Überschrift H1/);
    assert.match(html, /<h3 data-guide-name>Icons<\/h3>[\s\S]*Keine Beispieldaten vorhanden/);
    assert.match(html, /data-guide-group="Form Elements"[\s\S]*<h4 data-guide-name>Input &lt;example&gt;<\/h4>/);
    assert.doesNotMatch(html, /data-guide-id="(?:select|button|home)"/);
    assert.match(html, /id="shorty-preview-1" data-shorty-component="card" data-shorty-instance="card" data-shorty-name="Card"><article>Standard card<span>Nested icon<\/span>/);
    assert.match(html, /id="shorty-preview-2" data-shorty-component="card" data-shorty-instance="card-wide" data-shorty-name="Card"><article>Wide card/);
    assert.doesNotMatch(html, /data-shorty-instance="nested"/);
    assert.match(html, /href="assets\/preview\/shorty.css"/);
    assert.match(html, /href="assets\/styles\/site.css"/);
    assert.match(html, /href="assets\/preview\/demo.css"/);
    assert.doesNotMatch(customerHtml, /assets\/(?:preview\/|shorty\.css)/);
    assert.match(customerHtml, /href="assets\/styles\/site.css"/);
    assert.match(fs.readFileSync(path.join(output, "assets/preview/shorty.css"), "utf8"), /\.\.\/components\/icon\/assets\/card\.svg/);
    assert.match(fs.readFileSync(path.join(output, "assets/preview/demo.css"), "utf8"), /color:#123456/);
    assert.ok(fs.existsSync(path.join(output, "assets/preview/demo.svg")));
    assert.match(fs.readFileSync(path.join(output, "assets/pages/components.js"), "utf8"), /components\/icon\/icon\.js/);
    assert.ok(fs.existsSync(path.join(output, "assets/components/icon/assets/card.svg")));
    assert.doesNotMatch(fs.readFileSync(path.join(output, "sitemap.xml"), "utf8"), /components\.html/);
    assert.equal(fs.existsSync(path.join(root, "pages/components")), false);

    fs.writeFileSync(path.join(data, "card-wide.json"), '{"heading":123}');
    const invalid = runDevelopmentBuild(root);
    assert.equal(invalid.status, 1);
    assert.match(invalid.stderr, /Daten für 'card\/card-wide' sind ungültig/);
    assert.equal(fs.readFileSync(path.join(output, "components.html"), "utf8"), inspector);

    const production = runBuild(root);
    assert.equal(production.status, 0, production.stderr);
    const css = fs.readFileSync(path.join(output, "assets/styles/site.css"));
    const version = crypto.createHash("sha256").update(css).digest("hex").slice(0, 16);
    assert.equal(
        fs.readFileSync(path.join(output, "home.html"), "utf8"),
        customerHtml.replace('href="assets/styles/site.css"', `href="assets/styles/site.css?v=${version}"`)
    );
    for (const file of ["components.html", "assets/shorty.css", "assets/pages/components.js", "assets/pages/inspector", "assets/components", "assets/preview"]) {
        assert.equal(fs.existsSync(path.join(output, file)), false, file);
    }
    assert.equal(fs.existsSync(path.join(output, "assets/pages/inspector/grid-diagnostics.js")), false);
    assert.doesNotMatch(fs.readFileSync(path.join(output, "sitemap.xml"), "utf8"), /components\.html/);
});

test("development and production builds preserve a project page named components", (context) => {
    const root = createBuildProject(context);
    addPage(root, "components", { title: "Existing project page" });
    const pageTemplate = path.join(root, "pages/components/components.tpl");
    const source = fs.readFileSync(pageTemplate, "utf8");
    const output = path.join(root, "dist/components.html");
    const development = runDevelopmentBuild(root);
    assert.equal(development.status, 0, development.stderr);
    assert.match(development.stderr, /Komponentenübersicht ausgelassen/);
    assert.match(fs.readFileSync(output, "utf8"), /Existing project page/);
    assert.doesNotMatch(fs.readFileSync(output, "utf8"), /Component Inspector/);
    const production = runBuild(root);
    assert.equal(production.status, 0, production.stderr);
    assert.match(fs.readFileSync(output, "utf8"), /Existing project page/);
    assert.equal(fs.readFileSync(pageTemplate, "utf8"), source);
});

test("sitemap includes all pages by default and does not depend on navigation", (context) => {
    const root = createBuildProject(context);
    addPage(root, "about", { title: "About" });

    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const sitemap = fs.readFileSync(path.join(root, "dist", "sitemap.xml"), "utf8");
    assert.match(sitemap, /<loc>https:\/\/example\.test\/home\.html<\/loc>/);
    assert.match(sitemap, /<loc>https:\/\/example\.test\/about\.html<\/loc>/);
    assert.equal((sitemap.match(/<url>/g) || []).length, 2);
    assert.equal(fs.existsSync(path.join(root, "dist", "index.html")), false);
    assert.equal(fs.existsSync(path.join(root, "data", "navigation")), false);
});

function setHomePage(root, homePage, url = "https://example.test/") {
    const configPath = path.join(root, "shorty.config.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    config.site = { ...config.site, url, homePage };
    fs.writeFileSync(configPath, JSON.stringify(config));
}

test("nested public paths retain page identity and resolve sitemap and assets from the website base", (context) => {
    const root = createBuildProject(context);
    setHomePage(root, "home", "https://example.test/portfolio");
    addPage(root, "reference", { publicPath: "/references/example/" },
        '<html><head></head><body>{{ component("card", "detail") }}<img src="{{ assetBase }}assets/img/bg.svg"></body></html>');
    addPage(root, "references", { title: "References", publicPath: "/references/", noindex: true });
    addPage(root, "about", { title: "About" });
    const instances = path.join(root, "data/pages/reference/components");
    fs.mkdirSync(instances);
    fs.writeFileSync(path.join(instances, "detail.json"), '{"heading":"Original page ID"}');

    for (const command of ["validate", "build"]) {
        const run = runBuild(root, [command]);
        assert.equal(run.status, 0, run.stderr);
    }

    const output = path.join(root, "dist");
    const html = fs.readFileSync(path.join(output, "references/example/index.html"), "utf8");
    assert.match(html, /Original page ID/);
    for (const asset of ["shorty.css", "styles/site.css"]) {
        const contents = fs.readFileSync(path.join(output, "assets", asset));
        const version = crypto.createHash("sha256").update(contents).digest("hex").slice(0, 16);
        assert.ok(html.includes(`href="../../assets/${asset}?v=${version}"`), asset);
    }
    for (const asset of ["pages/reference.js", "img/bg.svg"]) {
        assert.ok(html.includes(`"../../assets/${asset}"`), asset);
        assert.ok(fs.existsSync(path.join(output, "assets", asset)), asset);
    }
    assert.match(fs.readFileSync(path.join(output, "references/index.html"), "utf8"), /content="noindex"/);
    assert.ok(fs.existsSync(path.join(output, "about.html")));
    assert.equal(fs.existsSync(path.join(output, "reference.html")), false);
    const sitemap = fs.readFileSync(path.join(output, "sitemap.xml"), "utf8");
    assert.deepEqual(Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1]).sort(), [
        "https://example.test/portfolio/", "https://example.test/portfolio/about.html",
        "https://example.test/portfolio/references/example/"
    ]);
});

test("production stylesheet URL versions follow emitted CSS bytes across rebuilds", (context) => {
    const root = createBuildProject(context);
    const rawStylesheet = path.join(root, "assets/styles/raw.css");
    fs.writeFileSync(rawStylesheet, "html { color: black; }\n");
    const output = path.join(root, "dist");

    function buildStylesheetVersions() {
        const result = runBuild(root);
        assert.equal(result.status, 0, result.stderr);
        const html = fs.readFileSync(path.join(output, "home.html"), "utf8");
        const versions = Object.fromEntries(Array.from(
            html.matchAll(/<link rel="stylesheet" href="(assets\/[^"?]+)\?v=([0-9a-f]{16})">/g),
            ([, file, version]) => [file, version]
        ));
        assert.deepEqual(Object.keys(versions), ["assets/shorty.css", "assets/styles/raw.css", "assets/styles/site.css"]);
        for (const [file, version] of Object.entries(versions)) {
            const contents = fs.readFileSync(path.join(output, file));
            assert.equal(version, crypto.createHash("sha256").update(contents).digest("hex").slice(0, 16), file);
        }
        return versions;
    }

    const initial = buildStylesheetVersions();
    assert.deepEqual(buildStylesheetVersions(), initial);

    fs.appendFileSync(path.join(root, "components/card/card.scss"), ".card { display: block; }\n");
    fs.writeFileSync(path.join(root, "assets/styles/_tokens.scss"), "$brand: #654321;\n");
    const changed = buildStylesheetVersions();
    assert.notEqual(changed["assets/shorty.css"], initial["assets/shorty.css"]);
    assert.notEqual(changed["assets/styles/site.css"], initial["assets/styles/site.css"]);
    assert.equal(changed["assets/styles/raw.css"], initial["assets/styles/raw.css"]);

    const development = runDevelopmentBuild(root);
    assert.equal(development.status, 0, development.stderr);
    const html = fs.readFileSync(path.join(output, "home.html"), "utf8");
    for (const file of Object.keys(initial)) {
        assert.ok(html.includes(`<link rel="stylesheet" href="${file}">`), file);
    }
});

test("invalid and duplicate public paths are rejected before replacing the output", (context) => {
    const root = createBuildProject(context);
    setHomePage(root, "home");
    addPage(root, "one", { title: "One", publicPath: "/example/" });
    const initial = runBuild(root);
    assert.equal(initial.status, 0, initial.stderr);
    const output = path.join(root, "dist");
    const previous = snapshotFiles(output);

    for (const [pageId, publicPath, error] of [
        ["two", "https://example.test/", /publicPath/],
        ["two", "/part", /publicPath/],
        ["two", "/", /publicPath/],
        ["two", "/a/../", /publicPath/],
        ["two", "/a/%2f/", /publicPath/],
        ["two", "/a//b/", /publicPath/],
        ["two", "/a/?x=1", /publicPath/],
        ["two", "/assets/images/", /reservierter Asset-Pfad/],
        ["two", "/example/", /Ausgabekollision.*example\/index\.html.*'one'.*'two'/],
        ["home", "/unexpected/", /publicPath.*Startseite/]
    ]) {
        addPage(root, pageId, { publicPath });
        for (const command of ["validate", "build"]) {
            const result = runBuild(root, [command]);
            assert.equal(result.status, 1, `${command} accepted ${publicPath}`);
            assert.match(result.stderr, error);
        }
    }
    assert.deepEqual(snapshotFiles(output), previous);
});

test("shared JSON is optional and available to layouts and components through explicit data", (context) => {
    const root = createBuildProject(context);
    const shared = path.join(root, "data/shared.json");
    fs.appendFileSync(path.join(root, "components/card/card.tpl"), '{{ shared is defined ? "Unexpected implicit shared context" : "" }}');
    fs.mkdirSync(path.join(root, "layouts"));
    fs.writeFileSync(path.join(root, "layouts/base.tpl"),
        '<header>{{ shared.brand|default("Fallback") }}</header>{% block main %}{% endblock %}');
    addPage(root, "home", { title: "Local title" },
        '{% extends "layouts/base.tpl" %}{% block main %}<h1>{{ page.title }}</h1>'
        + '{{ component("card", "intro") }}{% if shared.card is defined %}{{ component("card", shared.card, "shared-card") }}{% endif %}{% endblock %}');
    const output = path.join(root, "dist");
    let result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    assert.match(fs.readFileSync(path.join(output, "home.html"), "utf8"), /Fallback/);

    fs.writeFileSync(shared, '{"brand":"Shared & Co","card":{"heading":"From shared JSON"}}');
    result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const html = fs.readFileSync(path.join(output, "home.html"), "utf8");
    assert.match(html, /Shared &amp; Co/);
    assert.match(html, /Local title/);
    assert.match(html, /A &lt;useful&gt; card/);
    assert.match(html, /From shared JSON/);
    assert.doesNotMatch(html, /Unexpected implicit shared context/);

    const previous = snapshotFiles(output);
    for (const [contents, error] of [["{", /Gemeinsame Daten.*shared\.json/], ["[]", /JSON-Objekt.*shared\.json/]]) {
        fs.writeFileSync(shared, contents);
        for (const command of ["validate", "build"]) {
            const invalid = runBuild(root, [command]);
            assert.equal(invalid.status, 1);
            assert.match(invalid.stderr, error);
        }
    }
    assert.deepEqual(snapshotFiles(output), previous);
});

test("SEO opt-in shares page URLs with the sitemap and resolves metadata as a single set", (context) => {
    const root = createBuildProject(context);
    setHomePage(root, "home", "https://example.test/portfolio");
    const template = "<html><head>{{ shorty_seo() }}{{ shorty_seo() }}</head><body></body></html>";
    const shared = {
        title: "Website",
        description: "Shared description",
        image: { url: "/assets/sharing/default poster.jpg", width: 1200, height: 630, alt: "Shared poster" },
    };
    fs.writeFileSync(path.join(root, "data/shared.json"), JSON.stringify({ seo: shared }));
    addPage(root, "home", {}, template);
    addPage(root, "detail", {
        publicPath: "/references/detail/",
        title: "Ignored title",
        description: "Ignored description",
        seo: {
            title: '<title> & "detail"',
            description: 'Quote " <description> &',
            image: { url: "https://cdn.example.test/image.jpg?a=1&b=2", width: 500, height: 300, alt: '<detail> " & poster' },
        },
    }, template);
    addPage(root, "about", { title: "About", description: "Page description" }, template);

    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const output = path.join(root, "dist");
    const sitemap = fs.readFileSync(path.join(output, "sitemap.xml"), "utf8");
    for (const [file, publicPath, title, description, image, width, height, alt] of [
        ["index.html", "", "Website", "Shared description",
            "https://example.test/portfolio/assets/sharing/default%20poster.jpg", 1200, 630, "Shared poster"],
        ["references/detail/index.html", "references/detail/", "&lt;title&gt; &amp; &quot;detail&quot;",
            "Quote &quot; &lt;description&gt; &amp;", "https://cdn.example.test/image.jpg?a=1&amp;b=2", 500, 300,
            "&lt;detail&gt; &quot; &amp; poster"],
        ["about.html", "about.html", "About", "Page description",
            "https://example.test/portfolio/assets/sharing/default%20poster.jpg", 1200, 630, "Shared poster"],
    ]) {
        const url = "https://example.test/portfolio/" + publicPath;
        const html = fs.readFileSync(path.join(output, file), "utf8");
        assert.ok(sitemap.includes("<loc>" + url + "</loc>"));
        assert.deepEqual(html.match(/<title>.*?<\/title>/g), ["<title>" + title + "</title>"]);
        assert.deepEqual(html.match(/<meta name="description"[^>]+>/g), ['<meta name="description" content="' + description + '">']);
        assert.deepEqual(html.match(/<link rel="canonical"[^>]+>/g), ['<link rel="canonical" href="' + url + '">']);
        assert.deepEqual(Array.from(html.matchAll(/<meta property="(og:[^"]+)" content="([^"]*)">/g), (match) => match.slice(1)), [
            ["og:title", title], ["og:type", "website"], ["og:url", url], ["og:image", image],
            ["og:image:width", String(width)], ["og:image:height", String(height)], ["og:image:alt", alt],
            ["og:description", description],
        ]);
        assert.doesNotMatch(html, /X-Robots-Tag|name="robots"/i);
    }
});

test("Open Graph text overrides resolve independently without changing regular SEO tags", (context) => {
    const root = createBuildProject(context);
    const template = "<html><head>{{ shorty_seo() }}</head><body></body></html>";
    const shared = { image: { url: "assets/sharing/poster.jpg", width: 1200, height: 630, alt: "Poster" } };
    const sharedPath = path.join(root, "data/shared.json");
    const page = { title: "Regular title", description: "Regular description" };
    const cases = [
        ["default", {}, "Regular title", "Regular description"],
        ["title-only", { title: "Social <title>" }, "Social &lt;title&gt;", "Regular description"],
        ["description-only", { description: 'Social "description"' }, "Regular title", "Social &quot;description&quot;"],
        ["both", { title: "Social title", description: "Social description" }, "Social title", "Social description"],
    ];
    fs.writeFileSync(sharedPath, JSON.stringify({ seo: shared }));
    for (const [id, openGraph] of cases) addPage(root, id, { ...page, seo: { openGraph } }, template);
    addPage(root, "home", page, template);
    const assertMetadata = (id, title, description) => {
        const html = fs.readFileSync(path.join(root, "dist", id + ".html"), "utf8");
        assert.ok(html.includes("<title>Regular title</title>"));
        assert.ok(html.includes('<meta name="description" content="Regular description">'));
        assert.ok(html.includes('<meta property="og:title" content="' + title + '">'));
        assert.ok(html.includes('<meta property="og:description" content="' + description + '">'));
    };
    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    for (const [id, , title, description] of cases) assertMetadata(id, title, description);
    assertMetadata("home", "Regular title", "Regular description");

    fs.writeFileSync(sharedPath, JSON.stringify({ seo: { ...shared,
        openGraph: { title: "Shared OG title", description: "Shared OG description" }
    } }));
    const rebuilt = runBuild(root);
    assert.equal(rebuilt.status, 0, rebuilt.stderr);
    assertMetadata("home", "Shared OG title", "Shared OG description");
    assertMetadata("title-only", "Social &lt;title&gt;", "Shared OG description");
    assertMetadata("description-only", "Shared OG title", "Social &quot;description&quot;");
});

test("SEO is optional and leaves the existing robots and sitemap rules in control", (context) => {
    const root = createBuildProject(context);
    const manual = '<html><head><title>Handwritten</title><link rel="canonical" href="https://elsewhere.test/"></head><body></body></html>';
    const optedIn = "<html><head>{{ shorty_seo() }}</head><body></body></html>";
    addPage(root, "home", {}, manual);
    addPage(root, "private", { title: "Private", noindex: true, sitemap: true }, optedIn);
    addPage(root, "unlisted", { description: "Unlisted", sitemap: false }, optedIn);
    addPage(root, "empty", {}, optedIn);
    const output = path.join(root, "dist");
    const baseline = runBuild(root);
    assert.equal(baseline.status, 0, baseline.stderr);
    const handwritten = fs.readFileSync(path.join(output, "home.html"), "utf8");
    assert.ok(handwritten.includes('<link rel="canonical" href="https://elsewhere.test/">'));
    addPage(root, "home", { seo: { openGraph: ["project content"] } }, manual);
    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.readFileSync(path.join(output, "home.html"), "utf8"), handwritten);
    const privateHtml = fs.readFileSync(path.join(output, "private.html"), "utf8");
    assert.match(privateHtml, /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(privateHtml, /og:|name="description"/);
    const unlisted = fs.readFileSync(path.join(output, "unlisted.html"), "utf8");
    assert.match(unlisted, /<meta name="description" content="Unlisted">/);
    assert.doesNotMatch(unlisted, /name="robots"|<title>|og:/);
    const empty = fs.readFileSync(path.join(output, "empty.html"), "utf8");
    assert.match(empty, /<link rel="canonical" href="https:\/\/example.test\/empty.html">/);
    assert.doesNotMatch(empty, /<title>|name="description"|og:/);
    assert.doesNotMatch(fs.readFileSync(path.join(output, "sitemap.xml"), "utf8"), /private\.html|unlisted\.html/);
});

test("invalid opted-in SEO values identify the page and field and preserve the last output", (context) => {
    const root = createBuildProject(context);
    const template = "<html><head>{{ shorty_seo() }}</head><body></body></html>";
    const image = { url: "assets/sharing/poster.jpg", width: 1200, height: 630, alt: "Poster" };
    fs.writeFileSync(path.join(root, "data/shared.json"), JSON.stringify({ seo: { image } }));
    addPage(root, "home", { title: "Home" }, template);
    const initial = runBuild(root);
    assert.equal(initial.status, 0, initial.stderr);
    const output = path.join(root, "dist");
    const before = snapshotFiles(output);
    for (const [seo, field] of [
        [{ image: { url: image.url, alt: image.alt } }, "page.seo.image.width"],
        [{ image: { ...image, width: 0 } }, "page.seo.image.width"],
        [{ image: { ...image, height: 2.5 } }, "page.seo.image.height"],
        [{ image: { ...image, alt: "  " } }, "page.seo.image.alt"],
        [{ image: null }, "page.seo.image"],
        ...["javascript:alert(1)", "//other.test/p.jpg", "../p.jpg", "assets/%2e%2e/p.jpg",
            "assets\\poster.jpg", "assets/%5cposter.jpg", "https://", "https://user:pass@example.test/p.jpg"]
            .map((url) => [{ image: { ...image, url } }, "page.seo.image.url"]),
        [{ title: false }, "page.seo.title"],
        [[], "page.seo"],
        [{ openGraph: [] }, "page.seo.openGraph"],
        [{ openGraph: { title: "  " } }, "page.seo.openGraph.title"],
        [{ openGraph: { title: null } }, "page.seo.openGraph.title"],
        [{ openGraph: { description: "" } }, "page.seo.openGraph.description"],
        [{ openGraph: { description: 1 } }, "page.seo.openGraph.description"],
    ]) {
        addPage(root, "home", { seo }, template);
        const invalid = runBuild(root);
        assert.equal(invalid.status, 1, JSON.stringify(seo));
        assert.ok(invalid.stderr.includes("Seite 'home'"), invalid.stderr);
        assert.ok(invalid.stderr.includes(field), invalid.stderr);
    }
    const valid = runBuild(root, ["validate"]);
    assert.equal(valid.status, 0, valid.stderr);
    assert.deepEqual(snapshotFiles(output), before);
});

test("configured home uses index.html and the website base in the sitemap", (context) => {
    const root = createBuildProject(context);
    const output = path.join(root, "dist");
    addPage(root, "home", { title: "Home" },
        '<html><head><link rel="canonical" href="https://canonical.test/"></head><body><a href="home.html">Explicit link</a></body></html>');
    addPage(root, "about", { title: "About" });
    const legacy = runBuild(root);
    assert.equal(legacy.status, 0, legacy.stderr);
    assert.equal(fs.existsSync(path.join(output, "home.html")), true);

    setHomePage(root, "home", "https://example.test/section");
    const validation = runBuild(root, ["validate"]);
    assert.equal(validation.status, 0, validation.stderr);
    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(path.join(output, "home.html")), false);
    assert.match(fs.readFileSync(path.join(output, "about.html"), "utf8"), /<h1>About<\/h1>/);
    const index = fs.readFileSync(path.join(output, "index.html"), "utf8");
    assert.match(index, /rel="canonical" href="https:\/\/canonical\.test\/"/);
    assert.match(index, /href="home\.html">Explicit link/);
    const sitemap = fs.readFileSync(path.join(output, "sitemap.xml"), "utf8");
    assert.deepEqual(Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1]).sort(), [
        "https://example.test/section/", "https://example.test/section/about.html"
    ]);
});

test("sitemap and noindex settings still apply to the configured home page", (context) => {
    const root = createBuildProject(context);
    const output = path.join(root, "dist");
    setHomePage(root, "home");
    addPage(root, "about", { title: "About" });
    for (const flags of [{ sitemap: false }, { sitemap: true, noindex: true }]) {
        addPage(root, "home", { title: "Home", ...flags });
        const result = runBuild(root);
        assert.equal(result.status, 0, result.stderr);
        const index = fs.readFileSync(path.join(output, "index.html"), "utf8");
        assert.equal(index.includes('<meta name="robots" content="noindex">'), flags.noindex === true);
        const sitemap = fs.readFileSync(path.join(output, "sitemap.xml"), "utf8");
        assert.deepEqual(Array.from(sitemap.matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1]), [
            "https://example.test/about.html"
        ]);
    }
});

test("unknown and colliding home page assignments fail without changing published output", (context) => {
    const root = createBuildProject(context);
    addPage(root, "index", { title: "Index" });
    const legacy = runBuild(root);
    assert.equal(legacy.status, 0, legacy.stderr);
    const output = path.join(root, "dist");
    const expected = snapshotFiles(output);
    for (const [homePage, error] of [
        ["missing", /site\.homePage.*unbekannte Seite: 'missing'/],
        ["home", /Ausgabekollision für index\.html.*'home'.*'index'/]
    ]) {
        setHomePage(root, homePage);
        for (const command of ["validate", "build"]) {
            const result = runBuild(root, [command]);
            assert.equal(result.status, 1);
            assert.match(result.stderr, error);
            assert.deepEqual(snapshotFiles(output), expected);
        }
    }

    setHomePage(root, "index");
    const valid = runBuild(root);
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(fs.readFileSync(path.join(output, "index.html"), "utf8"), /<h1>Index<\/h1>/);
    assert.match(fs.readFileSync(path.join(output, "sitemap.xml"), "utf8"), /<loc>https:\/\/example\.test\/<\/loc>/);
    assert.equal(fs.existsSync(path.join(output, "home.html")), true);
});

test("sitemap false excludes only that page", (context) => {
    const root = createBuildProject(context);
    addPage(root, "about", { title: "About", sitemap: false });

    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const sitemap = fs.readFileSync(path.join(root, "dist", "sitemap.xml"), "utf8");
    assert.match(sitemap, /home\.html/);
    assert.doesNotMatch(sitemap, /about\.html/);
    assert.equal(fs.existsSync(path.join(root, "dist", "about.html")), true);
});

test("noindex emits a robots directive and takes precedence over sitemap true", (context) => {
    const root = createBuildProject(context);
    const pagePath = path.join(root, "data", "pages", "home", "page.json");
    fs.writeFileSync(pagePath, JSON.stringify({ title: "Home", sitemap: true, noindex: true }));
    fs.writeFileSync(path.join(root, "pages", "home", "home.tpl"),
        '<!doctype html><html><head><meta name="robots" content="index,follow"></head><body>{{ page.title }}</body></html>\n');

    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const html = fs.readFileSync(path.join(root, "dist", "home.html"), "utf8");
    assert.match(html, /<meta name="robots" content="noindex">/);
    assert.doesNotMatch(html, /content="index,follow"/);
    assert.doesNotMatch(fs.readFileSync(path.join(root, "dist", "sitemap.xml"), "utf8"), /home\.html/);
});

test("sitemap URL encodes the configured base path and escapes XML characters", (context) => {
    const root = createBuildProject(context);
    const configPath = path.join(root, "shorty.config.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    config.site.url = "https://example.test/Über & Brand/";
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));

    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const sitemap = fs.readFileSync(path.join(root, "dist", "sitemap.xml"), "utf8");
    assert.match(sitemap, /https:\/\/example\.test\/%C3%9Cber%20&amp;%20Brand\/home\.html/);
    assert.doesNotMatch(sitemap, /<loc>[^<]*&[^a][^m][^p];/);
});

test("build reports a missing component instance data file", (context) => {
    const root = createBuildProject(context, null);
    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Daten für Instanz 'intro' kann nicht gelesen werden/);
    assert.equal(fs.existsSync(path.join(root, "dist")), false);
});

test("build reports component instance data that violates its schema", (context) => {
    const root = createBuildProject(context, { heading: 42 });
    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /Daten für 'card\/intro' sind ungültig/);
    assert.equal(fs.existsSync(path.join(root, "dist")), false);
});

test("build rejects unexpected arguments with usage exit code 2", (context) => {
    const root = createBuildProject(context);
    for (const options of [["unexpected"], ["--component-css", "--component-css"]]) {
        const result = runBuild(root, ["build", ...options]);
        assert.equal(result.status, 2);
        assert.match(result.stderr, /build benötigt keine zusätzlichen Argumente/);
    }
});

test("build renders inherited layouts and nested components with explicit data", (context) => {
    const root = createBuildProject(context);
    const layoutsDirectory = path.join(root, "layouts");
    fs.mkdirSync(layoutsDirectory, { recursive: true });
    fs.writeFileSync(
        path.join(layoutsDirectory, "base.tpl"),
        "<!doctype html><html><head><title>{{ page.title }}</title></head><body>{% block content %}{% endblock %}</body></html>\n"
    );
    fs.writeFileSync(
        path.join(root, "pages", "home", "home.tpl"),
        "{% extends 'layouts/base.tpl' %}{% block content %}<h1>{{ page.title }}</h1>{{ component('card', 'intro') }}{% endblock %}\n"
    );
    fs.writeFileSync(
        path.join(root, "components", "card", "card.tpl"),
        "<article>{{ data.heading }}{{ component('badge', 'nested') }}</article>\n"
    );

    const badgeDirectory = path.join(root, "components", "badge");
    fs.mkdirSync(badgeDirectory, { recursive: true });
    fs.writeFileSync(path.join(badgeDirectory, "badge.json"), JSON.stringify({
        metadataVersion: 1,
        name: "Badge",
        description: "Nested build test component.",
        category: "content",
        dataSchema: {
            $schema: "https://json-schema.org/draft/2020-12/schema",
            type: "object",
            properties: { label: { type: "string" } },
            required: ["label"],
            additionalProperties: false
        }
    }));
    fs.writeFileSync(path.join(badgeDirectory, "badge.tpl"), "<span>{{ data.label }}</span>\n");
    fs.writeFileSync(path.join(badgeDirectory, "badge.scss"), ".badge {}\n");
    fs.writeFileSync(
        path.join(root, "data", "pages", "home", "components", "nested.json"),
        JSON.stringify({ label: "Nested content" })
    );

    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);

    const html = fs.readFileSync(path.join(root, "dist", "home.html"), "utf8");
    assert.match(html, /<title>A &lt;page&gt;<\/title>/);
    assert.match(html, /<article>A &lt;useful&gt; card<span>Nested content<\/span>\s*<\/article>/);
});

test("build resolves components in layouts and repeated partials with their resources", (context) => {
    const root = createBuildProject(context);
    fs.mkdirSync(path.join(root, "layouts"));
    fs.writeFileSync(path.join(root, "layouts", "base.tpl"),
        "<header>{{ component('card', 'intro') }}</header>{% block content %}{% endblock %}");
    fs.writeFileSync(path.join(root, "layouts", "piece.tpl"), "{{ component('card', 'detail') }}");
    fs.writeFileSync(path.join(root, "data/pages/home/components/detail.json"), JSON.stringify({ heading: "Partial" }));
    addPage(root, "home", { title: "Home" }, "{% extends 'layouts/base.tpl' %}{% block content %}"
        + "{% include 'layouts/piece.tpl' %}{% include 'layouts/piece.tpl' %}{% endblock %}");

    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const output = path.join(root, "dist");
    const html = fs.readFileSync(path.join(output, "home.html"), "utf8");
    assert.match(html, /<header><article>A &lt;useful&gt; card<\/article>\s*<\/header>/);
    assert.equal(html.match(/<article>Partial<\/article>/g)?.length, 2);
    assert.match(fs.readFileSync(path.join(output, "assets/shorty.css"), "utf8"), /components\/card\/assets\/card\.svg/);
    assert.equal(fs.readFileSync(path.join(output, "assets/pages/home.js"), "utf8"),
        'import "../components/card/card.js";\n');
    assert.ok(fs.existsSync(path.join(output, "assets/components/card/assets/card.svg")));
});

test("build skips instances and resources in overridden blocks and inactive conditions", (context) => {
    const root = createBuildProject(context, null);
    fs.mkdirSync(path.join(root, "layouts"));
    fs.writeFileSync(path.join(root, "layouts", "base.tpl"),
        "{% block content %}{{ component('card', 'fallback') }}{% endblock %}");
    const page = "{% extends 'layouts/base.tpl' %}{% block content %}Active"
        + "{% if page.showCard %}{{ component('card', 'conditional') }}{% endif %}";
    addPage(root, "home", { showCard: false }, page + "{% endblock %}");

    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const output = path.join(root, "dist");
    assert.match(fs.readFileSync(path.join(output, "home.html"), "utf8"), /Active/);
    for (const asset of ["assets/shorty.css", "assets/pages/home.js", "assets/components/card"]) {
        assert.equal(fs.existsSync(path.join(output, asset)), false, asset);
    }
    const published = snapshotFiles(output);

    addPage(root, "home", { showCard: false }, page + "{{ parent() }}{% endblock %}");
    const parentResult = runBuild(root);
    assert.equal(parentResult.status, 1);
    assert.match(parentResult.stderr, /Daten für Instanz 'fallback' kann nicht gelesen werden/);

    fs.writeFileSync(path.join(root, "data/pages/home/components/conditional.json"), '{"heading":123}');
    addPage(root, "home", { showCard: true }, page + "{% endblock %}");
    const conditionalResult = runBuild(root);
    assert.equal(conditionalResult.status, 1);
    assert.match(conditionalResult.stderr, /Daten für 'card\/conditional' sind ungültig/);
    assertSnapshotsEqual(snapshotFiles(output), published);
});

test("build bounds component recursion and Twig include or inheritance cycles", (context) => {
    const root = createBuildProject(context);
    const card = path.join(root, "components/card/card.tpl");
    fs.writeFileSync(card, "{{ component('card', 'intro') }}");
    const component = runBuild(root);
    assert.equal(component.status, 1);
    assert.match(component.stderr, /Zyklischer Komponentenaufruf: card\/intro/);

    fs.mkdirSync(path.join(root, "layouts"));
    for (const statement of ["include", "extends"]) {
        fs.writeFileSync(path.join(root, "layouts/loop.tpl"), "{% " + statement + " 'layouts/loop.tpl' %}");
        addPage(root, "home", {}, "{% " + statement + " 'layouts/loop.tpl' %}");
        const result = runBuild(root);
        assert.equal(result.status, 1);
        assert.match(result.stderr, /Maximale Twig-Render-Tiefe erreicht/);
    }
});

test("build accepts dynamic component IDs and rejects symlinks escaping the instance or template root", (context) => {
    const root = createBuildProject(context);
    addPage(root, "home", { type: "card" }, "{{ component(page.type, 'intro') }}");
    const dynamic = runBuild(root);
    assert.equal(dynamic.status, 0, dynamic.stderr);

    const external = fs.mkdtempSync(path.join(os.tmpdir(), "shorty-composition-external-"));
    context.after(() => fs.rmSync(external, { recursive: true, force: true }));
    const data = path.join(root, "data/pages/home/components/intro.json");
    fs.writeFileSync(path.join(external, "intro.json"), '{"heading":"External"}');
    fs.unlinkSync(data);
    fs.symlinkSync(path.join(external, "intro.json"), data);
    addPage(root, "home", {}, "{{ component('card', 'intro') }}");
    const instance = runBuild(root);
    assert.equal(instance.status, 1);
    assert.match(instance.stderr, /Instanzdatei liegt außerhalb des Seitenverzeichnisses/);

    fs.writeFileSync(path.join(external, "external.tpl"), "External");
    fs.mkdirSync(path.join(root, "layouts"));
    fs.symlinkSync(path.join(external, "external.tpl"), path.join(root, "layouts/external.tpl"));
    addPage(root, "home", {}, "{% include 'layouts/external.tpl' %}");
    const template = runBuild(root);
    assert.equal(template.status, 1);
    assert.match(template.stderr, /Twig-Template liegt außerhalb des Projekts/);
});

test("Twig worker reports a failed instance process without publishing HTML", (context) => {
    const root = createBuildProject(context);
    const worker = path.resolve(__dirname, "../../src/core/render/twig-worker.php");
    const result = spawnSync(process.env.PHP_BINARY || "php", [worker], {
        input: JSON.stringify({
            projectRoot: fs.realpathSync(root),
            nodeBinary: path.join(root, "missing-node"),
            template: "pages/home/home.tpl",
            page: { title: "Home" },
            pageId: "home",
            dataRoot: path.join(root, "data"),
            components: { card: { template: "components/card/card.tpl", schema: JSON.parse(fs.readFileSync(path.join(root, "components/card/card.json"), "utf8")).dataSchema } },
        }),
        encoding: "utf8",
        timeout: 5000,
    });
    assert.ifError(result.error);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /card\/intro/);
    assert.match(result.stderr, /Komponenten-Worker/);
});

test("component rendering does not inherit the page data context", (context) => {
    const root = createBuildProject(context);
    fs.writeFileSync(
        path.join(root, "components", "card", "card.tpl"),
        "<article>{{ page.title }}</article>\n"
    );

    const result = runBuild(root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Variable "page" does not exist/);
});

test("successful rebuild removes stale page and asset files", (context) => {
    const root = createBuildProject(context);
    const oldPageDirectory = path.join(root, "pages", "old-page");
    fs.mkdirSync(oldPageDirectory, { recursive: true });
    fs.writeFileSync(path.join(oldPageDirectory, "old-page.tpl"), "<p>Old page</p>\n");
    fs.mkdirSync(path.join(root, "data", "pages", "old-page"), { recursive: true });
    fs.writeFileSync(path.join(root, "data", "pages", "old-page", "page.json"), "{}\n");
    fs.writeFileSync(path.join(root, "assets", "obsolete.txt"), "old asset\n");

    assert.equal(runBuild(root).status, 0);
    assert.equal(fs.existsSync(path.join(root, "dist", "old-page.html")), true);
    assert.equal(fs.existsSync(path.join(root, "dist", "assets", "obsolete.txt")), true);

    fs.rmSync(oldPageDirectory, { recursive: true });
    fs.rmSync(path.join(root, "data", "pages", "old-page"), { recursive: true });
    fs.rmSync(path.join(root, "assets", "obsolete.txt"));
    const rebuilt = runBuild(root);

    assert.equal(rebuilt.status, 0, rebuilt.stderr);
    assert.equal(fs.existsSync(path.join(root, "dist", "home.html")), true);
    assert.equal(fs.existsSync(path.join(root, "dist", "old-page.html")), false);
    assert.equal(fs.existsSync(path.join(root, "dist", "assets", "obsolete.txt")), false);
});

test("failed build preserves the complete last successful output", (context) => {
    const root = createBuildProject(context);
    assert.equal(runBuild(root).status, 0);
    const outputRoot = path.join(root, "dist");
    const expected = snapshotFiles(outputRoot);
    assert.equal(expected.has("sitemap.xml"), true);

    fs.writeFileSync(path.join(root, "components", "card", "card.scss"), ".card { color: ; }\n");
    const failed = runBuild(root);

    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /Build fehlgeschlagen/);
    assertSnapshotsEqual(snapshotFiles(outputRoot), expected);
    assert.equal(fs.readdirSync(root).some((name) => name.includes("shorty-") && (name.endsWith(".stage") || name.endsWith(".backup") || name.endsWith(".transaction.json"))), false);
});

test("invalid grid foundation configuration fails the build and preserves the last output", (context) => {
    const root = createBuildProject(context);
    const foundation = path.resolve(__dirname, "../../src/core/project/grid-foundation/assets/styles");
    const styles = path.join(root, "assets", "styles");
    fs.cpSync(foundation, styles, { recursive: true });

    const successful = runBuild(root);
    assert.equal(successful.status, 0, successful.stderr);
    assert.ok(fs.existsSync(path.join(root, "dist", "assets", "styles", "base.css")));
    const expected = snapshotFiles(path.join(root, "dist"));

    const variablesPath = path.join(styles, "_variables.scss");
    fs.writeFileSync(variablesPath, fs.readFileSync(variablesPath, "utf8").replace("columns: 12", "columns: 0"));
    const failed = runBuild(root);

    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /Grid Foundation: \$grid\.columns must be a positive integer/);
    assertSnapshotsEqual(snapshotFiles(path.join(root, "dist")), expected);
});

test("successful rebuild replaces an empty output directory", (context) => {
    const root = createBuildProject(context);
    fs.mkdirSync(path.join(root, "dist"));

    const result = runBuild(root);

    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(path.join(root, "dist", "home.html")), true);
});

test("custom output directory is replaced without leaving stale files", (context) => {
    const root = createBuildProject(context);
    setOutputPath(root, "public/generated");
    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(path.join(root, "public/generated/home.html")), true);
    assert.equal(fs.existsSync(path.join(root, "public/generated/sitemap.xml")), true);
    assert.equal(fs.existsSync(path.join(root, "dist")), false);

    fs.writeFileSync(path.join(root, "public/generated/obsolete.html"), "stale\n");
    const rebuilt = runBuild(root);

    assert.equal(rebuilt.status, 0, rebuilt.stderr);
    assert.equal(fs.existsSync(path.join(root, "public/generated/obsolete.html")), false);
    assert.equal(fs.existsSync(path.join(root, "public/generated/home.html")), true);

    const configPath = path.join(root, "shorty.config.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    config.site.url = "https://updated.example.test/";
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
    const updated = runBuild(root);
    assert.equal(updated.status, 0, updated.stderr);
    const sitemap = fs.readFileSync(path.join(root, "public/generated/sitemap.xml"), "utf8");
    assert.match(sitemap, /updated\.example\.test\/home\.html/);
    assert.doesNotMatch(sitemap, /https:\/\/example\.test\/home\.html/);
});

test("output symlink to a source directory is rejected without changing source files", (context) => {
    const root = createBuildProject(context);
    const componentFile = path.join(root, "components", "card", "card.tpl");
    const before = fs.readFileSync(componentFile);
    const outputLink = path.join(root, "linked-output");
    try {
        fs.symlinkSync(path.join(root, "components"), outputLink, "dir");
    } catch (error) {
        if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) {
            context.skip(`Symlinks are unavailable in this environment: ${error.code}`);
            return;
        }
        throw error;
    }
    setOutputPath(root, "linked-output");

    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /symbolischen Links/);
    assert.equal(fs.lstatSync(outputLink).isSymbolicLink(), true);
    assert.deepEqual(fs.readFileSync(componentFile), before);
});

test("symlink in a parent segment of the output path is rejected", (context) => {
    const root = createBuildProject(context);
    const componentFile = path.join(root, "components", "card", "card.tpl");
    const before = fs.readFileSync(componentFile);
    const parentLink = path.join(root, "linked-parent");
    try {
        fs.symlinkSync(path.join(root, "components"), parentLink, "dir");
    } catch (error) {
        if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) {
            context.skip(`Symlinks are unavailable in this environment: ${error.code}`);
            return;
        }
        throw error;
    }
    setOutputPath(root, "linked-parent/generated");

    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /symbolischen Links/);
    assert.deepEqual(fs.readFileSync(componentFile), before);
    assert.equal(fs.existsSync(path.join(root, "components", "generated")), false);
});

test("output symlink outside the project is rejected without changing its target", (context) => {
    const root = createBuildProject(context);
    const outside = `${root}-outside`;
    fs.mkdirSync(outside);
    fs.writeFileSync(path.join(outside, "sentinel.txt"), "keep\n");
    context.after(() => fs.rmSync(outside, { recursive: true, force: true }));
    const outputLink = path.join(root, "linked-output");
    try {
        fs.symlinkSync(outside, outputLink, "dir");
    } catch (error) {
        if (["EPERM", "EACCES", "ENOTSUP"].includes(error.code)) {
            context.skip(`Symlinks are unavailable in this environment: ${error.code}`);
            return;
        }
        throw error;
    }
    setOutputPath(root, "linked-output");

    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /symbolischen Link/);
    assert.equal(fs.readFileSync(path.join(outside, "sentinel.txt"), "utf8"), "keep\n");
    assert.equal(fs.readdirSync(outside).length, 1);
});

test("output path that is a regular file is preserved", (context) => {
    const root = createBuildProject(context);
    setOutputPath(root, "public-output");
    const outputFile = path.join(root, "public-output");
    fs.writeFileSync(outputFile, "user data\n");

    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.match(result.stderr, /kein Verzeichnis/);
    assert.equal(fs.readFileSync(outputFile, "utf8"), "user data\n");
});

test("interrupted transaction after backup rename restores the previous output", (context) => {
    const root = createBuildProject(context);
    const transaction = createInterruptedTransaction(root, {
        state: "ready",
        hadOutput: true,
        backup: "last successful output\n",
    });
    fs.writeFileSync(path.join(root, "components", "card", "card.scss"), ".card { color: ; }\n");

    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.equal(fs.readFileSync(path.join(transaction.outputRoot, "home.html"), "utf8"), "last successful output\n");
    assert.equal(fs.existsSync(transaction.backupPath), false);
    assert.equal(fs.existsSync(transaction.journalPath), false);
});

test("interrupted transaction after new output rename rolls back to the backup", (context) => {
    const root = createBuildProject(context);
    const transaction = createInterruptedTransaction(root, {
        state: "promoting",
        hadOutput: true,
        backup: "last successful output\n",
        promotedOutput: "uncommitted output\n",
        stage: false,
    });
    fs.writeFileSync(path.join(root, "components", "card", "card.scss"), ".card { color: ; }\n");

    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.equal(fs.readFileSync(path.join(transaction.outputRoot, "home.html"), "utf8"), "last successful output\n");
    assert.equal(fs.existsSync(transaction.backupPath), false);
    assert.equal(fs.existsSync(transaction.journalPath), false);
});

test("interrupted first build removes only its marked uncommitted output", (context) => {
    const root = createBuildProject(context);
    const transaction = createInterruptedTransaction(root, {
        state: "promoting",
        hadOutput: false,
        promotedOutput: "uncommitted output\n",
        stage: false,
    });
    fs.writeFileSync(path.join(root, "components", "card", "card.scss"), ".card { color: ; }\n");

    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.equal(fs.existsSync(transaction.outputRoot), false);
    assert.equal(fs.existsSync(transaction.journalPath), false);
});

test("committed interrupted transaction keeps the new output and removes its backup", (context) => {
    const root = createBuildProject(context);
    const transaction = createInterruptedTransaction(root, {
        state: "committed",
        hadOutput: true,
        backup: "previous output\n",
        promotedOutput: "committed output\n",
        stage: false,
    });
    fs.writeFileSync(path.join(root, "components", "card", "card.scss"), ".card { color: ; }\n");

    const result = runBuild(root);

    assert.equal(result.status, 1);
    assert.equal(fs.readFileSync(path.join(transaction.outputRoot, "home.html"), "utf8"), "committed output\n");
    assert.equal(fs.existsSync(path.join(transaction.outputRoot, transaction.markerName)), false);
    assert.equal(fs.existsSync(transaction.backupPath), false);
    assert.equal(fs.existsSync(transaction.journalPath), false);
});

function addNestedComponent(root, id, template, properties = { heading: { type: "string" } }, required = ["heading"]) {
    const directory = path.join(root, "components", id);
    fs.mkdirSync(path.join(directory, "assets"), { recursive: true });
    fs.writeFileSync(path.join(directory, `${id}.json`), JSON.stringify({
        metadataVersion: 1, name: id, description: "Nested component test", category: "test",
        dataSchema: { $schema: "https://json-schema.org/draft/2020-12/schema", type: "object", properties, required, additionalProperties: false }
    }));
    fs.writeFileSync(path.join(directory, `${id}.tpl`), template);
    fs.writeFileSync(path.join(directory, `${id}.scss`), `.nested-${id} { background: url('./assets/mark.svg'); }`);
    fs.writeFileSync(path.join(directory, `${id}.js`), "export {};\n");
    fs.writeFileSync(path.join(directory, "assets/mark.svg"), "<svg></svg>");
}

test("component CSS export reuses one compile per used ID and preserves the stylesheet order", (context) => {
    const root = createBuildProject(context);
    addNestedComponent(root, "badge", "<span>{{ data.heading }}</span>");
    addNestedComponent(root, "empty", "<span>{{ data.heading }}</span>");
    addNestedComponent(root, "unused", "<span>{{ data.heading }}</span>");
    fs.appendFileSync(path.join(root, "components/card/card.tpl"),
        "{{ component('badge', {heading: data.heading}, 'badge') }}{{ component('empty', {heading: data.heading}, 'empty') }}");
    addPage(root, "about", {}, "{{ component('card', {heading:'A second use'}, 'card') }}");
    fs.appendFileSync(path.join(root, "components/card/card.scss"), '\n@debug "export-card"; .cascade { color: blue; }');
    fs.appendFileSync(path.join(root, "components/badge/badge.scss"), '\n@debug "export-badge"; .cascade { color: red; }');
    fs.writeFileSync(path.join(root, "components/empty/empty.scss"), '@debug "export-empty";');
    fs.writeFileSync(path.join(root, "components/unused/unused.scss"), "@error 'Unused components should stay uncompiled';");
    fs.appendFileSync(path.join(root, "assets/styles/site.scss"), "\n.cascade { color: green; }");
    const output = path.join(root, "dist");
    const standard = runBuild(root);
    assert.equal(standard.status, 0, standard.stderr);
    const baseline = snapshotFiles(output);
    assert.ok([...baseline.keys()].every((name) => !name.startsWith("assets/component-")));

    const exported = runBuild(root, ["build", "--component-css"]);
    assert.equal(exported.status, 0, exported.stderr);
    const snapshot = snapshotFiles(output);
    const ids = ["badge", "card", "empty"];
    const entries = ids.map((id) => `assets/component-${id}.css`);
    assert.deepEqual([...snapshot.keys()].filter((name) => name.startsWith("assets/component-")).sort(), entries);
    assert.deepEqual(exported.stderr.match(/DEBUG: export-\w+/g), ids.map((id) => `DEBUG: export-${id}`));
    const fragments = entries.map((name) => snapshot.get(name));
    assert.equal(fragments[2].length, 0);
    assert.match(fragments[0].toString(), /color:red/);
    assert.match(fragments[1].toString(), /color:blue/);
    assert.deepEqual(Buffer.concat(fragments), baseline.get("assets/shorty.css"));
    for (const [id, file, index] of [["badge", "mark.svg", 0], ["card", "card.svg", 1]]) {
        const relative = `components/${id}/assets/${file}`;
        assert.ok(fragments[index].includes(relative));
        assert.ok(snapshot.has("assets/" + relative));
    }
    const html = snapshot.get("home.html").toString();
    assert.ok(html.indexOf("assets/shorty.css") < html.indexOf("assets/styles/site.css"));
    for (const entry of entries) snapshot.delete(entry);
    assertSnapshotsEqual(snapshot, baseline);

    fs.writeFileSync(path.join(root, "components/card/card.tpl"), "<article>{{ data.heading }}</article>");
    const rebuilt = runBuild(root, ["build", "--component-css"]);
    assert.equal(rebuilt.status, 0, rebuilt.stderr);
    assert.equal(fs.existsSync(path.join(output, entries[0])), false);
    assert.equal(fs.existsSync(path.join(output, entries[2])), false);
    assert.ok(fs.existsSync(path.join(output, entries[1])));
    const disabled = runBuild(root);
    assert.equal(disabled.status, 0, disabled.stderr);
    assert.equal(fs.existsSync(path.join(output, entries[1])), false);
});

test("component CSS export detects output collisions and keeps the last successful output", (context) => {
    const root = createBuildProject(context);
    const output = path.join(root, "dist");
    const args = ["build", "--component-css"];
    const successful = runBuild(root, args);
    assert.equal(successful.status, 0, successful.stderr);
    const expected = snapshotFiles(output);
    for (const extension of ["css", "scss"]) {
        const collision = path.join(root, `assets/component-card.${extension}`);
        fs.writeFileSync(collision, ".project-owned { color: red; }");
        const failed = runBuild(root, args);
        assert.equal(failed.status, 1, failed.stderr);
        assert.match(failed.stderr, /Asset-Konflikt.*assets\/component-card\.css.*Komponente 'card'/);
        assertSnapshotsEqual(snapshotFiles(output), expected);
        fs.unlinkSync(collision);
    }
    fs.writeFileSync(path.join(root, "components/card/card.scss"), "@error 'Invalid component style';");
    const failed = runBuild(root, args);
    assert.equal(failed.status, 1, failed.stderr);
    assert.match(failed.stderr, /Invalid component style/);
    assertSnapshotsEqual(snapshotFiles(output), expected);
});

test("build validates direct maps, dynamic file IDs and registers nested resources", (context) => {
    const root = createBuildProject(context);
    addNestedComponent(root, "icon", "<i>{{ data.heading }}</i>");
    addNestedComponent(root, "button", "<button>{{ data.heading }}{{ component('icon', {heading:data.heading}, 'icon') }}</button>");
    addNestedComponent(root, "header", "<header>{{ component('button', {heading:data.heading}, 'button') }}</header>");
    addPage(root, "home", { type: "header", first: "First", second: "Second", instance: "intro" },
        "{{ component(page.type, {heading:page.first}, 'first') }}"
        + "{{ component(page.type, {heading:page.second}, 'second') }}{{ component('card',page.instance) }}");
    const result = runBuild(root);
    assert.equal(result.status, 0, result.stderr);
    const output = path.join(root, "dist");
    const html = fs.readFileSync(path.join(output, "home.html"), "utf8");
    assert.match(html, /<header><button>First<i>First<\/i><\/button><\/header>/);
    assert.match(html, /<header><button>Second<i>Second<\/i><\/button><\/header>/);
    assert.match(html, /A &lt;useful&gt; card/);
    const scripts = fs.readFileSync(path.join(output, "assets/pages/home.js"), "utf8");
    const css = fs.readFileSync(path.join(output, "assets/shorty.css"), "utf8");
    for (const id of ["header", "button", "icon"]) {
        assert.equal(scripts.split(`components/${id}/${id}.js`).length - 1, 1);
        assert.match(css, new RegExp(`nested-${id}`));
        assert.ok(fs.existsSync(path.join(output, `assets/components/${id}/assets/mark.svg`)));
    }
    assert.doesNotMatch(html, /id="(?:first|second|icon|button)"/);
});

test("build repeats data-driven children in separate repeated parent render scopes", (context) => {
    const root = createBuildProject(context);
    addNestedComponent(root, "row", "<p>{{ data.heading }}</p>");
    addNestedComponent(root, "list", "{% for item in data.items %}{{ component('row', {heading:item.heading}, item.key) }}{% endfor %}",
        { items: { type: "array", items: { type: "object" } } }, ["items"]);
    fs.writeFileSync(path.join(root, "data/pages/home/components/list-one.json"), JSON.stringify({items:[
        {key:"a",heading:"Alpha"},{key:"b",heading:"Beta"}]}));
    addPage(root,"home",{},"{{ component('list','list-one') }}{{ component('list','list-one') }}");
    const result = runBuild(root);
    assert.equal(result.status,0,result.stderr);
    assert.equal(fs.readFileSync(path.join(root,"dist/home.html"),"utf8").split("<p>Alpha</p><p>Beta</p>").length-1,2);
});

test("build rejects duplicate local keys across component types in one scope", (context) => {
    const root = createBuildProject(context);
    addNestedComponent(root,"badge","{{ data.heading }}");
    addPage(root,"home",{},"{{ component('card',{heading:'One'},'same') }}{{ component('badge',{heading:'Two'},'same') }}");
    const result=runBuild(root);
    assert.equal(result.status,1);
    assert.match(result.stderr,/Doppelter lokaler Komponentenschlüssel 'same'/);
});

test("build rejects invalid direct data, IDs and ambiguous helper signatures", (context) => {
    const root = createBuildProject(context);
    const cases = [
        ["{{ component(page.type,{},'key') }}", {type:"../card"}, /ungültiger Komponententyp/],
        ["{{ component(page.type,{},'key') }}", {type:"unknown"}, /Unbekannter/],
        ["{{ component(page.type,{},'key') }}", {type:42}, /ungültiger Komponententyp/],
        ["{{ component('card',page.instance) }}", {instance:"../intro"}, /gültige String-Instanz-ID/],
        ["{{ component('card',{heading:42},'bad') }}", {}, /heading: must be string/],
        ["{{ component('card',{},'missing') }}", {}, /required property 'heading'/],
        ["{{ component('card',{heading:'Yes',extra:true},'extra') }}", {}, /additional properties/],
        ["{{ component('card',{heading:'Yes'}) }}", {}, /lokalen String-Schlüssel/],
        ["{{ component('card','intro','extra') }}", {}, /genau eine gültige String-Instanz-ID/],
        ["{{ component('card',[1,2],'list') }}", {}, /Datenobjekt/],
        ["{{ component('card',{heading:'Yes'},'') }}", {}, /lokalen String-Schlüssel/],
        ["{{ component('card',{heading:'Yes'},1) }}", {}, /lokalen String-Schlüssel/],
        ["{{ component('card',null,'null') }}", {}, /String-Instanz-ID/],
        ["{{ component('card') }}", {}, /[Aa]rgument|[Pp]arameter|component\(\) erwartet/],
    ];
    for (const [template,page,error] of cases) {
        addPage(root,"home",page,template);
        const result=runBuild(root);
        assert.equal(result.status,1,template+"\n"+result.stderr);
        assert.match(result.stderr,error,template);
    }
});

test("build accepts empty direct maps and validates every invocation rather than caching by key", (context) => {
    const root=createBuildProject(context);
    addNestedComponent(root,"empty","<hr>",{},[]);
    addPage(root,"home",{},"{{ component('empty',{},'empty') }}");
    assert.equal(runBuild(root).status,0);
    addNestedComponent(root,"parent","{{ component('card',{heading:data.heading},'child') }}",{heading:{}},["heading"]);
    addPage(root,"home",{},"{{ component('parent',{heading:'Valid'},'one') }}{{ component('parent',{heading:123},'two') }}");
    const result=runBuild(root);
    assert.equal(result.status,1);
    assert.match(result.stderr,/heading: must be string/);
});

test("ordinary includes remain partials without implicit schema or resource registration", (context) => {
    const root=createBuildProject(context);
    addPage(root,"home",{},"{% include 'components/card/card.tpl' with {data:{heading:123}} only %}");
    const result=runBuild(root);
    assert.equal(result.status,0,result.stderr);
    assert.match(fs.readFileSync(path.join(root,"dist/home.html"),"utf8"),/<article>123<\/article>/);
    for (const asset of ["assets/shorty.css","assets/pages/home.js","assets/components/card"]) {
        assert.equal(fs.existsSync(path.join(root,"dist",asset)),false,asset);
    }
});

test("direct recursive data is depth bounded and validate remains structural", (context) => {
    const root=createBuildProject(context);
    addNestedComponent(root,"recursive","{{ component('recursive',data,'next') }}");
    addPage(root,"home",{},"{{ component('recursive',{heading:'loop'},'root') }}");
    let result=runBuild(root);
    assert.equal(result.status,1);
    assert.match(result.stderr,/Maximale Twig-Render-Tiefe/);
    addPage(root,"home",{},"{{ component('card',{heading:123},'invalid') }}");
    assert.equal(runBuild(root,["validate"]).status,0);
    result=runBuild(root);
    assert.equal(result.status,1);
    assert.match(result.stderr,/heading: must be string/);
});


test("component helper preserves named file arguments and supports named direct arguments", (context) => {
    const root=createBuildProject(context);
    addPage(root,"home",{},"{{ component(componentId='card', instanceId='intro') }}"
        + "{{ component(componentId='card', instanceId={heading:'Named'}, localKey='direct') }}");
    const result=runBuild(root);
    assert.equal(result.status,0,result.stderr);
    assert.match(fs.readFileSync(path.join(root,"dist/home.html"),"utf8"),/<article>Named<\/article>/);
});

test("Inspector identities are project-specific, stable and omitted from production", (context) => {
    const first = createBuildProject(context);
    const second = createBuildProject(context);
    function developmentIdentity(root) {
        const result = runDevelopmentBuild(root);
        assert.equal(result.status, 0, result.stderr);
        const html = fs.readFileSync(path.join(root, "dist/components.html"), "utf8");
        const match = html.match(/name="shorty-inspector-project" content="([a-f0-9]{64})"/);
        assert.ok(match);
        assert.match(html, /<iframe[^>]+data-restoring/);
        assert.match(html, /id="reset"/);
        assert.ok(fs.existsSync(path.join(root, "dist/assets/pages/inspector/state.js")));
        return match[1];
    }
    const firstId = developmentIdentity(first);
    assert.equal(developmentIdentity(first), firstId);
    assert.notEqual(developmentIdentity(second), firstId);
    // Docker mounts every customer project at /workspace. The launcher forwards
    // its host-derived identity so those projects remain distinct in the browser.
    const suppliedId = "e".repeat(64);
    const dockerPreview = runDevelopmentBuild(first, { ...process.env, SHORTY_INSPECTOR_PROJECT_ID: suppliedId });
    assert.equal(dockerPreview.status, 0, dockerPreview.stderr);
    assert.match(fs.readFileSync(path.join(first, "dist/components.html"), "utf8"), new RegExp(`content="${suppliedId}"`));
    const production = runBuild(first);
    assert.equal(production.status, 0, production.stderr);
    assert.ok(!fs.existsSync(path.join(first, "dist/assets/pages/inspector")));
});

test("404 assignment is optional, uses the deployment root and suppresses SEO links", (context) => {
    const root = createBuildProject(context);
    const configPath = path.join(root, "shorty.config.json");
    const config = JSON.parse(fs.readFileSync(configPath));
    const output = path.join(root, "dist");
    const read = file => fs.readFileSync(path.join(output, file), "utf8");
    addPage(root, "missing", {
        title: "Not & found", description: "Try again", noindex: false, sitemap: true,
        seo: { image: { url: "assets/img/bg.svg", width: 1200, height: 630, alt: "Demo" } }
    }, '<html><head>{{ shorty_seo() }}</head><body><a href="{{ assetBase }}">Home</a>' +
        '<a href="#here">Local</a><a href="https://other.test/">External</a>' +
        "{{ component('card', {heading: assetBase ~ 'assets/img/bg.svg'}, 'error-card') }}</body></html>");
    const legacy = runBuild(root);
    assert.equal(legacy.status, 0, legacy.stderr);
    assert.match(read("missing.html"), /property="og:url"/);
    assert.match(read("sitemap.xml"), /missing\.html/);
    const home = read("home.html");
    config.site = { url: "https://example.test/portfolio", notFoundPage: "missing" };
    fs.writeFileSync(configPath, JSON.stringify(config));
    const build = runBuild(root, ["build", "--component-css"]);
    assert.equal(build.status, 0, build.stderr);
    assert.equal(read("home.html"), home);
    assert.equal(fs.existsSync(path.join(output, "missing.html")), false);
    assert.deepEqual(read("sitemap.xml").match(/<loc>.*<\/loc>/g), ["<loc>https://example.test/portfolio/home.html</loc>"]);
    const html = read("404.html");
    assert.match(html, /<title>Not &amp; found<\/title>/);
    assert.match(html, /name="description" content="Try again"/);
    assert.match(html, /name="robots" content="noindex"/);
    assert.doesNotMatch(html, /canonical|og:|<base\b|example\.test/);
    assert.match(html, /href="\/portfolio\/">Home/);
    assert.match(html, /href="#here"/);
    assert.match(html, /href="https:\/\/other.test\/"/);
    assert.match(html, /<article>\/portfolio\/assets\/img\/bg.svg/);
    assert.match(html, /href="\/portfolio\/assets\/shorty\.css\?v=[a-f0-9]{16}"/);
    assert.match(html, /href="\/portfolio\/assets\/styles\/site\.css\?v=[a-f0-9]{16}"/);
    assert.match(html, /src="\/portfolio\/assets\/pages\/missing\.js"/);
    assert.match(read("assets/component-card.css"), /components\/card\/assets\/card.svg/);
    assert.match(read("assets/styles/site.css"), /\.\.\/img\/bg.svg/);
});

test("validate and build reject invalid error routes and retain published output", (context) => {
    const root = createBuildProject(context);
    const configPath = path.join(root, "shorty.config.json");
    const config = JSON.parse(fs.readFileSync(configPath));
    const output = path.join(root, "dist");
    const data = path.join(root, "data/pages/error/page.json");
    const template = path.join(root, "pages/error/error.tpl");
    const configure = fields => fs.writeFileSync(configPath, JSON.stringify({
        ...config, site: { ...config.site, notFoundPage: "error", ...fields }
    }));
    configure({});
    addPage(root, "error", { title: "Missing" });
    const good = runBuild(root);
    assert.equal(good.status, 0, good.stderr);
    const expected = snapshotFiles(output);
    function reject(pattern, commands = ["validate", "build"]) {
        for (const command of commands) {
            const result = runBuild(root, [command]);
            assert.equal(result.status, 1, result.stderr);
            assert.match(result.stderr, pattern);
            assert.deepEqual(snapshotFiles(output), expected);
        }
    }
    configure({ notFoundPage: "404" });
    reject(/notFoundPage/, ["validate"]);
    reject(/Shorty-Konfigurationsvertrag/, ["build"]);
    configure({ notFoundPage: "absent" });
    reject(/site.notFoundPage.*absent/);
    configure({ homePage: "error" });
    reject(/notFoundPage.*homePage/);
    configure({ homePage: "home" });
    addPage(root, "index", {});
    reject(/Ausgabekollision.*index.html/);
    configure({});
    addPage(root, "error", { publicPath: "/oops/" });
    reject(/publicPath.*notFoundPage/);
    fs.writeFileSync(data, '{"noindex":42}');
    reject(/noindex/);
    fs.unlinkSync(data);
    reject(/Seitendaten.*fehlen/);
    fs.writeFileSync(data, "{}");
    fs.unlinkSync(template);
    reject(/Seitentemplate fehlt/);
    fs.writeFileSync(template, "{% invalid %}");
    reject(/error/, ["build"]);
});

function jsonBuild(root, args = ["--format", "json"], status = 0) {
    const result = runBuild(root, ["build", ...args]);
    assert.equal(result.status, status, result.stderr + result.stdout);
    const response = JSON.parse(result.stdout);
    assert.equal(response.schemaVersion, 1);
    assert.equal(response.command, "build");
    assert.equal(response.ok, status === 0);
    assert.ok(!result.stdout.includes(root));
    assert.ok(!result.stdout.includes("SECRET"));
    if (status === 0) {
        assert.deepEqual(response.diagnostics, []);
    } else {
        assert.equal(response.data, null);
        assert.equal(response.diagnostics[0].severity, "error");
        assert.ok(response.diagnostics[0].message);
    }
    return response;
}

test("build text and JSON preserve every production byte and report only rendered components", context => {
    const root = createBuildProject(context);
    const output = path.join(root, "dist");
    addNestedComponent(root, "badge", "<b>{{ data.heading }}</b>");
    addNestedComponent(root, "unused", "Unused");
    fs.appendFileSync(path.join(root, "components/card/card.tpl"),
        "{{ component('badge', {heading:data.heading}, 'child') }}");
    fs.appendFileSync(path.join(root, "pages/home/home.tpl"),
        "{{ component('card', {heading:'SECRET'}, 'second') }}{% if page.showUnused|default(false) %}{{ component('unused', {heading:'hidden'}, 'hidden') }}{% endif %}");
    const text = runBuild(root);
    assert.equal(text.status, 0, text.stderr);
    assert.equal(text.stdout, "Build erfolgreich: 1 Seite(n) nach dist geschrieben.\n");
    const standard = snapshotFiles(output);
    assert.equal(runBuild(root, ["build", "--format", "text"]).stdout, text.stdout);
    const expected = {
        output: "dist", deploymentPath: "/", pages: [
            { pageId: "home", filename: "home.html", urlPath: "home.html", assetBase: "", components: ["badge", "card"] }
        ]
    };
    assert.deepEqual(jsonBuild(root).data, expected);
    assert.deepEqual(snapshotFiles(output), standard);
    assert.deepEqual(jsonBuild(root).data, expected);
    assert.deepEqual(snapshotFiles(output), standard);
    const css = runBuild(root, ["build", "--component-css"]);
    assert.equal(css.status, 0, css.stderr);
    const exported = snapshotFiles(output);
    assert.ok(exported.has("assets/component-badge.css"));
    for (const args of [["--component-css", "--format", "json"], ["--format", "json", "--component-css"]]) {
        assert.deepEqual(jsonBuild(root, args).data, expected);
        assert.deepEqual(snapshotFiles(output), exported);
    }
});

test("JSON reports resolved page routes including non-indexable pages and configured output", context => {
    const root = createBuildProject(context);
    const configPath = path.join(root, "shorty.config.json");
    const config = JSON.parse(fs.readFileSync(configPath));
    config.paths = { output: "public/site" };
    config.site = { url: "https://example.test/portfolio", homePage: "home", notFoundPage: "error" };
    addPage(root, "error", { title: "Not found" });
    addPage(root, "detail", { title: "Detail", publicPath: "/references/one/", noindex: true });
    addPage(root, "services", { title: "Services", publicPath: "/leistungen/", sitemap: false });
    addPage(root, "regular", { title: "Regular" });
    fs.writeFileSync(configPath, JSON.stringify(config));
    const data = jsonBuild(root).data;
    assert.deepEqual(data, {
        output: "public/site", deploymentPath: "/portfolio/", pages: [
            { pageId: "detail", filename: "references/one/index.html", urlPath: "references/one/", assetBase: "../../", components: [] },
            { pageId: "error", filename: "404.html", urlPath: null, assetBase: "/portfolio/", components: [] },
            { pageId: "home", filename: "index.html", urlPath: "./", assetBase: "", components: ["card"] },
            { pageId: "regular", filename: "regular.html", urlPath: "regular.html", assetBase: "", components: [] },
            { pageId: "services", filename: "leistungen/index.html", urlPath: "leistungen/", assetBase: "../", components: [] }
        ]
    });
    for (const page of data.pages) assert.ok(fs.statSync(path.join(root, data.output, page.filename)).isFile());
});

test("JSON errors have no stale build data and preserve the previous production tree", context => {
    const root = createBuildProject(context);
    const config = JSON.parse(fs.readFileSync(path.join(root, "shorty.config.json")));
    config.site.homePage = "home";
    fs.writeFileSync(path.join(root, "shorty.config.json"), JSON.stringify(config));
    assert.equal(jsonBuild(root).data.pages[0].filename, "index.html");
    const output = path.join(root, "dist");
    const previous = snapshotFiles(output);
    const failure = (file, contents, code) => {
        const target = path.join(root, file);
        const before = fs.existsSync(target) ? fs.readFileSync(target) : null;
        fs.writeFileSync(target, contents);
        const { diagnostics } = jsonBuild(root, ["--format", "json"], 1);
        assert.equal(diagnostics[0].code, code, JSON.stringify(diagnostics));
        assert.deepEqual(snapshotFiles(output), previous);
        if (before) fs.writeFileSync(target, before);
        else fs.unlinkSync(target);
        return diagnostics[0];
    };
    const invalidSite = site => JSON.stringify({ ...config, site: { ...config.site, ...site } });
    failure("shorty.config.json", invalidSite({ url: "https://SECRET@example.com/" }), "SHORTY_PROJECT_SITE_URL_INVALID");
    const schema = failure("shorty.config.json", invalidSite({ homePage: 42 }), "SHORTY_PROJECT_CONFIG_INVALID");
    assert.equal(schema.pointer, "/site/homePage");
    failure("shorty.config.json", invalidSite({ homePage: "missing" }), "SHORTY_PAGE_ASSIGNMENT_INVALID");
    failure("components/card/card.json", "{}", "SHORTY_COMPONENT_INVALID");
    const instance = failure("data/pages/home/components/intro.json", "{}", "SHORTY_COMPONENT_SCHEMA_INVALID");
    assert.equal(instance.componentId, "card");
    assert.equal(instance.pageId, "home");
    assert.equal(instance.instanceId, "intro");
    assert.equal(instance.file, "data/pages/home/components/intro.json");
    assert.match(instance.message, /heading/);
    assert.equal(instance.pointer, "");
    const twig = failure("pages/home/home.tpl", "{% invalid SECRET %}", "SHORTY_RENDER_FAILED");
    assert.equal(twig.line, 1);
    const sass = failure("components/card/card.scss", '@error "SECRET";', "SHORTY_SASS_FAILED");
    assert.equal(sass.file, "components/card/card.scss");
    failure("assets/styles/site.css", "body {}", "SHORTY_ASSET_CONFLICT");
    addPage(root, "index", {});
    assert.equal(jsonBuild(root, ["--format", "json"], 1).diagnostics[0].code, "SHORTY_PAGE_OUTPUT_COLLISION");
    assert.deepEqual(snapshotFiles(output), previous);
});

test("build rejects duplicate, conflicting and unsupported options before writing", context => {
    const root = createBuildProject(context);
    for (const extra of [["--format", "text"], ["--format", "json"], ["--format"],
        ["--component-css", "--component-css"], ["--other"], ["--help"]]) {
        assert.equal(jsonBuild(root, ["--format", "json", ...extra], 2).diagnostics[0].code, "SHORTY_BUILD_USAGE");
    }
    for (const args of [["--format"], ["--format", "yaml"], ["--format", "text", "--format", "text"]]) {
        assert.equal(runBuild(root, ["build", ...args]).status, 2);
    }
    assert.ok(!fs.existsSync(path.join(root, "dist")));
});

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");

const CLI_PATH = path.resolve(__dirname, "../../bin/shorty-container.js");

async function reservePort() {
    const server = http.createServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
    return port;
}

async function waitFor(check, description, processHandle, getLogs) {
    const deadline = Date.now() + 12000;
    while (Date.now() < deadline) {
        if (processHandle.exitCode !== null) {
            throw new Error(`Serve-Prozess wurde beendet. ${getLogs()}`);
        }
        if (await check()) return;
        await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Zeitüberschreitung: ${description}. ${getLogs()}`);
}

function getText(url) {
    return fetch(url).then(async (response) => ({
        status: response.status,
        contentType: response.headers.get("content-type"),
        robots: response.headers.get("x-robots-tag"),
        body: await response.text(),
    }));
}

function waitForReload(url) {
    return new Promise((resolve, reject) => {
        const request = http.get(url, (response) => {
            if (response.statusCode !== 200 || response.headers["content-type"] !== "text/event-stream"
                || response.headers["x-robots-tag"] !== undefined) {
                clearTimeout(timeout);
                request.destroy();
                reject(new Error("Unerwartete HTTP-Header am Live-Reload-Endpunkt."));
                return;
            }
            let body = "";
            response.setEncoding("utf8");
            response.on("data", (chunk) => {
                body += chunk;
                if (body.includes("data: reload")) {
                    clearTimeout(timeout);
                    request.destroy();
                    resolve();
                }
            });
        });
        const timeout = setTimeout(() => {
            request.destroy();
            reject(new Error("Der Serve-Server hat kein Reload-Ereignis gesendet."));
        }, 10000);
        request.on("error", (error) => {
            if (error.code !== "ECONNRESET") reject(error);
        });
    });
}

async function exerciseInitServe(context, homePage) {
    const temporaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "shorty-init-serve-"));
    const projectRoot = path.join(temporaryRoot, "starter-project");
    context.after(() => fs.rmSync(temporaryRoot, { recursive: true, force: true }));

    const init = spawnSync(process.execPath, [CLI_PATH, "init", projectRoot], {
        cwd: temporaryRoot,
        encoding: "utf8",
    });
    assert.equal(init.status, 0, init.stderr);

    const configPath = path.join(projectRoot, "shorty.config.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    assert.deepEqual(config.site, { url: "", homePage: "home", notFoundPage: "not-found" });
    config.site.url = "https://example.test/portfolio/";
    if (!homePage) {
        delete config.site.homePage;
        delete config.site.notFoundPage;
    } else {
        fs.mkdirSync(path.join(projectRoot, "pages/detail"));
        fs.mkdirSync(path.join(projectRoot, "data/pages/detail"));
        fs.writeFileSync(path.join(projectRoot, "pages/detail/detail.tpl"), "<html><head>{{ shorty_seo() }}</head><body>{{ shared.label }}</body></html>");
        fs.writeFileSync(path.join(projectRoot, "data/pages/detail/page.json"), '{"publicPath":"/references/detail/"}');
        fs.writeFileSync(path.join(projectRoot, "data/shared.json"), '{"label":"Shared detail"}');
    }
    fs.writeFileSync(configPath, `${JSON.stringify(config, null, 2)}\n`);

    const port = await reservePort();
    const serve = spawn(process.execPath, [CLI_PATH, "serve", String(port)], {
        cwd: projectRoot,
        stdio: ["ignore", "pipe", "pipe"],
    });
    let logs = "";
    serve.stdout.setEncoding("utf8").on("data", (chunk) => { logs += chunk; });
    serve.stderr.setEncoding("utf8").on("data", (chunk) => { logs += chunk; });
    context.after(async () => {
        if (serve.exitCode === null) {
            serve.kill("SIGTERM");
            await new Promise((resolve) => serve.once("exit", resolve));
        }
    });

    const origin = `http://127.0.0.1:${port}`;
    await waitFor(async () => {
        try {
            return (await getText(`${origin}/`)).status === 200;
        } catch {
            return false;
        }
    }, "die minimale Beispielseite sollte erreichbar sein", serve, () => logs);

    const page = await getText(`${origin}/`);
    assert.equal(page.robots, "noindex");
    assert.match(page.body, /Meine Website/);
    assert.match(page.body, /minimale Startseite/);
    assert.doesNotMatch(page.body, /Beispielkomponenten|Primärer Button|Formularfelder/);
    assert.match(page.body, /EventSource\("\/__shorty\/events"\)/);

    const components = await getText(`${origin}/components.html`);
    assert.equal(components.status, 200);
    assert.equal(components.robots, "noindex");
    assert.match(components.body, /Keine Komponenten oder Projekt-Designwerte verfügbar/);
    assert.doesNotMatch(components.body, /core:typography/);
    assert.match(components.body, /<iframe title="Komponentenvorschau"/);
    const inspector = await getText(origin + "/assets/pages/inspector/inspector.js");
    assert.equal(inspector.status, 200);
    assert.equal(inspector.robots, null);

    const baseCss = await getText(`${origin}/assets/styles/base.css`);
    assert.equal(baseCss.status, 200);
    assert.equal(baseCss.robots, null);
    assert.equal(baseCss.body, fs.readFileSync(path.join(projectRoot, "dist/assets/styles/base.css"), "utf8"));
    assert.match(baseCss.body, /repeat\(12,\s*minmax\(0,\s*1fr\)\)/);
    assert.match(baseCss.body, /\.col-12\s*\{/);

    const reload = waitForReload(`${origin}/__shorty/events`);
    const variablesPath = path.join(projectRoot, "assets", "styles", "_variables.scss");
    const originalVariables = fs.readFileSync(variablesPath, "utf8");
    const updatedVariables = originalVariables.replace("columns: 12", "columns: 16");
    assert.notEqual(updatedVariables, originalVariables, "the initialized grid map should be editable");
    fs.writeFileSync(variablesPath, updatedVariables);

    await reload;
    await waitFor(async () => {
        const response = await getText(`${origin}/assets/styles/base.css`);
        return /\.col-16\s*\{/.test(response.body);
    }, "das geänderte neutrale SCSS sollte neu gebaut und ausgeliefert werden", serve, () => logs);

    if (homePage) {
        const direct = await getText(origin + "/404.html");
        assert.equal(direct.status, 200);
        assert.equal(direct.robots, "noindex");
        assert.match(direct.body, /href="\/">Zurück zur Startseite/);
        assert.match(direct.body, /href="\/assets\/styles\/base.css"/);
        assert.doesNotMatch(direct.body, /portfolio|example\.test/);
        for (const url of ["/missing", "/missing/", "/a/b/c/", "/a/b/info.html?x=1"]) {
            const response = await fetch(origin + url, { redirect: "manual" });
            assert.equal(response.status, 404);
            assert.match(response.headers.get("content-type"), /^text\/html/);
            assert.equal(response.headers.get("x-robots-tag"), "noindex");
            assert.equal(await response.text(), direct.body);
        }
        for (const url of ["/missing.css", "/a.js", "/x.webp", "/f.woff2", "/file.pdf", "/assets/missing",
            "/assets/pages/inspector/bad.html", "/__shorty/missing", "/images/x%2Epng"]) {
            const response = await getText(origin + url);
            assert.equal(response.status, 404);
            assert.match(response.contentType, /^text\/plain/);
            assert.equal(response.body, "Not found\n");
        }
        const detailUrl = `${origin}/references/detail/`;
        const detail = await getText(detailUrl);
        assert.equal(detail.status, 200);
        assert.equal(detail.robots, "noindex");
        assert.match(detail.body, /<link rel="canonical" href="https:\/\/example.test\/portfolio\/references\/detail\/">/);
        assert.match(detail.body, /Shared detail/);
        const stylesheet = detail.body.match(/href="([^"]*base\.css)"/)[1];
        assert.equal((await getText(new URL(stylesheet, detailUrl))).status, 200);
        const redirect = await fetch(`${origin}/references/detail?preview=1`, { redirect: "manual" });
        assert.equal(redirect.status, 308);
        assert.equal(redirect.headers.get("x-robots-tag"), null);
        assert.equal(redirect.headers.get("location"), "/references/detail/?preview=1");
        assert.equal((await getText(`${origin}/detail.html`)).status, 404);
        const sharedReload = waitForReload(`${origin}/__shorty/events`);
        fs.writeFileSync(path.join(projectRoot, "data/shared.json"), '{"label":"Updated detail"}');
        await sharedReload;
        assert.match((await getText(detailUrl)).body, /Updated detail/);

        const dist = path.join(projectRoot, "dist");
        assert.equal((await getText(`${origin}/index.html`)).body, (await getText(`${origin}/`)).body);
        assert.equal((await getText(`${origin}/home.html`)).status, 404);
        fs.renameSync(path.join(dist, "index.html"), path.join(dist, "home.html"));
        assert.equal((await getText(`${origin}/`)).status, 404, "an explicit home must not fall back to home.html");
        fs.renameSync(path.join(dist, "home.html"), path.join(dist, "about.html"));
        assert.equal((await getText(`${origin}/`)).status, 404, "an explicit home must not fall back to another page");
    } else {
        assert.equal((await getText(`${origin}/home.html`)).body, (await getText(`${origin}/`)).body);
        assert.equal((await getText(origin + "/index.html")).status, 404);
        assert.equal((await getText(origin + "/unknown")).body, "Not found\n");
        assert.equal((await getText(origin + "/not-found.html")).status, 200);
    }
}

test("legacy projects without route assignments retain home fallback and plain 404 responses", (context) => exerciseInitServe(context));
test("serve uses the initialized home and error pages with live reload and nested routes", (context) => exerciseInitServe(context, "home"));

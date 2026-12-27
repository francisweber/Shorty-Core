const fs = require("node:fs");
const path = require("node:path");

const GRID_FOUNDATION_SOURCE = path.join(__dirname, "grid-foundation", "assets", "styles");
const GRID_FOUNDATION_FILES = Object.freeze([
    "base.scss",
    "_variables.scss",
    "_grid.scss",
    "_reset.scss",
    "_colors.scss",
    "_typography.scss"
]);

function readGridFoundationFiles() {
    return Object.fromEntries(GRID_FOUNDATION_FILES.map((filename) => [
        `assets/styles/${filename}`,
        fs.readFileSync(path.join(GRID_FOUNDATION_SOURCE, filename), "utf8")
    ]));
}

const STARTER_SITE = Object.freeze({ url: "", homePage: "home", notFoundPage: "not-found" });

const STARTER_FILES = {
    "AGENTS.md": `# Shorty project — entry point

Before changes, read [Shorty conventions](node_modules/shorty-cli/CONVENTIONS.md).
Use the project/shared scope; Core-maintenance-only rules do not apply here.
Follow its linked contracts and existing project documentation/configuration.
Project-specific decisions supplement these rules rather than duplicating them.

If the installed guide is missing, restore the pinned dependency with npm ci.
Do not substitute a local development repository or silently upgrade Shorty.
`,
    "layouts/base.tpl": `<!doctype html>
<html lang="de">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ page.title }}</title>
</head>
<body>
    <main>{% block content %}{% endblock %}</main>
</body>
</html>
`,
    "pages/home/home.tpl": `{% extends 'layouts/base.tpl' %}

{% block content %}
<h1>{{ page.title }}</h1>
<p>{{ page.description }}</p>
{% endblock %}
`,
    "data/pages/home/page.json": JSON.stringify({
        title: "Meine Website",
        description: "Dies ist die minimale Startseite deines Shorty-Projekts.",
    }, null, 2) + "\n",
    "pages/not-found/not-found.tpl": `{% extends 'layouts/base.tpl' %}

{% block content %}
<h1>{{ page.title }}</h1>
<p>{{ page.description }}</p>
<a href="{{ assetBase }}">{{ page.homeLabel }}</a>
{% endblock %}
`,
    "data/pages/not-found/page.json": JSON.stringify({
        title: "Seite nicht gefunden",
        description: "Die angeforderte Seite existiert nicht oder wurde verschoben.",
        homeLabel: "Zurück zur Startseite",
    }, null, 2) + "\n",
    ...readGridFoundationFiles()
};

module.exports = { GRID_FOUNDATION_FILES, readGridFoundationFiles, STARTER_SITE, STARTER_FILES };

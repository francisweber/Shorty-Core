const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const PREFIX = "assets/shorty-images/";
const DEFAULT_WIDTHS = [320, 640, 960, 1280, 1920];
const digest = (bytes) => crypto.createHash("sha256").update(bytes).digest("hex");

function safeBytes(file, roots) {
    const resolved = fs.realpathSync(file);
    if (resolved !== path.resolve(file) || !roots.some((root) => {
        const relative = path.relative(root, resolved);
        return relative !== "" && !relative.startsWith(`..${path.sep}`) && relative !== ".." && !path.isAbsolute(relative);
    })) throw new Error(`Unsicherer Bildpfad: ${file}`);
    const descriptor = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    try {
        const stat = fs.fstatSync(descriptor);
        if (!stat.isFile() || stat.size > 64 * 1024 * 1024) throw new Error(`Ungültige oder zu große Bilddatei: ${file}`);
        return fs.readFileSync(descriptor);
    } finally { fs.closeSync(descriptor); }
}

function runWorker(input) {
    const result = spawnSync(process.execPath, [__filename], {
        input: JSON.stringify(input), encoding: "utf8", maxBuffer: 16 * 1024 * 1024,
        timeout: 900_000, killSignal: "SIGKILL",
    });
    if (result.error || result.status !== 0) {
        throw new Error(`Bildverarbeitung fehlgeschlagen: ${result.error?.message || result.stderr.trim()}`);
    }
    return JSON.parse(result.stdout);
}

function createImageContext(project, registry) {
    if (project.config.images?.enabled !== true) return null;
    if (fs.existsSync(path.join(project.paths.assets.absolute, "shorty-images"))) {
        throw new Error(`${PREFIX} ist für generierte Bildvarianten reserviert.`);
    }
    const roots = [project.paths.assets.absolute, ...Object.values(registry).map((c) => path.join(c.directory, "assets"))]
        .filter((root) => fs.existsSync(root));
    const sources = [];
    function walk(directory, publicPath) {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
            const file = path.join(directory, entry.name);
            if (entry.isSymbolicLink()) throw new Error(`Symbolische Links sind in Bildquellen nicht zulässig: ${file}`);
            if (entry.isDirectory()) walk(file, `${publicPath}/${entry.name}`);
            else if (/\.(?:jpe?g|png|webp|svg|gif|avif)$/i.test(entry.name)) {
                if (!entry.isFile()) throw new Error(`Bildquelle ist keine reguläre Datei: ${file}`);
                sources.push({ file, publicPath: `${publicPath}/${entry.name}` });
            }
        }
    }
    for (const root of roots) {
        const owner = Object.entries(registry).find(([, c]) => path.join(c.directory, "assets") === root);
        walk(root, owner ? `assets/components/${owner[0]}/assets` : "assets");
    }
    const metadata = runWorker({ mode: "metadata", roots, sources });
    const widths = [...(project.config.images.widths || DEFAULT_WIDTHS)].sort((a, b) => a - b);
    const quality = project.config.images.quality ?? 80;
    for (const entry of Object.values(metadata.catalog)) {
        if (entry.unsupported || entry.format === "svg") continue;
        entry.variants = [...new Set(widths.map((w) => Math.min(w, entry.width)))].map((width) => ({
            width, path: `${PREFIX}${digest(`${entry.sha256}:${width}:${quality}:${metadata.encoder}`)}-${width}.webp`,
        }));
    }
    return { ...metadata, roots, quality, publishOriginals: project.config.images.publishOriginals !== false };
}

function requestedImages(context, outputs) {
    if (!context) return [];
    return [...new Set(outputs.flatMap((page) => page.imageSources || []))].sort().map((source) => {
        const entry = context.catalog[source];
        if (!entry || entry.unsupported) throw new Error(`Unzulässige Bildanforderung: ${source}`);
        return entry;
    });
}

function writeImageVariants(context, outputs, stage) {
    if (!context) return;
    const entries = requestedImages(context, outputs).filter((entry) => entry.format !== "svg");
    if (!context.publishOriginals) {
        const texts = outputs.map((page) => ({ file: page.route.filename, text: page.html }));
        function walk(directory) {
            for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
                const file = path.join(directory, entry.name);
                if (entry.isDirectory()) walk(file);
                else if (/\.(?:css|js)$/i.test(entry.name)) texts.push({ file: path.relative(stage, file), text: fs.readFileSync(file, "utf8") });
            }
        }
        walk(stage);
        for (const entry of entries) for (const { file, text } of texts) {
            const decoded = text.replaceAll("&amp;", "&").replaceAll("&quot;", '"').replaceAll("&#039;", "'");
            let raw = decoded.includes(entry.publicPath);
            for (const match of decoded.matchAll(/url\(\s*['"]?([^'"\s)]+)['"]?\s*\)/g)) {
                const target = match[1].startsWith("/") ? match[1].slice(1) : path.posix.normalize(path.posix.join(path.posix.dirname(file), match[1]));
                raw ||= target === entry.publicPath;
            }
            // Conservatively catch literal filenames used to assemble JavaScript URLs.
            if (file.endsWith(".js")) raw ||= decoded.includes(path.posix.basename(entry.publicPath));
            if (raw) throw new Error(`Originalbild wird noch direkt referenziert: ${entry.publicPath} in ${file}. publishOriginals aktivieren oder image() verwenden.`);
        }
    }
    runWorker({ mode: "encode", roots: context.roots, entries, quality: context.quality, stage });
}

// APNG can be decoded as a single PNG frame by a static decoder. Reject its
// animation control chunk explicitly instead of silently publishing that frame.
function animatedPng(bytes) {
    if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return false;
    for (let offset = 8; offset + 12 <= bytes.length;) {
        if (bytes.toString("ascii", offset + 4, offset + 8) === "acTL") return true;
        offset += 12 + bytes.readUInt32BE(offset);
    }
    return false;
}

async function worker(input) {
    const sharp = require("sharp");
    if (input.mode === "metadata") {
        const catalog = {};
        for (const { file, publicPath } of input.sources) {
            const bytes = safeBytes(file, input.roots);
            if (path.extname(file).toLowerCase() === ".svg") {
                catalog[publicPath] = { file, publicPath, format: "svg" };
                continue;
            }
            try {
                const meta = await sharp(bytes, { limitInputPixels: 64 * 1024 * 1024 }).metadata();
                const supported = ["jpeg", "png", "webp"].includes(meta.format) && (meta.pages || 1) === 1 && !animatedPng(bytes);
                const rotated = meta.orientation >= 5 && meta.orientation <= 8;
                catalog[publicPath] = {
                    file, publicPath, sha256: digest(bytes), format: meta.format,
                    width: rotated ? meta.height : meta.width, height: rotated ? meta.width : meta.height,
                    ...(supported ? {} : { unsupported: "Nur statische JPEG-, PNG- und WebP-Bilder werden optimiert." }),
                };
            } catch (error) { catalog[publicPath] = { file, publicPath, unsupported: error.message }; }
        }
        return { catalog, encoder: digest(JSON.stringify(Object.fromEntries(Object.entries(sharp.versions).sort()))) };
    }
    if (input.mode !== "encode") throw new Error("Unbekannte Bildoperation.");
    const jobs = new Map();
    for (const entry of input.entries) for (const variant of entry.variants) jobs.set(variant.path, { entry, variant });
    for (const { entry, variant } of jobs.values()) {
        const bytes = safeBytes(entry.file, input.roots);
        if (digest(bytes) !== entry.sha256) throw new Error(`Bildquelle wurde während des Builds verändert: ${entry.publicPath}`);
        if (!/^assets\/shorty-images\/[a-f0-9]{64}-\d+\.webp$/.test(variant.path)) throw new Error("Unsicherer Bildausgabepfad.");
        const target = path.join(input.stage, variant.path);
        const { data, info } = await sharp(bytes, { limitInputPixels: 64 * 1024 * 1024 })
            .rotate().toColourspace("srgb").resize({ width: variant.width, withoutEnlargement: true })
            .webp({ quality: input.quality, alphaQuality: 100, effort: 4 }).toBuffer({ resolveWithObject: true });
        if (info.width !== variant.width) throw new Error(`Unerwartete Bildbreite: ${entry.publicPath}`);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, data, { flag: "wx" });
    }
    return { files: jobs.size };
}

if (require.main === module) {
    worker(JSON.parse(fs.readFileSync(0, "utf8"))).then((result) => process.stdout.write(JSON.stringify(result)))
        .catch((error) => { console.error(error.message); process.exitCode = 1; });
}

module.exports = { createImageContext, requestedImages, writeImageVariants };

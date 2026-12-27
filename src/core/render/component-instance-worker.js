const fs = require("node:fs");
const path = require("node:path");
const readline = require("node:readline");
const Ajv2020 = require("ajv/dist/2020").default;
const { isValidComponentName } = require("../component/component-validator");

function createResolver({ projectRoot, dataRoot, pageId, components }) {
    const projectDirectory = fs.realpathSync(projectRoot);
    const dataDirectory = fs.realpathSync(dataRoot);
    const instanceDirectory = path.join(dataDirectory, "pages", pageId, "components");
    if (dataDirectory !== projectDirectory && !dataDirectory.startsWith(projectDirectory + path.sep)) {
        throw new Error("Datenverzeichnis liegt außerhalb des Projekts.");
    }

    const ajv = new Ajv2020({ allErrors: true, strict: true });
    const validators = new Map();
    const instances = new Map();

    function validate(componentId, data, context, location = "") {
        if (!validators.has(componentId)) {
            try {
                validators.set(componentId, ajv.compile(components[componentId].schema));
            } catch (error) {
                throw new Error(`Daten-Schema der Komponente '${componentId}' ist ungültig: ${error.message}`);
            }
        }
        const check = validators.get(componentId);
        if (!check(data)) {
            const details = check.errors.map(({ instancePath, message }) => `${instancePath || "/"}: ${message}`).join("; ");
            const error = new Error(`Daten für '${componentId}/${context}' sind ungültig${location ? ` (${location})` : ""}: ${details}`);
            const { instancePath, message } = check.errors[0];
            error.validation = { componentId, pointer: instancePath, message };
            if (location) {
                error.validation.instanceId = context;
                error.validation.file = path.relative(projectRoot, location).split(path.sep).join("/");
            }
            throw error;
        }
        return data;
    }

    return function resolve(request) {
        const { componentId, instanceId } = request;
        const direct = Object.hasOwn(request, "data");
        if (typeof componentId !== "string" || !isValidComponentName(componentId)
            || (!direct && (typeof instanceId !== "string" || !isValidComponentName(instanceId)))) {
            throw new Error("Ungültige Komponenten- oder Instanz-ID.");
        }
        if (!Object.hasOwn(components, componentId)) {
            throw new Error(`Unbekannter Komponententyp: ${componentId}`);
        }
        if (direct) {
            if (!request.data || typeof request.data !== "object" || Array.isArray(request.data)
                || typeof request.renderIdentity !== "string") {
                throw new Error("Direkte Komponentendaten benötigen ein Objekt und eine Renderidentität.");
            }
            return validate(componentId, request.data, request.renderIdentity);
        }

        const key = `${componentId}/${instanceId}`;
        if (instances.has(key)) return instances.get(key);

        const dataPath = path.join(instanceDirectory, `${instanceId}.json`);
        let data;
        try {
            const realPath = fs.realpathSync(dataPath);
            if (!realPath.startsWith(instanceDirectory + path.sep) || !fs.statSync(realPath).isFile()) {
                throw new Error("Instanzdatei liegt außerhalb des Seitenverzeichnisses oder ist keine reguläre Datei.");
            }
            data = JSON.parse(fs.readFileSync(realPath, "utf8"));
        } catch (error) {
            throw new Error(`Daten für Instanz '${instanceId}' kann nicht gelesen werden (${dataPath}, ${componentId}): ${error.message}`);
        }

        validate(componentId, data, instanceId, dataPath);
        instances.set(key, data);
        return data;
    };
}

const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
let resolve;
input.on("line", (line) => {
    try {
        const request = JSON.parse(line);
        if (!resolve) {
            resolve = createResolver(request);
            process.stdout.write('{"ready":true}\n');
        } else {
            process.stdout.write(JSON.stringify({ data: resolve(request) }) + "\n");
        }
    } catch (error) {
        process.stdout.write(JSON.stringify({ error: error.message, validation: error.validation }) + "\n");
    }
});

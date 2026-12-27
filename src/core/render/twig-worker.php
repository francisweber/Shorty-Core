<?php

declare(strict_types=1);

use Twig\Environment;
use Twig\Extension\ProfilerExtension;
use Twig\Loader\FilesystemLoader;
use Twig\Markup;
use Twig\Profiler\Profile;
use Twig\TwigFunction;

$shortyRoot = dirname(__DIR__, 3);
$runtimeAutoloadPath = $shortyRoot . '/docker/runtime/vendor/autoload.php';
$legacyAutoloadPath = $shortyRoot . '/vendor/autoload.php';
$autoloadPath = is_file($runtimeAutoloadPath) ? $runtimeAutoloadPath : $legacyAutoloadPath;
if (!is_file($autoloadPath)) {
    fwrite(STDERR, "Twig-Abhängigkeit fehlt. Sie wird beim Aufbau des Shorty-Docker-Images aus docker/runtime/composer.lock installiert.\n");
    exit(3);
}

require $autoloadPath;
require __DIR__ . '/seo-metadata.php';

final class ProjectTemplateLoader extends FilesystemLoader
{
    public function __construct(private readonly string $projectRoot)
    {
        parent::__construct($projectRoot);
    }

    protected function findTemplate(string $name, bool $throw = true)
    {
        $file = parent::findTemplate($name, $throw);
        if ($file !== null && !str_starts_with($file, $this->projectRoot . DIRECTORY_SEPARATOR)) {
            throw new RuntimeException("Twig-Template liegt außerhalb des Projekts: {$name}");
        }
        return $file;
    }
}

final class RenderGuard extends ProfilerExtension
{
    private int $depth = 0;

    public function enter(Profile $profile): void
    {
        // Twig embeds and finite recursive includes can re-enter the same source file.
        if (++$this->depth > 256) {
            throw new RuntimeException("Maximale Twig-Render-Tiefe erreicht (möglicher Template-Zyklus): {$profile->getTemplate()}");
        }
    }

    public function leave(Profile $profile): void
    {
        --$this->depth;
    }
}

final class ComponentInstanceWorker
{
    private const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;
    private const REQUEST_TIMEOUT_SECONDS = 30;
    private $process = null;
    private array $pipes = [];
    public ?array $validation = null;

    public function __construct(private readonly array $input)
    {
    }

    public function resolve(string $componentId, string|array $instance, ?string $renderIdentity = null): mixed
    {
        if ($this->process === null) {
            $this->process = proc_open(
                [$this->input['nodeBinary'], __DIR__ . '/component-instance-worker.js'],
                [0 => ['pipe', 'r'], 1 => ['pipe', 'w'], 2 => STDERR],
                $this->pipes
            );
            if (!is_resource($this->process)) {
                throw new RuntimeException('Komponenten-Worker konnte nicht gestartet werden.');
            }
            stream_set_blocking($this->pipes[0], false);
            stream_set_blocking($this->pipes[1], false);
            $reply = $this->exchange(array_intersect_key($this->input, array_flip([
                'projectRoot', 'dataRoot', 'pageId', 'components',
            ])));
            if (($reply['ready'] ?? null) !== true) {
                throw new RuntimeException('Komponenten-Worker konnte nicht initialisiert werden.');
            }
        }

        $request = ['componentId' => $componentId];
        if (is_string($instance)) {
            $request['instanceId'] = $instance;
        } else {
            // Twig maps are PHP arrays; preserve an empty map as a JSON object.
            $request['data'] = (object) $instance;
            $request['renderIdentity'] = $renderIdentity;
        }
        $reply = $this->exchange($request);
        if (!array_key_exists('data', $reply)) {
            throw new RuntimeException("Fehlende Worker-Antwort für '{$componentId}'.");
        }
        return $reply['data'];
    }

    private function exchange(array $message): array
    {
        $deadline = hrtime(true) + self::REQUEST_TIMEOUT_SECONDS * 1_000_000_000;
        $request = json_encode($message, JSON_THROW_ON_ERROR) . "\n";
        for ($offset = 0; $offset < strlen($request); $offset += $written) {
            $this->waitForPipe(0, $deadline);
            $written = @fwrite($this->pipes[0], substr($request, $offset, 8192));
            if ($written === false) {
                throw new RuntimeException('Anfrage an Komponenten-Worker fehlgeschlagen.');
            }
        }

        $response = '';
        do {
            $this->waitForPipe(1, $deadline);
            $chunk = fgets($this->pipes[1], 8192);
            if ($chunk === false) {
                throw new RuntimeException('Komponenten-Worker wurde ohne Antwort beendet.');
            }
            $response .= $chunk;
            if (strlen($response) > self::MAX_RESPONSE_BYTES) {
                throw new RuntimeException('Antwort des Komponenten-Workers ist zu groß.');
            }
        } while (!str_ends_with($chunk, "\n"));

        $reply = json_decode($response, true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($reply)) {
            throw new RuntimeException('Ungültige Antwort des Komponenten-Workers.');
        }
        if (isset($reply['error'])) {
            $this->validation = $reply['validation'] ?? null;
            throw new RuntimeException($reply['error']);
        }
        return $reply;
    }

    private function waitForPipe(int $pipe, int $deadline): void
    {
        $remaining = $deadline - hrtime(true);
        $read = $pipe === 1 ? [$this->pipes[1]] : [];
        $write = $pipe === 0 ? [$this->pipes[0]] : [];
        $except = [];
        if ($remaining <= 0 || stream_select(
            $read, $write, $except, intdiv($remaining, 1_000_000_000), intdiv($remaining % 1_000_000_000, 1000)
        ) !== 1) {
            throw new RuntimeException('Zeitüberschreitung oder Verbindungsfehler beim Komponenten-Worker.');
        }
    }

    public function close(): void
    {
        foreach ($this->pipes as $pipe) {
            fclose($pipe);
        }
        if (is_resource($this->process)) {
            // Give Node time to exit on EOF, including after a failed request.
            $deadline = hrtime(true) + 100_000_000;
            while (proc_get_status($this->process)['running']) {
                if (hrtime(true) >= $deadline) {
                    proc_terminate($this->process, 9);
                    break;
                }
                usleep(1000);
            }
            proc_close($this->process);
        }
    }
}

$instances = null;
$exitCode = 0;
try {
    $inputJson = stream_get_contents(STDIN);
    $input = json_decode($inputJson, true, 512, JSON_THROW_ON_ERROR);
    // Schema objects must stay JSON objects (not PHP's ambiguous empty arrays).
    $document = json_decode($inputJson, false, 512, JSON_THROW_ON_ERROR);
    foreach ($document->components as $id => $definition) {
        $input['components'][$id]['schema'] = $definition->schema;
    }
    $loader = new ProjectTemplateLoader($input['projectRoot']);
    $guard = new RenderGuard(new Profile());
    $instances = new ComponentInstanceWorker($input);
    $twig = new Environment($loader, [
        'autoescape' => 'html',
        'strict_variables' => true,
        'cache' => false,
    ]);
    $twig->addExtension($guard);

    $assetBase = $input['assetBase'] ?? '';
    $usedImages = [];
    $twig->addFunction(new TwigFunction('image', static function (mixed $source, mixed $sizes = null) use ($input, $assetBase, &$usedImages): array {
        if (!isset($input['images']['catalog'])) {
            throw new RuntimeException('image() benötigt images.enabled=true in shorty.config.json.');
        }
        if (!is_string($source) || $source === '' || str_starts_with($source, '//')) {
            throw new RuntimeException('image() erwartet einen lokalen Assetpfad.');
        }
        $key = str_starts_with($source, '/') ? substr($source, 1) : $source;
        $entry = $input['images']['catalog'][$key] ?? null;
        if ($entry === null || isset($entry['unsupported'])) {
            throw new RuntimeException('Bildquelle nicht verfügbar oder nicht unterstützt: ' . $source . (isset($entry['unsupported']) ? ': ' . $entry['unsupported'] : ''));
        }
        if ($entry['format'] === 'svg') {
            return ['src' => $assetBase === '' ? $source : $assetBase . $key,
                'srcset' => '', 'sizes' => '', 'width' => null, 'height' => null];
        }
        if (!is_string($sizes) || trim($sizes) === '' || strlen($sizes) > 2048 || preg_match('/[\x00-\x1f\x7f]/', $sizes)) {
            throw new RuntimeException('image() benötigt eine explizite sizes-Angabe aus dem Komponentenlayout.');
        }
        $usedImages[$key] = true;
        $variants = $entry['variants'];
        return ['src' => $assetBase . $variants[count($variants) - 1]['path'],
            'srcset' => implode(', ', array_map(static fn(array $v): string => $assetBase . $v['path'] . ' ' . $v['width'] . 'w', $variants)),
            'sizes' => $sizes, 'width' => $entry['width'], 'height' => $entry['height']];
    }));

    $preview = isset($input['previewSource']);
    $previewCount = 0;
    $activeComponents = [];
    $usedComponents = [];
    // Each invocation owns a separate child scope, even when a file instance is reused.
    $scopes = [['identity' => 'page:' . $input['pageId'], 'keys' => [], 'occurrences' => []]];
    $seoRendered = false;
    $twig->addFunction(new TwigFunction('shorty_seo', static function () use ($document, $preview, &$seoRendered, &$scopes): Markup|string {
        if ($seoRendered || count($scopes) !== 1 || $preview) {
            return '';
        }
        $html = renderSeoMetadata($document->page, $document->shared, $document->publicUrl, $document->deploymentBase);
        $seoRendered = true;
        return new Markup($html, 'UTF-8');
    }));
    $twig->addFunction(new TwigFunction('component', static function (mixed $componentId, mixed $instanceId, mixed $localKey = null) use (
        $twig, $input, $instances, $preview, &$previewCount, &$activeComponents, &$usedComponents, &$scopes
    ): Markup {
        $argumentCount = func_num_args();
        if ($argumentCount < 2 || $argumentCount > 3) {
            throw new RuntimeException('component() erwartet (Typ, Instanz-ID) oder (Typ, Datenobjekt, lokaler Schlüssel).');
        }
        $instance = $instanceId;
        if (!is_string($componentId) || !preg_match('/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/D', $componentId)
            || !array_key_exists($componentId, $input['components'])) {
            throw new RuntimeException('Unbekannter oder ungültiger Komponententyp.');
        }
        $direct = is_array($instance);
        $parent = count($scopes) - 1;
        if ($direct) {
            if ($argumentCount !== 3 || !is_string($localKey) || $localKey === ''
                || preg_match('/[\x00-\x1f\x7f]/', $localKey)
                || ($instance !== [] && array_is_list($instance))) {
                throw new RuntimeException('Direkte Komponentendaten benötigen ein Datenobjekt und einen nichtleeren lokalen String-Schlüssel.');
            }
            // Prefix keys so PHP cannot coerce numeric strings into integer identities.
            $slot = 'key:' . $localKey;
            if (isset($scopes[$parent]['keys'][$slot])) {
                throw new RuntimeException("Doppelter lokaler Komponentenschlüssel '{$localKey}' unter " . $scopes[$parent]['identity']);
            }
            $scopes[$parent]['keys'][$slot] = true;
            $segment = ['inline', $localKey];
            $cycleKey = null;
        } else {
            if ($argumentCount !== 2 || !is_string($instance)
                || !preg_match('/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/D', $instance)) {
                throw new RuntimeException('Dateibasierte Komponenten benötigen genau eine gültige String-Instanz-ID.');
            }
            $cycleKey = "{$componentId}/{$instance}";
            if (isset($activeComponents[$cycleKey])) {
                throw new RuntimeException("Zyklischer Komponentenaufruf: {$cycleKey}");
            }
            $occurrence = ($scopes[$parent]['occurrences'][$cycleKey] ?? 0) + 1;
            $scopes[$parent]['occurrences'][$cycleKey] = $occurrence;
            $segment = ['file', $componentId, $instance, $occurrence];
        }
        $identity = $scopes[$parent]['identity'] . '/' . json_encode($segment, JSON_THROW_ON_ERROR);
        try {
            $data = $instances->resolve($componentId, $instance, $identity);
        } catch (Throwable $error) {
            $context = $direct ? $identity : "{$componentId}/{$instance} [{$identity}]";
            throw new RuntimeException("Komponente '{$context}': {$error->getMessage()}", 0, $error);
        }
        if ($cycleKey !== null) $activeComponents[$cycleKey] = true;
        $scopes[] = ['identity' => $identity, 'keys' => [], 'occurrences' => []];
        try {
            $html = $twig->render($input['components'][$componentId]['template'], ['data' => $data]);
        } finally {
            array_pop($scopes);
            if ($cycleKey !== null) unset($activeComponents[$cycleKey]);
        }
        $usedComponents[$componentId] = true;
        if ($preview && count($scopes) === 1) {
            $number = ++$previewCount;
            $name = htmlspecialchars($input['components'][$componentId]['name'], ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
            $instanceLabel = htmlspecialchars($direct ? $identity : $instance, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
            $html = "<div id=\"shorty-preview-{$number}\" data-shorty-component=\"{$componentId}\""
                . " data-shorty-instance=\"{$instanceLabel}\" data-shorty-name=\"{$name}\">{$html}</div>";
        }
        return new Markup($html, $twig->getCharset());
    }));

    $template = $preview ? $twig->createTemplate($input['previewSource'], $input['template']) : $twig->load($input['template']);
    $html = $template->render(['page' => $input['page'], 'shared' => $input['shared'] ?? [], 'assetBase' => $assetBase]);
    fwrite(STDOUT, json_encode(
        array_merge(['html' => $html, 'componentIds' => array_keys($usedComponents)],
            isset($input['images']['catalog']) ? ['imageSources' => array_keys($usedImages)] : []),
        JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    ));
} catch (Throwable $error) {
    if ($input['report'] ?? false) {
        $context = $instances?->validation ?? [];
        if ($error instanceof Twig\Error\Error && $error->getTemplateLine() > 0) {
            $context['line'] = $error->getTemplateLine();
        }
        if ($error instanceof Twig\Error\SyntaxError) $context['syntax'] = true;
        fwrite(STDOUT, json_encode((object) $context, JSON_THROW_ON_ERROR));
    }
    fwrite(STDERR, $error->getMessage() . "\n");
    $exitCode = 1;
} finally {
    $instances?->close();
}
exit($exitCode);

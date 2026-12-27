<?php

declare(strict_types=1);

function seoObject(stdClass $source, string $key, string $field): stdClass
{
    if (!property_exists($source, $key)) {
        return new stdClass();
    }
    if (!$source->{$key} instanceof stdClass) {
        throw new RuntimeException("{$field} muss ein JSON-Objekt sein.");
    }
    return $source->{$key};
}

function seoText(array $sources, string $key): ?string
{
    foreach ($sources as $field => $source) {
        if (!property_exists($source, $key)) {
            continue;
        }
        $value = $source->{$key};
        if (!is_string($value) || preg_match('/\S/u', $value) !== 1) {
            throw new RuntimeException("{$field}.{$key} muss ein nicht leerer Text sein.");
        }
        return $value;
    }
    return null;
}

function seoImageUrl(string $url, string $base, string $field): string
{
    $error = "{$field} muss eine absolute HTTP(S)-URL oder ein gültiger deployment-relativer Assetpfad sein.";
    if ($url !== trim($url) || str_starts_with($url, '//') || preg_match('/[\x00-\x1f\x7f\\\\]/', $url)
        || preg_match('/%(?![0-9a-f]{2})/i', $url)) {
        throw new RuntimeException($error);
    }
    if (preg_match('/^[a-z][a-z0-9+.-]*:/i', $url)) {
        if (!preg_match('#^https?://#i', $url) || filter_var($url, FILTER_VALIDATE_URL) === false
            || parse_url($url, PHP_URL_USER) !== null) {
            throw new RuntimeException($error);
        }
        return $url;
    }
    if (strpbrk($url, '?#') !== false) {
        throw new RuntimeException($error);
    }
    $path = preg_replace('#^(?:\./|/)#', '', $url);
    $segments = array_map('rawurldecode', explode('/', $path));
    foreach ($segments as $segment) {
        if ($segment === '' || $segment === '.' || $segment === '..'
            || preg_match('#[/\\\\\x00-\x1f\x7f]#', $segment)) {
            throw new RuntimeException($error);
        }
    }
    return $base . implode('/', array_map('rawurlencode', $segments));
}

function seoSharingImage(stdClass $source, string $field, string $deploymentBase): array
{
    if (!$source->image instanceof stdClass) {
        throw new RuntimeException("{$field} muss ein JSON-Objekt sein.");
    }
    $image = $source->image;
    $url = seoText([$field => $image], 'url') ?? throw new RuntimeException("{$field}.url fehlt.");
    $alt = seoText([$field => $image], 'alt') ?? throw new RuntimeException("{$field}.alt fehlt.");
    foreach (['width', 'height'] as $dimension) {
        if (!is_int($image->{$dimension} ?? null) || $image->{$dimension} <= 0) {
            throw new RuntimeException("{$field}.{$dimension} muss eine positive Ganzzahl sein.");
        }
    }
    return [
        'og:image' => seoImageUrl($url, $deploymentBase, "{$field}.url"),
        'og:image:width' => $image->width,
        'og:image:height' => $image->height,
        'og:image:alt' => $alt,
    ];
}

function renderSeoMetadata(stdClass $page, stdClass $shared, ?string $publicUrl, string $deploymentBase): string
{
    $pageSeo = seoObject($page, 'seo', 'page.seo');
    $sharedSeo = seoObject($shared, 'seo', 'shared.seo');
    $sources = ['page.seo' => $pageSeo, 'page' => $page, 'shared.seo' => $sharedSeo];
    $title = seoText($sources, 'title');
    $description = seoText($sources, 'description');
    $escape = static fn(string|int $value): string => htmlspecialchars((string) $value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $tags = [];
    if ($title !== null) {
        $tags[] = '<title>' . $escape($title) . '</title>';
    }
    if ($description !== null) {
        $tags[] = '<meta name="description" content="' . $escape($description) . '">';
    }
    if ($publicUrl === null) {
        return implode("\n", $tags);
    }

    $openGraphSources = [
        'page.seo.openGraph' => seoObject($pageSeo, 'openGraph', 'page.seo.openGraph'),
        'shared.seo.openGraph' => seoObject($sharedSeo, 'openGraph', 'shared.seo.openGraph'),
    ];
    $openGraphTitle = seoText($openGraphSources, 'title') ?? $title;
    $openGraphDescription = seoText($openGraphSources, 'description') ?? $description;
    $image = [];
    foreach (['page.seo.image' => $pageSeo, 'shared.seo.image' => $sharedSeo] as $field => $source) {
        if (property_exists($source, 'image')) {
            $image = seoSharingImage($source, $field, $deploymentBase);
            break;
        }
    }

    $tags[] = '<link rel="canonical" href="' . $escape($publicUrl) . '">';
    if ($openGraphTitle !== null && $image !== []) {
        $graph = ['og:title' => $openGraphTitle, 'og:type' => 'website', 'og:url' => $publicUrl] + $image;
        if ($openGraphDescription !== null) {
            $graph['og:description'] = $openGraphDescription;
        }
        foreach ($graph as $property => $value) {
            $tags[] = '<meta property="' . $property . '" content="' . $escape($value) . '">';
        }
    }
    return implode("\n", $tags);
}

<?php

namespace App\Modules\Auth\Resources;

use Illuminate\Http\Request;

final class StringResponse
{
    public static function contentType(Request $request): string
    {
        // QUIRK-NEW: StringHttpMessageConverter.java:107-127 (7.0.5) preserves an
        // existing charset and omits a default charset for JSON, even for raw strings.
        $type = $request->getAcceptableContentTypes()[0] ?? 'text/plain';
        $media = strtolower(trim(explode(';', $type)[0]));
        if ($media === 'application/*+json') {
            return 'application/json';
        }
        if (str_contains($media, '*')) {
            $type = 'text/plain';
            $media = $type;
        }
        if (preg_match('/;\s*charset=/i', $type)) {
            return $type;
        }

        return $media === 'application/json' || str_ends_with($media, '+json') ? $type : $type.';charset=UTF-8';
    }

    public static function jsonContentType(Request $request): ?string
    {
        // QUIRK-NEW: AbstractMessageConverterMethodProcessor.java:243-313 (7.0.5)
        // negotiates DTO media by Accept, including application/*+json and charset.
        foreach ($request->getAcceptableContentTypes() ?: ['*/*'] as $type) {
            $media = strtolower(trim(explode(';', $type)[0]));
            if (in_array($media, ['*/*', 'application/*', 'application/json', 'application/*+json'], true) || str_ends_with($media, '+json')) {
                return str_contains($media, '*') ? preg_replace('/^[^;]+/', 'application/json', $type) : $type;
            }
        }

        return null;
    }
}

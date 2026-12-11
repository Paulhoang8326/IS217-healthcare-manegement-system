<?php

namespace App\Shared\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class JavaCors
{
    private const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'];

    public function handle(Request $request, Closure $next): Response
    {
        $origin = $request->headers->get('Origin');
        $preflight = $request->isMethod('OPTIONS') && $request->headers->has('Access-Control-Request-Method');
        $crossOrigin = $origin !== null && ! $this->sameOrigin($request, $origin);

        if ($crossOrigin) {
            $method = $preflight ? $request->headers->get('Access-Control-Request-Method') : $request->method();
            if (! in_array($method, self::METHODS, true)) {
                return $this->vary($this->corsResponse('Invalid CORS request', 403));
            }
        }

        // QUIRK-NEW: Spring checks CORS before authentication, echoes any allowed
        // origin with credentials, and returns 200 (not Laravel's 204) to preflight.
        $response = $crossOrigin && $preflight ? $this->corsResponse('', 200) : $next($request);
        $this->vary($response);
        if ($crossOrigin) {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            $response->headers->set('Access-Control-Allow-Credentials', 'true');
            if ($preflight) {
                $response->headers->set('Access-Control-Allow-Methods', implode(',', self::METHODS));
                $headers = $request->headers->get('Access-Control-Request-Headers');
                if ($headers !== null && trim($headers) !== '') {
                    $response->headers->set('Access-Control-Allow-Headers', implode(', ', array_map(trim(...), explode(',', $headers))));
                }
            }
        }

        return $response;
    }

    private function sameOrigin(Request $request, string $origin): bool
    {
        $parts = parse_url($origin);
        if ($parts === false || ! isset($parts['scheme'], $parts['host'])) {
            return false;
        }
        $port = $parts['port'] ?? ($parts['scheme'] === 'https' ? 443 : 80);

        return strcasecmp($parts['scheme'], $request->getScheme()) === 0
            && strcasecmp($parts['host'], $request->getHost()) === 0
            && $port === $request->getPort();
    }

    private function corsResponse(string $body, int $status): Response
    {
        // QUIRK-NEW: PHP otherwise sends its implicit text/html Content-Type,
        // while Spring's CORS processor sends no Content-Type on these paths.
        ini_set('default_mimetype', '');

        return new Response($body, $status);
    }

    private function vary(Response $response): Response
    {
        $response->setVary(array_values(array_unique([...$response->getVary(), 'Origin', 'Access-Control-Request-Method', 'Access-Control-Request-Headers'])));

        return $response;
    }
}

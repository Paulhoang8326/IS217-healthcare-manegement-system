<?php

namespace App\Modules\Auth\Middleware;

use App\Modules\Auth\Resources\StringResponse;
use App\Shared\Exceptions\ExceptionRenderer;
use Closure;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use RuntimeException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class JavaAuthResponse
{
    public function handle(Request $request, Closure $next): Response
    {
        try {
            $response = $next($request);
        } catch (Throwable $exception) {
            $response = app(ExceptionRenderer::class)($exception, $request);
            if ($response === null) {
                throw $exception;
            }
        }
        if ($response instanceof JsonResponse && $response->getStatusCode() < 400) {
            $type = StringResponse::jsonContentType($request);
            if ($type === null) {
                // QUIRK-NEW: AuthController.java:32-34,69-76 serializes DTO responses
                // after the transactional service returns; AbstractMessageConverterMethodProcessor.java:280-288,361-367
                // (7.0.5) rejects unsupported Accept after commit.
                $response = app(ExceptionRenderer::class)(new RuntimeException('No acceptable representation'), $request);
            } else {
                $response->headers->set('Content-Type', $type);
            }
        }
        // QUIRK-NEW: GlobalExceptionHandler.java:19-75 returns ResponseEntity<String>;
        // Spring negotiates these error bodies by Accept, including raw application/json strings.
        if (str_starts_with((string) $response->headers->get('Content-Type'), 'text/plain')) {
            $response->headers->set('Content-Type', StringResponse::contentType($request));
        }

        return $response;
    }
}

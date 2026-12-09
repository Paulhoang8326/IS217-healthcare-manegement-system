<?php

namespace App\Shared\Http\Middleware;

use Closure;
use Illuminate\Http\Middleware\HandleCors;
use Symfony\Component\HttpFoundation\Response;

class JavaCors extends HandleCors
{
    public function handle($request, Closure $next): Response
    {
        $response = parent::handle($request, $next);
        $headers = $response->headers;
        if (! $this->cors->isPreflightRequest($request) || $response->getStatusCode() !== Response::HTTP_NO_CONTENT
            || ! $headers->has('Access-Control-Allow-Origin')) {
            return $response;
        }

        $methods = explode(', ', $headers->get('Access-Control-Allow-Methods', ''));
        if (! in_array($request->headers->get('Access-Control-Request-Method'), $methods, true)) {
            return $response;
        }

        $headers->set('Access-Control-Allow-Methods', implode(',', $methods));
        $requested = preg_split('/\s*,\s*/', trim($headers->get('Access-Control-Allow-Headers', '')), -1, PREG_SPLIT_NO_EMPTY);
        if ($requested === [] || $requested === false) {
            $headers->remove('Access-Control-Allow-Headers');
        } else {
            $headers->set('Access-Control-Allow-Headers', implode(',', $requested));
        }

        // Prepare the empty response before changing status to avoid a default Content-Type on the wire.
        return $response->prepare($request)->setStatusCode(Response::HTTP_OK);
    }
}

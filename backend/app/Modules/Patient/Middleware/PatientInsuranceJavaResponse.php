<?php

namespace App\Modules\Patient\Middleware;

use App\Modules\Patient\Resources\PatientInsurancePreflightResponse;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

final class PatientInsuranceJavaResponse
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);
        if (! preg_match('~^/api/patient-insurances(?:/patient/[^/]+|/[^/]+)?$~D', $request->getPathInfo())) {
            return $response;
        }

        // Run outside global JWT/CORS so the module also adapts early 401 and preflight responses.
        foreach (array_keys($response->headers->all()) as $header) {
            if (str_starts_with($header, 'access-control-')) {
                $response->headers->remove($header);
            }
        }
        $response->setVary(['Origin', 'Access-Control-Request-Method', 'Access-Control-Request-Headers']);
        $origin = $request->headers->get('Origin');
        if ($origin !== null && $origin !== '') {
            $response->headers->set('Access-Control-Allow-Origin', $origin);
            $response->headers->set('Access-Control-Allow-Credentials', 'true');
            if ($request->isMethod('OPTIONS') && $request->headers->has('Access-Control-Request-Method')) {
                $response->headers->set('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,PATCH,OPTIONS');
                if ($request->headers->has('Access-Control-Request-Headers')) {
                    $headers = array_map('trim', explode(',', (string) $request->headers->get('Access-Control-Request-Headers')));
                    $response->headers->set('Access-Control-Allow-Headers', implode(', ', $headers));
                }
                $response->setStatusCode(200);
                $response->headers->remove('Content-Type');
                $response = new PatientInsurancePreflightResponse('', 200, $response->headers->all());
            }
        }

        if ($response->getStatusCode() === 401) {
            $response->setContent(mb_convert_encoding((string) $response->getContent(), 'ISO-8859-1', 'UTF-8'));
            $response->headers->set('Content-Type', 'text/plain;charset=ISO-8859-1');
        } elseif ($response->getStatusCode() >= 400 && ! str_contains((string) $response->headers->get('Content-Type'), 'application/json')) {
            $accept = $request->getAcceptableContentTypes();
            $response->headers->set('Content-Type', ($accept[0] ?? '') === 'application/json'
                ? 'application/json' : 'text/plain;charset=UTF-8');
        }

        return $response;
    }
}

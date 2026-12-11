<?php

namespace Tests\Shared;

use App\Shared\Http\Middleware\JavaCors;
use Illuminate\Http\Request;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Response;

class JavaCorsTest extends TestCase
{
    public function test_no_origin_and_same_origin_do_not_get_allow_origin(): void
    {
        foreach ([null, 'http://localhost'] as $origin) {
            $request = Request::create('http://localhost/api/appointments');
            if ($origin !== null) {
                $request->headers->set('Origin', $origin);
            }
            $response = (new JavaCors)->handle($request, fn () => new Response('Missing Authorization Bearer token', 401));
            $this->assertSame(401, $response->getStatusCode());
            $this->assertFalse($response->headers->has('Access-Control-Allow-Origin'));
            $this->assertSame(['Origin', 'Access-Control-Request-Method', 'Access-Control-Request-Headers'], $response->getVary());
        }
    }

    public function test_cross_origin_auth_error_echoes_origin_and_credentials(): void
    {
        $request = Request::create('http://localhost/api/appointments');
        $request->headers->set('Origin', 'https://example.test');
        $response = (new JavaCors)->handle($request, fn () => new Response('Missing Authorization Bearer token', 401));
        $this->assertSame(401, $response->getStatusCode());
        $this->assertSame('https://example.test', $response->headers->get('Access-Control-Allow-Origin'));
        $this->assertSame('true', $response->headers->get('Access-Control-Allow-Credentials'));
    }

    public function test_preflight_matches_spring_and_runs_before_authentication(): void
    {
        $request = Request::create('http://localhost/api/appointments', 'OPTIONS');
        $request->headers->add(['Origin' => 'https://example.test', 'Access-Control-Request-Method' => 'POST',
            'Access-Control-Request-Headers' => 'Authorization, X-Secret-Key, Content-Type']);
        $response = (new JavaCors)->handle($request, fn () => $this->fail('Preflight must not invoke authentication'));
        $this->assertSame(200, $response->getStatusCode());
        $this->assertSame('', $response->getContent());
        $this->assertSame('GET,POST,PUT,DELETE,PATCH,OPTIONS', $response->headers->get('Access-Control-Allow-Methods'));
        $this->assertSame('Authorization, X-Secret-Key, Content-Type', $response->headers->get('Access-Control-Allow-Headers'));
        $this->assertFalse($response->headers->has('Access-Control-Max-Age'));
        $this->assertFalse($response->headers->has('Content-Type'));
    }

    public function test_disallowed_preflight_is_rejected_before_authentication(): void
    {
        $request = Request::create('http://localhost/api/appointments', 'OPTIONS');
        $request->headers->add(['Origin' => 'https://example.test', 'Access-Control-Request-Method' => 'TRACE']);
        $response = (new JavaCors)->handle($request, fn () => $this->fail('Disallowed CORS must be rejected first'));
        $this->assertSame(403, $response->getStatusCode());
        $this->assertSame('Invalid CORS request', $response->getContent());
        $this->assertFalse($response->headers->has('Access-Control-Allow-Origin'));
    }
}

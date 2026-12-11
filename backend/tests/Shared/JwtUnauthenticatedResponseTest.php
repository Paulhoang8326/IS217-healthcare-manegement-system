<?php

namespace Tests\Shared;

use App\Shared\Http\Middleware\JwtFilter;
use Illuminate\Http\Request;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class JwtUnauthenticatedResponseTest extends TestCase
{
    #[DataProvider('messages')]
    public function test_unauthenticated_response_uses_servlet_charset_and_bytes(string $message, string $bytes): void
    {
        $request = Request::create('/api/doctors');
        $request->attributes->set('authError', $message);
        $response = app(JwtFilter::class)->unauthenticated($request);

        $this->assertSame(401, $response->getStatusCode());
        $this->assertSame('text/plain;charset=ISO-8859-1', $response->headers->get('Content-Type'));
        $this->assertSame($bytes, $response->getContent());
    }

    public static function messages(): iterable
    {
        yield 'ASCII' => ['Missing Authorization Bearer token', 'Missing Authorization Bearer token'];
        yield 'Latin-1' => ['Café', "Caf\xe9"];
        yield 'unmappable characters' => ['é€😀', "\xe9??"];
    }
}

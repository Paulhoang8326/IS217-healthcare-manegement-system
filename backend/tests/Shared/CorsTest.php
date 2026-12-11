<?php

namespace Tests\Shared;

use Tests\TestCase;

class CorsTest extends TestCase
{
    public function test_preflight_reproduces_the_empty_java_200_response(): void
    {
        $this->call('OPTIONS', '/api/doctor-schedules', [], [], [], [
            'HTTP_ORIGIN' => 'http://localhost:3000',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'GET',
        ])->assertOk()->assertContent('')
            ->assertHeader('Access-Control-Allow-Origin', 'http://localhost:3000')
            ->assertHeader('Access-Control-Allow-Credentials', 'true')
            ->assertHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,PATCH,OPTIONS')
            ->assertHeaderMissing('Content-Type')
            ->assertHeaderMissing('Access-Control-Allow-Headers')
            ->assertHeaderMissing('Access-Control-Max-Age');
    }

    public function test_preflight_echoes_requested_headers(): void
    {
        $this->call('OPTIONS', '/api/appointments', [], [], [], [
            'HTTP_ORIGIN' => 'http://localhost:3000',
            'HTTP_ACCESS_CONTROL_REQUEST_METHOD' => 'POST',
            'HTTP_ACCESS_CONTROL_REQUEST_HEADERS' => 'authorization, content-type',
        ])->assertOk()->assertHeader('Access-Control-Allow-Headers', 'authorization,content-type');
    }

    public function test_direct_api_requests_do_not_receive_an_allow_origin_header(): void
    {
        $this->getJson('/api/health')
            ->assertUnauthorized()
            ->assertHeaderMissing('Access-Control-Allow-Origin');
    }

    public function test_cross_origin_api_requests_echo_the_origin_and_allow_credentials(): void
    {
        $this->getJson('/api/health', ['Origin' => 'https://frontend.example.test'])
            ->assertUnauthorized()
            ->assertHeader('Access-Control-Allow-Origin', 'https://frontend.example.test')
            ->assertHeader('Access-Control-Allow-Credentials', 'true');
    }
}

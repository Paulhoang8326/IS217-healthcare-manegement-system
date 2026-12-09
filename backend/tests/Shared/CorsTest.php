<?php

namespace Tests\Shared;

use Tests\TestCase;

class CorsTest extends TestCase
{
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

<?php

use App\Modules\Auth\Services\GoogleIdTokenVerifier;
use GuzzleHttp\Client;
use GuzzleHttp\Handler\MockHandler;
use GuzzleHttp\HandlerStack;
use GuzzleHttp\Psr7\Response;
use Illuminate\Contracts\Http\Kernel;
use Illuminate\Http\Request;

require '/var/www/html/vendor/autoload.php';
$app = require '/var/www/html/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
if (! app()->environment('testing') || config('database.connections.mysql.database') !== 'healthcare_test') {
    throw new RuntimeException('Dedicated Auth contract MySQL database required');
}
// Match phpunit/CI setup; the example .env intentionally leaves this setting blank.
config(['app.maintenance.driver' => 'file', 'auth.java_oracle_schema' => 'AUTH_CONTRACT', 'mail.default' => 'smtp', 'mail.mailers.smtp' => [
    'transport' => 'smtp', 'scheme' => 'smtp', 'host' => env('MAIL_HOST'), 'port' => (int) env('MAIL_PORT'),
    'username' => null, 'password' => null, 'timeout' => 3, 'local_domain' => 'auth29.test',
]]);
// Only certificate HTTP is controlled; production google/apiclient Verify and its JWT/cache adapters run.
$handler = new MockHandler([new Response(200,
    ['Cache-Control' => 'public, max-age=3600'], file_get_contents('/contract-output/google-jwks.json'))]);
$app->bind(GoogleIdTokenVerifier::class, fn () => new GoogleIdTokenVerifier(
    new Client(['handler' => HandlerStack::create($handler)])));
$app->handleRequest(Request::capture());

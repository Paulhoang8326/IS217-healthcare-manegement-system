<?php

namespace App\Modules\Auth\Tests;

use App\Modules\Auth\Mail\AuthMail;
use App\Modules\Auth\Services\EmailService;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class EmailServiceTest extends TestCase
{
    #[DataProvider('origins')]
    public function test_verification_mail_uses_configured_backend_url(string $origin, string $expected): void
    {
        config(['app.url' => $origin, 'mail.from.address' => 'sender@example.test']);
        Mail::fake();
        app(EmailService::class)->sendVerificationEmail('patient@example.test', 'fixture-token');
        Mail::assertSent(AuthMail::class, function (AuthMail $mail) use ($expected): bool {
            $this->assertSame('Email verification', $mail->mailSubject);
            $this->assertStringContainsString('href="'.$expected.'/api/auth/register/verification-email?token=fixture-token&amp;redirect=login"', $mail->htmlBody);
            $this->assertStringContainsString('Please click the button below to verify your email: ', $mail->htmlBody);
            $this->assertStringContainsString('This link will expire in 24 hours.', $mail->htmlBody);
            $this->assertStringEndsWith("</div>\n", $mail->htmlBody);
            $this->assertSame($mail->htmlBody, $mail->render());

            return $mail->hasTo('patient@example.test') && $mail->hasFrom('sender@example.test');
        });
    }

    public static function origins(): iterable
    {
        yield 'localhost' => ['http://localhost:8000', 'http://localhost:8000'];
        yield 'trailing slash' => ['http://127.0.0.1:8000/', 'http://127.0.0.1:8000'];
        yield 'deployment host' => ['https://healthcare.example.test', 'https://healthcare.example.test'];
    }

    public function test_reset_link_uses_frontend_url(): void
    {
        config(['app.frontend_url' => 'https://ui.example.test/', 'mail.from.address' => 'sender@example.test']);
        Mail::fake();
        app(EmailService::class)->sendForgotPasswordEmail('patient@example.test', 'fixture-token');
        Mail::assertSent(AuthMail::class, fn (AuthMail $mail) => str_contains(
            $mail->htmlBody, 'href="https://ui.example.test/reset-password?token=fixture-token"'
        ));
    }

    public function test_brevo_sends_verification_and_reset_to_allowed_recipient_only(): void
    {
        config([
            'app.url' => 'https://backend.example.test',
            'app.frontend_url' => 'https://ui.example.test',
            'services.brevo.enabled' => true,
            'services.brevo.key' => 'test-key',
            'services.brevo.sender_email' => 'sender@example.test',
            'services.brevo.allowed_recipients' => 'patient@example.test',
        ]);
        Http::fake(['https://api.brevo.com/v3/smtp/email' => Http::response(['messageId' => 'mock-id'], 201)]);
        Http::preventStrayRequests();
        Mail::fake();

        $service = app(EmailService::class);
        $service->sendVerificationEmail('patient@example.test', 'fixture-token');
        $service->sendForgotPasswordEmail('patient@example.test', 'fixture-token');
        $service->sendForgotPasswordEmail('admin@gmail.com', 'fixture-token');

        Http::assertSentCount(2);
        Http::assertSent(fn (Request $request): bool => $request->hasHeader('api-key', 'test-key')
            && $request['sender']['email'] === 'sender@example.test'
            && $request['to'][0]['email'] === 'patient@example.test'
            && $request['subject'] === 'Email verification'
            && str_contains((string) $request['htmlContent'], 'https://backend.example.test/api/auth/register/verification-email?token=fixture-token'));
        Http::assertSent(fn (Request $request): bool => $request['subject'] === 'Forgot your password'
            && str_contains((string) $request['htmlContent'], 'https://ui.example.test/reset-password?token=fixture-token'));
        Mail::assertNothingSent();
    }

    public function test_brevo_failure_does_not_fall_back_to_smtp(): void
    {
        config([
            'services.brevo.enabled' => true,
            'services.brevo.key' => 'test-key',
            'services.brevo.sender_email' => 'sender@example.test',
            'services.brevo.allowed_recipients' => 'patient@example.test',
        ]);
        Http::fake(['https://api.brevo.com/v3/smtp/email' => Http::response([], 429)]);
        Http::preventStrayRequests();
        Mail::fake();

        app(EmailService::class)->sendForgotPasswordEmail('patient@example.test', 'fixture-token');

        Http::assertSentCount(1);
        Mail::assertNothingSent();
    }
}

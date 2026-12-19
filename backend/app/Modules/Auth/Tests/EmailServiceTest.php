<?php

namespace App\Modules\Auth\Tests;

use App\Modules\Auth\Mail\AuthMail;
use App\Modules\Auth\Services\EmailService;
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
}

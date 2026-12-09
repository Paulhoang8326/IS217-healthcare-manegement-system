<?php

namespace App\Modules\Auth\Tests;

use App\Modules\Auth\Mail\AuthMail;
use App\Modules\Auth\Services\EmailService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class EmailServiceTest extends TestCase
{
    #[DataProvider('origins')]
    public function test_verification_mail_keeps_java_url_rewriting_and_template(string $origin, string $expected): void
    {
        config(['mail.from.address' => 'sender@example.test']);
        Mail::fake();
        $this->app->instance('request', Request::create($origin.'/api/auth/register'));
        app(EmailService::class)->sendVerificationEmail('patient@example.test', 'fixture-token');
        Mail::assertSent(AuthMail::class, function (AuthMail $mail) use ($expected): bool {
            $this->assertSame('Email verification', $mail->mailSubject);
            $this->assertStringContainsString('href="'.$expected.'/api/auth/register/verification-email?token=fixture-token"', $mail->htmlBody);
            $this->assertStringContainsString('Please click the button below to verify your email: ', $mail->htmlBody);
            $this->assertStringContainsString('This link will expire in 24 hours.', $mail->htmlBody);
            $this->assertStringEndsWith("</div>\n", $mail->htmlBody);
            $this->assertSame($mail->htmlBody, $mail->render());

            return $mail->hasTo('patient@example.test') && $mail->hasFrom('sender@example.test');
        });
    }

    public static function origins(): iterable
    {
        yield 'localhost HTTP' => ['http://localhost:8000', 'http://161.35.109.58'];
        yield 'localhost HTTPS' => ['https://localhost:8443', 'http://161.35.109.58'];
        yield 'loopback HTTP' => ['http://127.0.0.1:8000', 'http://161.35.109.58'];
        yield 'loopback HTTPS stays unchanged' => ['https://127.0.0.1:8443', 'https://127.0.0.1:8443'];
        yield 'localhost without port stays unchanged' => ['http://localhost', 'http://localhost'];
        yield 'deployment host' => ['https://healthcare.example.test', 'https://healthcare.example.test'];
    }
}

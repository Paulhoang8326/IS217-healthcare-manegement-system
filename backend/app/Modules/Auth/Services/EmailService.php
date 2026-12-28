<?php

namespace App\Modules\Auth\Services;

use App\Modules\Auth\Mail\AuthMail;
use Exception;
use Illuminate\Contracts\Mail\Mailer;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;

class EmailService
{
    public function __construct(private Mailer $mailer) {}

    public function sendVerificationEmail(string $email, string $token): void
    {
        $this->sendEmail($email, $token, 'Email verification',
            rtrim(config('app.url'), '/').'/api/auth/register/verification-email',
            'Please click the button below to verify your email: ', ['redirect' => 'login']);
    }

    public function sendForgotPasswordEmail(string $email, string $token): void
    {
        $this->sendEmail($email, $token, 'Forgot your password',
            rtrim(config('app.frontend_url'), '/').'/reset-password',
            'Please click the button below to reset your password: ');
    }

    public function sendEmail(string $email, string $token, string $subject, string $path, string $message, array $query = []): void
    {
        try {
            $url = $path.'?'.http_build_query(['token' => $token] + $query, '', '&', PHP_QUERY_RFC3986);
            // QUIRK-NEW: EmailServiceImpl.java:63-73 says 24 hours regardless of configured token expiration.
            $html = sprintf(<<<'HTML'
<div style="font-family: Time New Roman, san-serif; max-width: 600px; margin: auto; padding: 20px; border-radius: 10px; background-color: #f9f9f9;">
    <h2 style="color: #333;">%s</h2>
    <p style="font-size: 16px; color: #555;">%s</p>
    <a href="%s" style="display: inline-block; padding: 10px 20px; background-color: #007bff; color: white; text-decoration: none; border-radius: 5px;">Click here</a>
    <p style="font-size: 14px; color: #999;">This link will expire in 24 hours.</p>
    <p style="font-size: 14px; color: #999;">If you did not request this email, please ignore it.</p>
    <p style="font-size: 14px; color: #999;">This is an automated email, please do not reply.</p>
</div>
HTML, $subject, $message, e($url))."\n";
            if (config('services.brevo.enabled')) {
                $this->sendViaBrevo($email, $subject, $html);

                return;
            }
            $this->mailer->to($email)->send(new AuthMail($subject, $html, (string) config('mail.from.address')));
        } catch (Exception $e) {
            // QUIRK-NEW: EmailServiceImpl.java:83 swallows mail failures instead of rolling back Auth.
            Log::error('Failed to send email.', ['exception' => $e::class]);
        }
    }

    public function isBlockedRecipient(string $email): bool
    {
        $address = $this->canonicalRecipient($email);
        $domain = substr($address, (int) strrpos($address, '@') + 1);
        if (! filter_var($email, FILTER_VALIDATE_EMAIL) || ! str_contains($domain, '.')) {
            return true;
        }

        foreach (['test', 'invalid', 'localhost', 'example', 'example.com', 'example.net', 'example.org'] as $reserved) {
            if ($domain === $reserved || str_ends_with($domain, '.'.$reserved)) {
                return true;
            }
        }

        // These six unverified Gmail aliases are deliberately seeded by init-demo.php.
        $blocked = ['admin@gmail.com', 'doctor@gmail.com', 'receptionist@gmail.com',
            'technician@gmail.com', 'pharmacist@gmail.com', 'accountant@gmail.com'];
        $extra = explode(',', (string) config('services.brevo.blocked_recipients'));

        return in_array($address, array_map($this->canonicalRecipient(...), array_merge($blocked, $extra)), true);
    }

    private function canonicalRecipient(string $email): string
    {
        $address = strtolower(trim($email));
        $at = strrpos($address, '@');
        if ($at === false) {
            return $address;
        }

        $domain = substr($address, $at + 1);
        if (in_array($domain, ['gmail.com', 'googlemail.com'], true)) {
            $local = explode('+', substr($address, 0, $at), 2)[0];

            return str_replace('.', '', $local).'@gmail.com';
        }

        return $address;
    }

    private function sendViaBrevo(string $email, string $subject, string $html): void
    {
        if ($this->isBlockedRecipient($email)) {
            Log::warning('Brevo email suppressed: demo or reserved recipient.');

            return;
        }

        // Public delivery is opt-in; keep the original allowlist as the safe default.
        $allowed = array_map('trim', explode(',', strtolower((string) config('services.brevo.allowed_recipients'))));
        if (! config('services.brevo.public_recipients') && ! in_array(strtolower(trim($email)), $allowed, true)) {
            Log::warning('Brevo email suppressed: recipient not in allowlist.');

            return;
        }

        $key = (string) config('services.brevo.key');
        $sender = (string) config('services.brevo.sender_email');
        if ($key === '' || $sender === '') {
            Log::error('Brevo email configuration incomplete.');

            return;
        }

        // Limit all delivery entry points (registration, resend and password reset).
        // Count attempts before the network call, including provider failures.
        $recipientKey = 'brevo:recipient:'.hash('sha256', $this->canonicalRecipient($email));
        if (RateLimiter::hit($recipientKey, 900) > 5 || RateLimiter::hit('brevo:daily', 86400) > 240) {
            Log::warning('Brevo email suppressed: delivery rate limit.');

            return;
        }

        $response = Http::withHeaders(['api-key' => $key])
            ->acceptJson()
            ->connectTimeout(5)
            ->timeout(10)
            ->post('https://api.brevo.com/v3/smtp/email', [
                'sender' => ['name' => 'HMS', 'email' => $sender],
                'to' => [['email' => $email]],
                'subject' => $subject,
                'htmlContent' => $html,
            ]);

        if (! $response->successful()) {
            Log::warning('Brevo rejected transactional email.', ['status' => $response->status()]);
        }
    }
}

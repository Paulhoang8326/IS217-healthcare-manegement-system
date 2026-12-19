<?php

namespace App\Modules\Auth\Services;

use App\Modules\Auth\Mail\AuthMail;
use Exception;
use Illuminate\Contracts\Mail\Mailer;
use Illuminate\Support\Facades\Log;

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
            Log::info("==================================================\nEMAILING SYSTEM FALLBACK LOG:\nSubject: ".$subject
                ."\nTo: ".$email."\nLink: ".$url."\n==================================================");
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
            $this->mailer->to($email)->send(new AuthMail($subject, $html, (string) config('mail.from.address')));
        } catch (Exception $e) {
            // QUIRK-NEW: EmailServiceImpl.java:83 swallows mail failures instead of rolling back Auth.
            Log::error('Failed to send email: '.$e->getMessage());
        }
    }
}

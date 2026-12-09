<?php

namespace App\Modules\Auth\Mail;

use Illuminate\Mail\Mailable;
use Symfony\Component\Mime\Email;

class AuthMail extends Mailable
{
    public function __construct(public string $mailSubject, public string $htmlBody, private string $fromAddress) {}

    public function build(): static
    {
        return $this->from($this->fromAddress)->subject($this->mailSubject)->html($this->htmlBody)
            ->withSymfonyMessage(function (Email $message): void {
                // QUIRK-NEW: EmailServiceImpl.java:63-73 sends one template LF;
                // Symfony's SMTP transport adds another, so compensate before send.
                $html = $message->getHtmlBody();
                if (is_string($html) && str_ends_with($html, "\n")) {
                    $message->html(substr($html, 0, -1));
                }
            });
    }
}

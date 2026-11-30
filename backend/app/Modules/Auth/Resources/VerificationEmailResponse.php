<?php

namespace App\Modules\Auth\Resources;

final class VerificationEmailResponse
{
    public static function toResponse(): string
    {
        // QUIRK-NEW: AuthController.java:44-66 keeps its hardcoded frontend link and literal HTML.
        return <<<'HTML'
<!DOCTYPE html><html><head><meta charset='utf-8'><title>Xác thực tài khoản thành công</title><style>body { font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; margin: 0; background-color: #f3f4f6; }.card { background: white; padding: 40px; border-radius: 16px; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.1); text-align: center; max-width: 450px; border-top: 5px solid #10B981; }h2 { color: #10B981; margin-top: 0; margin-bottom: 12px; font-size: 24px; }p { color: #4B5563; margin-bottom: 24px; font-size: 16px; line-height: 1.6; }.btn { display: inline-block; padding: 12px 28px; background: linear-gradient(135deg, #0D6EFD 0%, #0043A8 100%); color: white !important; text-decoration: none; border-radius: 8px; font-weight: 600; box-shadow: 0 4px 15px rgba(13, 110, 253, 0.2); transition: all 0.3s ease; }</style></head><body><div class='card'><h2>Xác thực thành công!</h2><p>Tài khoản của bạn đã được kích hoạt thành công. Giờ đây bạn đã có thể đăng nhập vào hệ thống The Clinical Curator.</p><a href='http://161.35.109.58/login' class='btn'>Đến trang Đăng nhập</a></div></body></html>
HTML;
    }
}

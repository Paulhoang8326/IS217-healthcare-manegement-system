<?php

use App\Modules\Auth\Controllers\AuthController;
use App\Modules\Auth\Middleware\JavaAuthResponse;
use Illuminate\Support\Facades\Route;

Route::prefix('auth')->middleware(JavaAuthResponse::class)->controller(AuthController::class)->group(function (): void {
    Route::post('/register', 'register');
    Route::post('/register/verification-email', 'verifyEmail');
    Route::post('/register/resend-verification-email', 'resendVerificationEmail')->middleware('throttle:6,1');
    Route::get('/register/verification-email', 'verifyEmailGet');
    Route::post('/login', 'login');
    Route::post('/google', 'loginWithGoogle');
    Route::post('/forgot-password', 'forgotPassword');
    Route::post('/reset-password', 'resetPassword');
    // isAuthenticated is enforced after FormRequest validation in AuthController, like Spring method security.
    Route::post('/change-password', 'changePassword');
});

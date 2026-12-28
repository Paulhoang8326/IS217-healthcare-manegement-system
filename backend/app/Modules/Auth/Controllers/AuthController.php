<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Requests\AuthRequest;
use App\Modules\Auth\Requests\ChangePasswordRequest;
use App\Modules\Auth\Requests\ForgotPasswordRequest;
use App\Modules\Auth\Requests\GoogleLoginRequest;
use App\Modules\Auth\Requests\RegisterRequest;
use App\Modules\Auth\Requests\ResendVerificationRequest;
use App\Modules\Auth\Requests\ResetPasswordRequest;
use App\Modules\Auth\Resources\StringResponse;
use App\Modules\Auth\Resources\VerificationEmailResponse;
use App\Modules\Auth\Services\AuthService;
use App\Shared\Auth\CurrentUser;
use App\Shared\Exceptions\AccessDeniedException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use InvalidArgumentException;
use Symfony\Component\HttpFoundation\Response;

class AuthController
{
    public function __construct(private AuthService $authService) {}

    public function register(RegisterRequest $request): JsonResponse
    {
        return response()->json($this->authService->register($request->validated()));
    }

    public function resendVerificationEmail(ResendVerificationRequest $request): JsonResponse
    {
        $ipKey = 'auth:resend-verification:'.hash('sha256', (string) $request->ip());
        if (RateLimiter::hit($ipKey, 60) > 6) {
            return response()->json(['message' => 'Too many requests. Please try again later.'], 429);
        }

        $this->authService->resendVerificationEmail($request->validated()['email']);

        // Do not reveal whether an address belongs to an existing or activated account.
        return response()->json(['message' => 'If the account is awaiting verification, please check your email.']);
    }

    public function verifyEmail(Request $request): Response
    {
        $this->authService->verifyEmail($this->requiredToken($request));

        return $this->stringResponse($request, 'Verify successfully.');
    }

    public function verifyEmailGet(Request $request): Response
    {
        $this->authService->verifyEmail($this->requiredToken($request));

        $loginUrl = rtrim(config('app.frontend_url'), '/').'/login';
        if ($request->query('redirect') === 'login') {
            return redirect()->away($loginUrl);
        }

        // Preserve the original HTML contract for existing verification links.
        $response = $this->stringResponse($request, VerificationEmailResponse::toResponse());
        $response->headers->set('Refresh', '0; url='.$loginUrl);

        return $response;
    }

    public function login(AuthRequest $request): JsonResponse
    {
        return response()->json($this->authService->login($request->validated()));
    }

    public function loginWithGoogle(GoogleLoginRequest $request): JsonResponse
    {
        return response()->json($this->authService->loginWithGoogle($request->validated()));
    }

    public function forgotPassword(ForgotPasswordRequest $request): Response
    {
        $this->authService->processForgotPassword($request->validated());

        return $this->stringResponse($request, 'Mail sent successfully. Please check your email.');
    }

    public function resetPassword(Request $request): Response
    {
        // Spring resolves the required query argument before deserializing @RequestBody.
        $token = $this->requiredToken($request);
        $body = app(ResetPasswordRequest::class);
        $this->authService->executeResetPassword($token, $body->validated());

        return $this->stringResponse($request, 'Password reset successfully.');
    }

    public function changePassword(ChangePasswordRequest $request): Response
    {
        // QUIRK-NEW: AuthController.java:94-99 validates the DTO before @PreAuthorize runs.
        $principal = CurrentUser::fromRequest($request);
        if ($principal === null) {
            // QUIRK-NEW: GlobalExceptionHandler.java:45-47 handles method-security denial as 403,
            // even when no bearer token authenticated this public /api/auth/** request.
            throw new AccessDeniedException;
        }
        $this->authService->changePassword($principal->email, $request->validated());

        return response()->noContent();
    }

    private function requiredToken(Request $request): string
    {
        // QUIRK-NEW: AuthController.java:38,44,87 uses @RequestParam String token;
        // Spring RequestParamMethodArgumentResolver.java:161-185 (7.0.5) resolves repeated values
        // and tries the literal token[] alias only when scalar token is absent.
        $parameters = [];
        $append = static function (string $key, string $value) use (&$parameters): void {
            $parameters[$key][] = $value;
        };
        foreach (explode('&', (string) $request->server->get('QUERY_STRING', '')) as $pair) {
            [$key, $value] = array_pad(explode('=', $pair, 2), 2, '');
            $append(urldecode($key), urldecode($value));
        }
        if ($request->isMethod('POST') && $request->getContentTypeFormat() === 'form') {
            $raw = (string) $request->getContent();
            if (str_starts_with((string) $request->header('Content-Type'), 'application/x-www-form-urlencoded') && $raw !== '') {
                foreach (explode('&', $raw) as $pair) {
                    [$key, $value] = array_pad(explode('=', $pair, 2), 2, '');
                    $append(urldecode($key), urldecode($value));
                }
            } elseif ($request->request->has('token')) {
                // QUIRK-NEW: RequestParamMethodArgumentResolver.java:179-185 (7.0.5)
                // accepts multipart token[]; PHP folds it into token and InputBag::get rejects arrays.
                // retain Spring's fallback semantics, including a scalar query token's priority.
                $value = $request->request->all()['token'];
                $key = is_array($value) ? 'token[]' : 'token';
                foreach ((array) $value as $element) {
                    $append($key, (string) $element);
                }
            }
        }
        // Spring falls back to the literal token[] request parameter when token is absent.
        $values = $parameters['token'] ?? $parameters['token[]'] ?? [];
        if ($values === []) {
            throw new InvalidArgumentException("Required request parameter 'token' for method parameter type String is not present");
        }

        return implode(',', $values);
    }

    private function stringResponse(Request $request, string $body): Response
    {
        // QUIRK-NEW: AuthController.java:38-46 returns ResponseEntity<String>;
        // StringHttpMessageConverter.java:107-127 (7.0.5) writes it raw even for JSON.
        return response($body, 200, ['Content-Type' => StringResponse::contentType($request)]);
    }
}

<?php

namespace App\Modules\Auth\Services;

use App\Models\Account;
use App\Models\Patient;
use App\Modules\Auth\Repositories\AccountRepository;
use App\Modules\Auth\Repositories\PatientRepository;
use App\Modules\Auth\Repositories\RoleRepository;
use App\Modules\Auth\Resources\AuthResponse;
use App\Modules\Auth\Resources\RegisterResponse;
use App\Shared\Auth\JwtServiceImpl;
use App\Shared\Exceptions\BusinessException;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Exception;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use RuntimeException;

class AuthService
{
    public function __construct(
        private AccountRepository $accountRepository,
        private RoleRepository $roleRepository,
        private PatientRepository $patientRepository,
        private PasswordEncoder $passwordEncoder,
        private EmailService $emailService,
        private JwtServiceImpl $jwtService,
        private GoogleIdTokenVerifier $googleIdTokenVerifier,
    ) {}

    public function register(array $request): array
    {
        return DB::transaction(function () use ($request) {
            if ($this->accountRepository->existsByEmail($request['email'])) {
                throw new DuplicateResourceException('Email already exists: '.$request['email']);
            }
            if (config('services.brevo.enabled') && $this->emailService->isBlockedRecipient($request['email'])) {
                throw new BusinessException('Email is reserved for demo or invalid');
            }
            $role = $this->roleRepository->findByRoleName('PATIENT')
                ?? throw new ResourceNotFoundException('Role PATIENT not found');
            $account = $this->accountRepository->save(new Account([
                'email' => $request['email'], 'password_hash' => $this->passwordEncoder->encode($request['password']),
                'role_id' => $role->role_id, 'is_active' => 0,
            ]));
            $this->patientRepository->save(new Patient(['account_id' => $account->account_id, 'full_name' => 'Chưa cập nhật']));
            $this->emailService->sendVerificationEmail($account->email, $this->jwtService->generateVerificationToken($account->email));

            return RegisterResponse::toResponse($request['email']);
        });
    }

    public function resendVerificationEmail(string $email): void
    {
        $account = $this->accountRepository->findByEmailAndIsActive($email, 0);
        if ($account === null || $account->role->role_name !== 'PATIENT') {
            return;
        }

        $this->emailService->sendVerificationEmail($account->email, $this->jwtService->generateVerificationToken($account->email));
    }

    public function verifyEmail(string $token): void
    {
        DB::transaction(function () use ($token) {
            $account = $this->findAccountFromToken($token);
            if ($account->is_active === 1) {
                throw new BusinessException('Account is already active');
            }
            $account->is_active = 1;
            $this->accountRepository->save($account);
        });
    }

    public function login(array $request): array
    {
        // QUIRK-NEW: AuthServiceImpl.java:120 is readOnly, unlike the other service methods.
        $account = $this->accountRepository->findByEmail($request['email'])
            ?? throw new BusinessException('Email or password is incorrect');
        if ($account->is_active !== 1) {
            throw new BusinessException('Account is not active');
        }
        if (! $this->passwordEncoder->matches($request['password'], $account->password_hash)) {
            throw new BusinessException('Email or password is incorrect');
        }

        return $this->authenticationResponse($account);
    }

    public function loginWithGoogle(array $request): array
    {
        return DB::transaction(function () use ($request) {
            try {
                $payload = $this->googleIdTokenVerifier->verify($request['idToken']);
            } catch (Exception $e) {
                throw new BusinessException('Không thể xác thực Google token: '.$e->getMessage());
            }
            if ($payload === null) {
                throw new BusinessException('Google token không hợp lệ hoặc đã hết hạn');
            }
            $googleId = $payload['sub'] ?? null;
            $email = $payload['email'] ?? null;
            $account = $this->accountRepository->findByGoogleId($googleId);
            $linkGoogle = false;
            if ($account === null) {
                $account = $this->accountRepository->findByEmail($email);
                if ($account !== null) {
                    $account->google_id = $googleId;
                    $linkGoogle = true;
                } else {
                    $role = $this->roleRepository->findByRoleName('PATIENT')
                        ?? throw new ResourceNotFoundException('Role PATIENT not found');
                    $account = $this->accountRepository->save(new Account([
                        'email' => $email, 'google_id' => $googleId, 'password_hash' => null,
                        'role_id' => $role->role_id, 'is_active' => 1,
                    ]));
                    $this->patientRepository->save(new Patient([
                        'account_id' => $account->account_id, 'full_name' => $this->googleProfileName($payload),
                    ]));
                }
            }
            if ($account->is_active !== 1) {
                // QUIRK-NEW: AuthServiceImpl.java:188-190 rejects inactive accounts; the earlier Google link rolls back.
                throw new BusinessException('Tài khoản chưa được kích hoạt');
            }
            if ($linkGoogle) {
                // QUIRK-NEW: AuthServiceImpl.java:164-167,188-190 saves a managed entity;
                // Hibernate flushes at commit, after the inactive check (contract long-id cases).
                $this->accountRepository->save($account);
            }

            return $this->authenticationResponse($account);
        });
    }

    public function processForgotPassword(array $request): void
    {
        DB::transaction(function () use ($request) {
            $email = $request['email'];
            if (! $this->accountRepository->existsByEmail($email)) {
                throw new ResourceNotFoundException('Email not found: '.($email ?? 'null'));
            }
            $this->emailService->sendForgotPasswordEmail($email, $this->jwtService->generateVerificationToken($email));
        });
    }

    public function executeResetPassword(string $token, array $request): void
    {
        DB::transaction(function () use ($token, $request) {
            $account = $this->findAccountFromToken($token);
            if ($request['newPassword'] !== $request['confirmNewPassword']) {
                throw new BusinessException('New passwords do not match');
            }
            if ($this->passwordEncoder->matches($request['newPassword'], $account->password_hash)) {
                throw new BusinessException('New password cannot be the same as the old password');
            }
            $account->password_hash = $this->passwordEncoder->encode($request['newPassword']);
            $this->accountRepository->save($account);
        });
    }

    public function changePassword(?string $email, array $request): void
    {
        DB::transaction(function () use ($email, $request) {
            $account = $this->accountRepository->findByEmailAndIsActive($email, 1)
                ?? throw new ResourceNotFoundException('Account not found: '.($email ?? 'null'));
            if (! $this->passwordEncoder->matches($request['oldPassword'], $account->password_hash)) {
                throw new BusinessException('Old password incorrect');
            }
            if ($request['newPassword'] !== $request['confirmNewPassword']) {
                throw new BusinessException('New passwords do not match');
            }
            if ($this->passwordEncoder->matches($request['newPassword'], $account->password_hash)) {
                throw new BusinessException('New password cannot be the same as the old password');
            }
            $account->password_hash = $this->passwordEncoder->encode($request['newPassword']);
            $this->accountRepository->save($account);
        });
    }

    private function findAccountFromToken(string $token): Account
    {
        // QUIRK-NEW: JwtServiceImpl.java:54-65 catches JwtException, but JJWT's empty-input
        // IllegalArgumentException escapes to GlobalExceptionHandler as a 500.
        if (preg_match('/\A[\x09-\x0D\x1C-\x20\x{1680}\x{2000}-\x{2006}\x{2008}-\x{200A}\x{2028}\x{2029}\x{205F}\x{3000}]*\z/u', $token)) {
            throw new InvalidArgumentException('CharSequence cannot be null or empty.');
        }
        if (! $this->jwtService->validateToken($token)) {
            throw new BusinessException('Invalid or expired token');
        }
        // QUIRK-NEW: AuthServiceImpl.java:104-116,211-226 does not distinguish access, verification or reset token purposes.
        $email = $this->jwtService->extractEmail($token);

        return $this->accountRepository->findByEmail($email)
            ?? throw new ResourceNotFoundException('Account not found: '.($email ?? 'null'));
    }

    private function authenticationResponse(Account $account): array
    {
        $role = $account->role->role_name;

        return AuthResponse::toResponse($this->jwtService->generateToken($account->account_id, $account->email, $role), $role);
    }

    private function googleProfileName(array $payload): string
    {
        if (! array_key_exists('name', $payload)) {
            return 'Chưa cập nhật';
        }
        $name = $payload['name'];
        if (is_string($name)) {
            return $name;
        }
        // QUIRK-NEW: AuthServiceImpl.java:183 casts name to String; JsonParser.java:721-883
        // (1.45.2) preserves explicit-null Object and other unknown JSON value types.
        $type = match (true) {
            $name === null => 'java.lang.Object',
            is_bool($name) => 'java.lang.Boolean',
            is_int($name), is_float($name) => 'java.math.BigDecimal',
            is_array($name) => 'java.util.ArrayList',
            default => 'com.google.api.client.util.ArrayMap',
        };
        $modules = $type === 'com.google.api.client.util.ArrayMap'
            ? $type." is in unnamed module of loader 'app'; java.lang.String is in module java.base of loader 'bootstrap'"
            : $type." and java.lang.String are in module java.base of loader 'bootstrap'";
        throw new RuntimeException('class '.$type.' cannot be cast to class java.lang.String ('.$modules.')');
    }
}

<?php

namespace App\Modules\Account\Tests;

use App\Models\Account;
use App\Models\Accountant;
use App\Models\Administrator;
use App\Models\Doctor;
use App\Models\Patient;
use App\Models\Pharmacist;
use App\Models\Receptionist;
use App\Models\Role;
use App\Models\Technician;
use App\Modules\Account\Repositories\PatientRepository;
use App\Modules\Account\Resources\AccountMapper;
use App\Modules\Account\Services\BcryptPasswordEncoder;
use App\Shared\Auth\JwtServiceImpl;
use Firebase\JWT\JWT;
use Illuminate\Database\MySqlConnection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\DB;
use PDO;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class AccountTest extends TestCase
{
    use RefreshDatabase;

    private static ?PDO $fixturePdo = null;

    private array $roles = [];

    private Account $admin;

    protected function setUp(): void
    {
        if (getenv('DB_CONNECTION') !== 'mysql' || getenv('DB_DATABASE') !== 'healthcare_test') {
            throw new RuntimeException('Account integration tests require healthcare_test on MySQL');
        }
        parent::setUp();
        self::$fixturePdo = DB::connection()->getPdo();
        config(['jwt.secret' => 'issue30-test-secret', 'jwt.access-token-expiration-ms' => 60000]);
        foreach (['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'PHARMACIST', 'TECHNICIAN', 'ACCOUNTANT', 'PATIENT', 'NURSE', 'OTHER'] as $name) {
            $this->roles[$name] = Role::create(['role_name' => $name])->role_id;
        }
        $this->admin = Account::create(['email' => 'admin@account.test', 'role_id' => $this->roles['ADMIN']]);
    }

    public static function tearDownAfterClass(): void
    {
        if (self::$fixturePdo !== null) {
            $connection = new MySqlConnection(self::$fixturePdo, 'healthcare_test');
            $connection->getSchemaBuilder()->dropAllTables();
            $connection->disconnect();
            self::$fixturePdo = null;
            RefreshDatabaseState::$migrated = false;
        }
        parent::tearDownAfterClass();
    }

    private function auth(?Account $account = null, ?string $role = null): array
    {
        $account ??= $this->admin;

        return ['Authorization' => 'Bearer '.app(JwtServiceImpl::class)->generateToken(
            $account->account_id, $account->email, $role ?? $account->role->role_name,
        )];
    }

    private function payload(string $role = 'DOCTOR', array $overrides = []): array
    {
        return $overrides + ['email' => strtolower($role).'@account.test', 'roleId' => $this->roles[$role], 'password' => 'Password1'];
    }

    public static function actorRoles(): array
    {
        return [
            'doctor' => ['DOCTOR', Doctor::class], 'receptionist' => ['RECEPTIONIST', Receptionist::class],
            'pharmacist' => ['PHARMACIST', Pharmacist::class], 'technician' => ['TECHNICIAN', Technician::class],
            'accountant' => ['ACCOUNTANT', Accountant::class], 'admin' => ['ADMIN', Administrator::class],
        ];
    }

    #[DataProvider('actorRoles')]
    public function test_create_role_profiles_and_complete_response_dto(string $role, string $model): void
    {
        $email = 'new-'.strtolower($role).'@account.test';
        $response = $this->postJson('/api/accounts', $this->payload($role, ['email' => $email, 'unknown' => 'ignored']), $this->auth());
        $response->assertCreated();
        $account = Account::where('email', $email)->firstOrFail();
        $actor = $model::where('account_id', $account->account_id)->firstOrFail();
        $this->assertSame($role === 'ADMIN' ? 'Quản trị viên' : 'Chưa cập nhật', $actor->full_name);
        $this->assertSame(1, $actor->is_active);
        $this->assertTrue(password_verify('Password1', $account->password_hash));
        $response->assertExactJson([
            'accountId' => $account->account_id, 'email' => $email,
            'roleId' => $this->roles[$role], 'roleName' => $role, 'isActive' => 1,
            'fullName' => 'Chưa cập nhật', 'actorId' => $role === 'ADMIN' ? null : $actor->getKey(),
        ]);
        if (in_array($role, ['DOCTOR', 'PHARMACIST'], true)) {
            $this->assertSame('PENDING-'.$account->account_id, $actor->license_num);
        }
        $this->getJson('/api/accounts/'.$account->account_id, $this->auth())->assertExactJson($response->json());
    }

    public function test_patient_and_unknown_roles_do_not_create_any_actor(): void
    {
        foreach (['PATIENT', 'OTHER'] as $role) {
            $response = $this->postJson('/api/accounts', $this->payload($role, ['fullName' => 'Name']), $this->auth());
            $response->assertCreated()->assertJsonPath('fullName', 'Chưa cập nhật')->assertJsonPath('actorId', null);
            foreach ([Doctor::class, Patient::class, Receptionist::class, Pharmacist::class, Technician::class, Accountant::class, Administrator::class] as $model) {
                $this->assertFalse($model::where('account_id', $response->json('accountId'))->exists());
            }
        }
    }

    public function test_custom_name_is_not_trimmed_and_lowercase_role_only_affects_creation(): void
    {
        $this->postJson('/api/accounts', $this->payload('DOCTOR', ['fullName' => '  Nguyễn A  ']), $this->auth())
            ->assertCreated()->assertJsonPath('fullName', '  Nguyễn A  ');
        $role = Role::findOrFail($this->roles['DOCTOR']);
        $role->update(['role_name' => 'doctor']);
        $response = $this->postJson('/api/accounts', $this->payload('DOCTOR', ['email' => 'lower@account.test', 'roleId' => $role->role_id, 'fullName' => 'Lower']), $this->auth());
        $response->assertCreated()->assertJsonPath('roleName', 'doctor')->assertJsonPath('fullName', 'Chưa cập nhật')->assertJsonPath('actorId', null);
        $this->assertDatabaseHas('doctor', ['account_id' => $response->json('accountId'), 'full_name' => 'Lower']);
    }

    public function test_null_and_missing_password_return_creation_password_error(): void
    {
        foreach ([[], ['password' => null]] as $fields) {
            $body = ['email' => 'null@account.test', 'roleId' => $this->roles['DOCTOR']] + $fields;
            $this->postJson('/api/accounts', $body, $this->auth())->assertStatus(500)
                ->assertContent('An unexpected error occurred: Password is required for new accounts');
        }
        $this->assertDatabaseCount('account', 1);
    }

    public static function invalidConstraints(): array
    {
        $password = 'Password must be at least 8 characters long, containing at least one uppercase letter and one number.';

        return [
            'missing email' => [['email' => null], ['email' => 'Email is required']],
            'empty email' => [['email' => ''], ['email' => 'Email is required']],
            'bad email' => [['email' => 'bad'], ['email' => 'Invalid email format']],
            'missing role' => [['roleId' => null], ['roleId' => 'Role ID is required']],
            'empty password' => [['password' => ''], ['password' => $password]],
            'blank password' => [['password' => '        '], ['password' => $password]],
            'short password' => [['password' => 'A1short'], ['password' => $password]],
            'no uppercase' => [['password' => 'password1'], ['password' => $password]],
            'no digit' => [['password' => 'Password'], ['password' => $password]],
            'newline' => [['password' => "Password1\n"], ['password' => $password]],
            'carriage return' => [['password' => "Password1\r"], ['password' => $password]],
            'next line' => [['password' => "Password1\u{85}"], ['password' => $password]],
            'line separator' => [['password' => "Password1\u{2028}"], ['password' => $password]],
            'paragraph separator' => [['password' => "Password1\u{2029}"], ['password' => $password]],
        ];
    }

    #[DataProvider('invalidConstraints')]
    public function test_create_and_update_validate_request_constraints(array $fields, array $errors): void
    {
        $body = $this->payload('DOCTOR', $fields);
        $this->postJson('/api/accounts', $body, $this->auth())->assertStatus(400)->assertExactJson($errors);
        $this->putJson('/api/accounts/'.$this->admin->account_id, $body, $this->auth())->assertStatus(400)->assertExactJson($errors);
    }

    public function test_wrong_body_shapes_and_types_use_shared_parse_error(): void
    {
        foreach (['', 'null', '[]', '{', '{"email":{},"roleId":1}', '{"email":"x@y.test","roleId":[]}',
            '{"email":"x@y.test","roleId":9223372036854775808}', '{"email":"x@y.test","password":{},"roleId":1}',
            '{"email":"x@y.test","fullName":[],"roleId":1}'] as $raw) {
            foreach (['POST' => '/api/accounts', 'PUT' => '/api/accounts/'.$this->admin->account_id] as $method => $path) {
                $this->call($method, $path, [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => $this->auth()['Authorization']], $raw)
                    ->assertStatus(400)->assertContent('Invalid request body. Please check JSON syntax and date format yyyy-MM-dd');
            }
        }
    }

    public function test_scalar_values_are_coerced_to_declared_types(): void
    {
        $this->postJson('/api/accounts', $this->payload('DOCTOR', ['roleId' => (string) $this->roles['DOCTOR'], 'fullName' => 123]), $this->auth())
            ->assertCreated()->assertJsonPath('fullName', '123');
    }

    public function test_error_precedence_duplicate_then_role_then_password(): void
    {
        $body = ['email' => $this->admin->email, 'roleId' => 999999];
        $this->postJson('/api/accounts', $body, $this->auth())->assertStatus(409)->assertContent('Email already exists: '.$this->admin->email);
        $body['email'] = 'missing-role@account.test';
        $this->postJson('/api/accounts', $body, $this->auth())->assertNotFound()->assertContent('Role not found: 999999');
        $this->assertDatabaseCount('account', 1);
    }

    #[DataProvider('actorRoles')]
    public function test_staff_name_persists_in_the_matching_profile_and_list(string $role, string $model): void
    {
        $payload = $this->payload($role, ['email' => 'staff@account.test', 'fullName' => 'Tên cũ']);
        $id = $this->postJson('/api/accounts', $payload, $this->auth())->assertCreated()->json('accountId');
        $profile = $model::where('account_id', $id)->firstOrFail();
        $hash = Account::findOrFail($id)->password_hash;
        unset($payload['password']);
        $payload['fullName'] = 'Đặng Thùy An';
        $this->putJson('/api/accounts/staff/'.$id, $payload, $this->auth())
            ->assertOk()->assertJsonPath('fullName', 'Đặng Thùy An')->assertJsonMissingPath('password_hash');
        $this->assertSame('Đặng Thùy An', $profile->fresh()->full_name);
        $this->assertSame($hash, Account::findOrFail($id)->password_hash);
        $this->getJson('/api/accounts/staff', $this->auth())->assertOk()
            ->assertJsonFragment(['accountId' => $id, 'fullName' => 'Đặng Thùy An', 'roleName' => $role]);
    }

    public function test_staff_updates_require_admin_and_exclude_patients_and_inactive_accounts(): void
    {
        $patient = Account::create(['email' => 'patient@account.test', 'role_id' => $this->roles['PATIENT']]);
        $inactive = Account::create(['email' => 'inactive@account.test', 'role_id' => $this->roles['DOCTOR'], 'is_active' => 0]);
        $payload = $this->payload('DOCTOR', ['fullName' => 'Doctor']);
        $this->getJson('/api/accounts/staff', $this->auth())->assertOk()->assertJsonCount(1);
        $this->getJson('/api/accounts/staff', $this->auth($patient))->assertForbidden();
        $this->putJson('/api/accounts/staff/'.$this->admin->account_id, $payload, $this->auth($patient))->assertForbidden();
        foreach ([$patient, $inactive] as $account) {
            $this->putJson('/api/accounts/staff/'.$account->account_id, $payload, $this->auth())->assertNotFound();
        }
    }

    public function test_staff_role_change_creates_missing_profile_and_rolls_back_invalid_update(): void
    {
        $account = Account::create(['email' => 'old@account.test', 'role_id' => $this->roles['TECHNICIAN']]);
        $url = '/api/accounts/staff/'.$account->account_id;
        $payload = $this->payload('DOCTOR', ['fullName' => 'New Doctor', 'isActive' => 1]);
        $this->putJson($url, ['fullName' => str_repeat('đ', 101)] + $payload, $this->auth())->assertBadRequest();
        $this->assertSame('old@account.test', $account->fresh()->email);
        $this->assertSame($this->roles['TECHNICIAN'], $account->fresh()->role_id);
        $this->putJson($url, $payload, $this->auth())->assertOk()->assertJsonPath('roleName', 'DOCTOR');
        $this->assertTrue(password_verify('Password1', $account->fresh()->password_hash));
        $this->assertDatabaseHas('doctor', ['account_id' => $account->account_id, 'full_name' => 'New Doctor',
            'license_num' => 'PENDING-'.$account->account_id]);
        $this->putJson($url, ['isActive' => 0] + $payload, $this->auth())->assertOk()->assertJsonPath('isActive', 0);
        $this->getJson('/api/accounts/staff', $this->auth())->assertJsonMissing(['accountId' => $account->account_id]);
    }

    public function test_update_only_changes_email_and_role_and_retains_old_actor(): void
    {
        $created = $this->postJson('/api/accounts', $this->payload('DOCTOR', ['fullName' => 'Original']), $this->auth())->assertCreated();
        $id = $created->json('accountId');
        $hash = Account::findOrFail($id)->password_hash;
        $this->putJson('/api/accounts/'.$id, $this->payload('PHARMACIST', ['email' => 'changed@account.test', 'password' => 'Changed9', 'fullName' => 'Changed']), $this->auth())
            ->assertOk()->assertJsonPath('email', 'changed@account.test')->assertJsonPath('roleName', 'PHARMACIST')->assertJsonPath('fullName', 'Chưa cập nhật')->assertJsonPath('actorId', null);
        $this->assertSame($hash, Account::findOrFail($id)->password_hash);
        $this->assertDatabaseHas('doctor', ['account_id' => $id, 'full_name' => 'Original', 'is_active' => 1]);
        $this->assertDatabaseCount('pharmacist', 0);
        $this->putJson('/api/accounts/'.$id, ['email' => 'changed@account.test', 'roleId' => $this->roles['PHARMACIST']], $this->auth())->assertOk();
    }

    public function test_update_duplicate_and_missing_role_roll_back(): void
    {
        $created = $this->postJson('/api/accounts', $this->payload(), $this->auth())->assertCreated();
        $id = $created->json('accountId');
        $this->putJson('/api/accounts/'.$id, $this->payload('DOCTOR', ['email' => $this->admin->email, 'roleId' => 999999]), $this->auth())
            ->assertStatus(409)->assertContent('Email already exists: '.$this->admin->email);
        $this->putJson('/api/accounts/'.$id, $this->payload('DOCTOR', ['email' => 'rollback@account.test', 'roleId' => 999999]), $this->auth())
            ->assertNotFound()->assertContent('Role not found: 999999');
        $this->assertSame($created->json('email'), Account::findOrFail($id)->email);
    }

    public function test_list_filters_active_and_maps_repeated_and_nested_sort(): void
    {
        Account::create(['email' => 'inactive@account.test', 'role_id' => $this->roles['PATIENT'], 'is_active' => 0]);
        Account::create(['email' => 'z@account.test', 'role_id' => $this->roles['PATIENT']]);
        $doctor = Account::create(['email' => 'b@account.test', 'role_id' => $this->roles['DOCTOR']]);
        $this->getJson('/api/accounts?size=1&sort=role.roleName,asc&sort=email,desc', $this->auth())
            ->assertOk()->assertJsonPath('totalElements', 3)->assertJsonPath('size', 1)->assertJsonPath('content.0.accountId', $this->admin->account_id)
            ->assertJsonPath('sort.sorted', true)->assertJsonPath('totalPages', 3);
        $this->getJson('/api/accounts?page=1&size=1&sort=email,asc', $this->auth())
            ->assertOk()->assertJsonPath('content.0.accountId', $doctor->account_id)->assertJsonPath('pageable.offset', 1);
        $this->getJson('/api/accounts', $this->auth())->assertOk()->assertJsonPath('size', 20)->assertJsonPath('number', 0)->assertJsonPath('sort.unsorted', true);
        $this->getJson('/api/accounts?page=99&size=1', $this->auth())->assertOk()->assertJsonCount(0, 'content')->assertJsonPath('totalElements', 3);
        foreach (['roleRoleName', 'role_roleName'] as $property) {
            $this->getJson('/api/accounts?size=1&sort='.$property.',asc&sort=email,desc', $this->auth())
                ->assertOk()->assertJsonPath('content.0.accountId', $this->admin->account_id);
        }
    }

    public function test_me_uses_principal_email_and_filters_active(): void
    {
        $this->getJson('/api/accounts/me', $this->auth())->assertOk()->assertJsonPath('accountId', $this->admin->account_id);
        $missing = app(JwtServiceImpl::class)->generateToken(999999, 'missing@account.test', 'PATIENT');
        $this->getJson('/api/accounts/me', ['Authorization' => 'Bearer '.$missing])->assertNotFound()->assertContent('Account not found: missing@account.test');
        $headers = $this->auth();
        $this->admin->update(['is_active' => 0]);
        $this->getJson('/api/accounts/me', $headers)->assertNotFound()->assertContent('Account not found: '.$this->admin->email);
    }

    public function test_missing_and_inactive_ids_for_detail_update_and_delete(): void
    {
        $inactive = Account::create(['email' => 'off@account.test', 'role_id' => $this->roles['DOCTOR'], 'is_active' => 0]);
        foreach ([999999, $inactive->account_id] as $id) {
            $this->getJson('/api/accounts/'.$id, $this->auth())->assertNotFound()->assertContent('Account not found: '.$id);
            $this->putJson('/api/accounts/'.$id, $this->payload(), $this->auth())->assertNotFound()->assertContent('Account not found: '.$id);
            $this->deleteJson('/api/accounts/'.$id, [], $this->auth())->assertNotFound()->assertContent('Account not found: '.$id);
        }
    }

    #[DataProvider('actorRoles')]
    public function test_delete_only_disables_doctor_and_patient(string $role, string $model): void
    {
        $created = $this->postJson('/api/accounts', $this->payload($role, ['email' => 'delete-'.strtolower($role).'@account.test']), $this->auth())->assertCreated();
        $id = $created->json('accountId');
        $patient = Patient::create(['account_id' => $id, 'full_name' => 'Patient']);
        $this->deleteJson('/api/accounts/'.$id, [], $this->auth())->assertNoContent()->assertContent('');
        $this->assertSame(0, Account::findOrFail($id)->is_active);
        $this->assertSame(0, $patient->fresh()->is_active);
        $this->assertSame($role === 'DOCTOR' ? 0 : 1, $model::where('account_id', $id)->firstOrFail()->is_active);
        $this->getJson('/api/accounts/'.$id, $this->auth())->assertNotFound();
        $this->getJson('/api/accounts', $this->auth())->assertJsonPath('totalElements', 1);
    }

    public static function oversizedProfileNames(): array
    {
        $names = [];
        foreach (['DOCTOR', 'RECEPTIONIST', 'PHARMACIST', 'TECHNICIAN', 'ACCOUNTANT', 'ADMIN'] as $role) {
            foreach (['ASCII' => str_repeat('x', 201), 'Vietnamese' => str_repeat('đ', 101), 'emoji' => str_repeat('😀', 51)] as $kind => $name) {
                $names[$role.' '.$kind] = [$role, $name];
            }
        }

        return $names;
    }

    #[DataProvider('oversizedProfileNames')]
    public function test_create_actor_database_failure_rolls_back_account(string $role, string $fullName): void
    {
        // Oversized names must fail atomically with the standard storage error.
        $this->postJson('/api/accounts', $this->payload($role, ['email' => 'oversize@account.test', 'fullName' => $fullName]), $this->auth())->assertStatus(400)
            ->assertContent('Request violates database constraints. Please check unique fields, enum values and data types');
        $this->assertDatabaseCount('account', 1);
        foreach (['doctor', 'receptionist', 'pharmacist', 'technician', 'accountant', 'administrator'] as $table) {
            $this->assertDatabaseCount($table, 0);
        }
    }

    public function test_profile_name_byte_boundary_and_ignored_names_are_preserved(): void
    {
        foreach (['DOCTOR', 'RECEPTIONIST', 'PHARMACIST', 'TECHNICIAN', 'ACCOUNTANT', 'ADMIN'] as $role) {
            $response = $this->postJson('/api/accounts', $this->payload($role,
                ['email' => 'boundary-'.$role.'@account.test', 'fullName' => str_repeat('đ', 100)]), $this->auth())->assertCreated();
            $this->putJson('/api/accounts/'.$response->json('accountId'), $this->payload($role,
                ['email' => $response->json('email'), 'fullName' => str_repeat('đ', 101)]), $this->auth())->assertOk();
        }
        foreach (['PATIENT', 'OTHER'] as $role) {
            $this->postJson('/api/accounts', $this->payload($role, ['fullName' => str_repeat('😀', 100)]), $this->auth())
                ->assertCreated()->assertJsonPath('actorId', null)->assertJsonPath('fullName', 'Chưa cập nhật');
        }
    }

    public function test_update_mapping_failure_rolls_back_saved_account(): void
    {
        $this->mock(AccountMapper::class, function ($mock): void {
            $mock->shouldReceive('updateEntityFromRequest')->andReturnUsing(function (array $request, Account $account): void {
                $account->email = $request['email'];
            });
            $mock->shouldReceive('toResponse')->andThrow(new RuntimeException('mapping failed'));
        });
        $this->putJson('/api/accounts/'.$this->admin->account_id, $this->payload('ADMIN', ['email' => 'rollback@account.test']), $this->auth())->assertStatus(500);
        $this->assertSame('admin@account.test', $this->admin->fresh()->email);
    }

    public function test_delete_failure_rolls_back_account_and_doctor(): void
    {
        $created = $this->postJson('/api/accounts', $this->payload(), $this->auth())->assertCreated();
        $id = $created->json('accountId');
        Patient::create(['account_id' => $id, 'full_name' => 'Patient']);
        $this->mock(PatientRepository::class, fn ($mock) => $mock->makePartial()->shouldReceive('save')->andThrow(new RuntimeException('save failed')));
        $this->deleteJson('/api/accounts/'.$id, [], $this->auth())->assertStatus(500);
        $this->assertSame(1, Account::findOrFail($id)->is_active);
        $this->assertSame(1, Doctor::where('account_id', $id)->firstOrFail()->is_active);
    }

    public function test_authentication_and_role_matrix_covers_every_endpoint(): void
    {
        $endpoints = [['GET', '/api/accounts'], ['GET', '/api/accounts/'.$this->admin->account_id],
            ['POST', '/api/accounts'], ['PUT', '/api/accounts/'.$this->admin->account_id],
            ['DELETE', '/api/accounts/'.$this->admin->account_id], ['GET', '/api/accounts/me']];
        foreach ($endpoints as [$method, $path]) {
            $this->json($method, $path, $this->payload())->assertUnauthorized();
        }
        foreach (array_keys($this->roles) as $role) {
            $account = Account::create(['email' => strtolower($role).'-caller@account.test', 'role_id' => $this->roles[$role]]);
            foreach ($endpoints as $index => [$method, $path]) {
                if ($index === 5 || $role === 'ADMIN' || ($index === 0 && $role === 'RECEPTIONIST')) {
                    if ($method === 'GET') {
                        $this->json($method, $path, [], $this->auth($account))->assertOk();
                    }

                    continue;
                }
                $this->json($method, $path, $this->payload(), $this->auth($account))->assertForbidden()
                    ->assertContent('You do not have permission to perform this action');
            }
        }
    }

    public function test_encoder_rejects_bytes_over_72_only_on_create(): void
    {
        $hash = $this->admin->password_hash;
        foreach (['Abcdefg1'.str_repeat('x', 65), 'Abcdefg1'.str_repeat('đ', 33)] as $password) {
            $this->postJson('/api/accounts', $this->payload('PATIENT', ['password' => $password]), $this->auth())
                ->assertStatus(500)->assertContent('An unexpected error occurred: password cannot be more than 72 bytes');
            $this->putJson('/api/accounts/'.$this->admin->account_id,
                $this->payload('ADMIN', ['email' => $this->admin->email, 'password' => $password]), $this->auth())->assertOk();
        }
        $this->assertDatabaseCount('account', 1);
        $this->assertSame($hash, $this->admin->fresh()->password_hash);
        $this->postJson('/api/accounts', $this->payload('PATIENT', ['password' => 'Abcdefg1'.str_repeat('x', 64)]), $this->auth())->assertCreated();
    }

    public function test_nul_password_persists_expected_bcrypt_hash(): void
    {
        $this->app->instance(BcryptPasswordEncoder::class, new class extends BcryptPasswordEncoder
        {
            protected function randomSalt(): string
            {
                return 'abcdefghijklmnop';
            }
        });
        $created = $this->postJson('/api/accounts', $this->payload('PATIENT', ['password' => "Abcdefg1\0x"]), $this->auth())->assertCreated();
        $this->assertSame('$2a$10$WUHhXETkX0fnYkrqZU3ta.1/.sHy/LScowZu1re73EuAOodabhfuq',
            Account::findOrFail($created->json('accountId'))->password_hash);
    }

    public function test_pattern_still_allows_vertical_tab_and_form_feed(): void
    {
        foreach (["\x0b", "\x0c"] as $index => $separator) {
            $this->postJson('/api/accounts', $this->payload('PATIENT',
                ['email' => 'separator-'.$index.'@account.test', 'password' => 'Abcdefg1'.$separator]), $this->auth())->assertCreated();
        }
    }

    public function test_nullable_sort_preserves_order_in_both_directions_and_pages(): void
    {
        $other = Account::create(['email' => 'nonnull@account.test', 'role_id' => $this->roles['PATIENT'],
            'password_hash' => 'stored-hash', 'google_id' => 'google-value']);
        Role::whereKey($this->roles['PATIENT'])->update(['description' => 'Patient']);
        foreach (['passwordHash', 'googleId', 'role.description', 'roleDescription'] as $property) {
            foreach (['asc' => [$other->account_id, $this->admin->account_id], 'desc' => [$this->admin->account_id, $other->account_id]] as $direction => $expected) {
                foreach (['', ',ignorecase'] as $ignoreCase) {
                    $query = '?size=1&sort='.$property.','.$direction.$ignoreCase.'&sort=email,asc';
                    $this->getJson('/api/accounts'.$query, $this->auth())->assertOk()->assertJsonPath('content.0.accountId', $expected[0]);
                    $this->getJson('/api/accounts'.$query.'&page=1', $this->auth())->assertOk()->assertJsonPath('content.0.accountId', $expected[1]);
                }
            }
        }
    }

    public function test_offset_enforces_pagination_boundary(): void
    {
        foreach (['page=107374182&size=20', 'page=2147483647&size=1'] as $query) {
            $this->getJson('/api/accounts?'.$query, $this->auth())->assertOk()->assertJsonCount(0, 'content');
        }
        foreach (['page=107374183&size=20', 'page=2147483647&size=20'] as $query) {
            $this->getJson('/api/accounts?'.$query, $this->auth())->assertStatus(500)
                ->assertContent('An unexpected error occurred: Page offset cannot exceed 2147483647');
        }
    }

    public function test_me_accepts_authenticated_principal_with_null_email(): void
    {
        $token = JWT::encode(['accountId' => 999999, 'roleName' => 'PATIENT', 'exp' => time() + 60],
            hash('sha256', config('jwt.secret'), true), 'HS256');
        $this->getJson('/api/accounts/me', ['Authorization' => 'Bearer '.$token])
            ->assertNotFound()->assertContent('Account not found: null');
    }
}

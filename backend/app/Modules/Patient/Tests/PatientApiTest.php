<?php

namespace App\Modules\Patient\Tests;

use App\Models\Account;
use App\Models\Patient;
use App\Models\Role;
use App\Shared\Auth\JwtServiceImpl;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class PatientApiTest extends TestCase
{
    use RefreshDatabase;

    private const PARSE = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    protected function setUp(): void
    {
        if (getenv('DB_CONNECTION') !== 'mysql' || getenv('DB_DATABASE') !== 'healthcare_test') {
            throw new RuntimeException('Patient tests require the dedicated healthcare_test MySQL database');
        }
        parent::setUp();
        config(['jwt.secret' => 'patient-test-secret', 'jwt.access-token-expiration-ms' => 3600000]);
    }

    private function account(string $role = 'PATIENT', int $active = 1): Account
    {
        return Account::create([
            'email' => 'patient-'.Account::count().'@patient37.test',
            'role_id' => Role::firstOrCreate(['role_name' => $role])->role_id,
            'is_active' => $active,
        ]);
    }

    private function auth(Account $account): array
    {
        return ['Authorization' => 'Bearer '.app(JwtServiceImpl::class)->generateToken(
            $account->account_id, $account->email, $account->role->role_name,
        )];
    }

    private function patient(array $attributes = []): Patient
    {
        return Patient::create($attributes + ['full_name' => 'Nguyễn An']);
    }

    public static function roleMatrix(): iterable
    {
        $roles = ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'TECHNICIAN', 'PATIENT', 'ACCOUNTANT', 'NURSE', 'none', 'invalid'];
        foreach ([
            ['GET', '', ['ADMIN', 'RECEPTIONIST'], 200],
            ['GET', '/{id}', ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PHARMACIST', 'TECHNICIAN'], 200],
            ['GET', '/me', ['ADMIN', 'PATIENT'], 200],
            ['PUT', '/me', ['ADMIN', 'PATIENT'], 200],
            ['POST', '', ['ADMIN', 'RECEPTIONIST'], 201],
            ['PUT', '/{id}', ['ADMIN', 'RECEPTIONIST'], 200],
            ['DELETE', '/{id}', ['ADMIN', 'RECEPTIONIST'], 204],
            ['GET', '/search?query=CT37-ID', ['ADMIN', 'RECEPTIONIST'], 200],
        ] as [$method, $path, $allowed, $success]) {
            foreach ($roles as $role) {
                $status = in_array($role, ['none', 'invalid'], true) ? 401 : (in_array($role, $allowed, true) ? $success : 403);
                yield "$method $path $role" => [$method, $path, $role, $status];
            }
        }
    }

    #[DataProvider('roleMatrix')]
    public function test_role_matrix(string $method, string $path, string $role, int $status): void
    {
        $actor = $this->account(in_array($role, ['none', 'invalid'], true) ? 'PATIENT' : $role);
        $patient = $this->patient(['account_id' => $actor->account_id, 'identity_num' => 'CT37-ID']);
        $headers = match ($role) {
            'none' => [],
            'invalid' => ['Authorization' => 'Bearer invalid'],
            default => $this->auth($actor),
        };
        $response = $this->json($method, '/api/patients'.str_replace('{id}', (string) $patient->patient_id, $path), ['fullName' => 'Updated'], $headers);
        $response->assertStatus($status);
        if ($status === 204) {
            $response->assertNoContent();
        } elseif (in_array($status, [200, 201], true)) {
            $response->assertHeader('Content-Type', 'application/json');
        } elseif ($status === 403) {
            $response->assertContent('You do not have permission to perform this action');
        }
    }

    public function test_list_filters_patient_only_and_maps_full_dto(): void
    {
        $account = $this->account('PATIENT', 0);
        $patient = $this->patient(['account_id' => $account->account_id, 'gender' => 'FEMALE', 'date_of_birth' => '1980-02-03', 'phone' => '0901', 'address' => 'Hồ Chí Minh', 'identity_num' => '001', 'medical_history' => 'Tiền sử', 'allergy' => 'Dị ứng']);
        $this->patient(['is_active' => 0]);
        $response = $this->getJson('/api/patients', $this->auth($this->account('ADMIN')))->assertOk();
        $response->assertJsonPath('totalElements', 1)->assertJsonPath('size', 20)->assertJsonPath('number', 0)
            ->assertJsonPath('content', [[
                'patientId' => $patient->patient_id, 'accountId' => $account->account_id, 'email' => $account->email,
                'fullName' => 'Nguyễn An', 'gender' => 'FEMALE', 'dateOfBirth' => '1980-02-03', 'phone' => '0901', 'address' => 'Hồ Chí Minh',
                'identityNum' => '001', 'medicalHistory' => 'Tiền sử', 'allergy' => 'Dị ứng', 'isActive' => 1,
            ]]);
    }

    public function test_pagination_and_repeated_sort_use_sql_and_oracle_null_order(): void
    {
        $headers = $this->auth($this->account('ADMIN'));
        $a = $this->patient(['full_name' => 'a', 'phone' => null]);
        $b = $this->patient(['full_name' => 'B', 'phone' => '1']);
        $c = $this->patient(['full_name' => 'b', 'phone' => '2']);
        $this->patient(['is_active' => 0]);
        $this->getJson('/api/patients?size=1&page=1&sort=fullName,asc,ignorecase&sort=patientId,desc', $headers)
            ->assertOk()->assertJsonPath('content.0.patientId', $c->patient_id)->assertJsonPath('totalElements', 3)->assertJsonPath('totalPages', 3);
        $this->getJson('/api/patients?sort=phone,desc', $headers)->assertOk()->assertJsonPath('content.0.patientId', $a->patient_id);
        $this->getJson('/api/patients?sort=phone,asc', $headers)->assertOk()->assertJsonPath('content.0.patientId', $b->patient_id);
        $this->getJson('/api/patients?page=100&size=2', $headers)->assertOk()->assertJsonCount(0, 'content')->assertJsonPath('totalElements', 3);
        foreach (['medicalHistory,asc', 'medicalHistory,desc', 'MedicalHistory,asc,ignorecase', 'missing,asc'] as $sort) {
            $this->getJson('/api/patients?sort='.$sort, $headers)->assertStatus(500);
        }
    }

    public function test_missing_and_inactive_details_updates_deletes_are_404(): void
    {
        $headers = $this->auth($this->account('ADMIN'));
        $inactive = $this->patient(['is_active' => 0]);
        foreach ([$inactive->patient_id, 999999] as $id) {
            foreach (['GET', 'PUT', 'DELETE'] as $method) {
                $this->json($method, '/api/patients/'.$id, ['fullName' => 'Updated'], $headers)->assertNotFound()->assertContent('Không tìm thấy bệnh nhân với id: '.$id);
            }
        }
    }

    public function test_walk_in_and_linked_create_preserve_nulls_and_ignore_unknown_fields(): void
    {
        $headers = $this->auth($this->account('RECEPTIONIST'));
        $response = $this->postJson('/api/patients', ['fullName' => ' Walk-in ', 'isActive' => 0, 'unknown' => true], $headers)->assertCreated();
        $response->assertJsonPath('accountId', null)->assertJsonPath('email', null)->assertJsonPath('isActive', 1)->assertJsonPath('fullName', ' Walk-in ');
        $this->assertCount(12, $response->json());
        $account = $this->account('DOCTOR');
        $this->postJson('/api/patients', ['fullName' => 'Linked', 'accountId' => $account->account_id, 'gender' => 'female', 'dateOfBirth' => '1980-02-03'], $headers)
            ->assertCreated()->assertJsonPath('accountId', $account->account_id)->assertJsonPath('email', $account->email)->assertJsonPath('gender', 'FEMALE')->assertJsonPath('dateOfBirth', '1980-02-03');
    }

    public function test_create_checks_in_java_order_and_rolls_back(): void
    {
        $headers = $this->auth($this->account('ADMIN'));
        $account = $this->account();
        $this->patient(['account_id' => $account->account_id, 'identity_num' => 'DUP', 'is_active' => 0]);
        $inactive = $this->account('PATIENT', 0);
        foreach ([
            [['accountId' => 999999], 404, 'Không tìm thấy tài khoản với id: 999999'],
            [['accountId' => $inactive->account_id, 'identityNum' => 'DUP'], 404, 'Tài khoản không hoạt động với id: '.$inactive->account_id],
            [['accountId' => $account->account_id, 'identityNum' => 'DUP'], 409, 'Tài khoản đã được liên kết với bệnh nhân khác'],
            [['identityNum' => 'DUP'], 409, 'Số CCCD đã tồn tại: DUP'],
        ] as [$body, $status, $message]) {
            $this->postJson('/api/patients', $body + ['fullName' => 'Rejected'], $headers)->assertStatus($status)->assertContent($message);
            $this->assertDatabaseCount('patient', 1);
        }
    }

    public function test_me_updates_inactive_by_email_preserves_nulls_and_account(): void
    {
        $account = $this->account();
        $other = $this->account();
        $patient = $this->patient(['account_id' => $account->account_id, 'phone' => 'old', 'is_active' => 0]);
        $headers = $this->auth($account);
        $this->getJson('/api/patients/me', $headers)->assertOk()->assertJsonPath('isActive', 0);
        $this->putJson('/api/patients/me', ['fullName' => 'New', 'phone' => null, 'accountId' => $other->account_id, 'isActive' => 1], $headers)
            ->assertOk()->assertJsonPath('patientId', $patient->patient_id)->assertJsonPath('phone', 'old')->assertJsonPath('accountId', $account->account_id)->assertJsonPath('isActive', 0);
        $this->assertDatabaseHas('patient', ['patient_id' => $patient->patient_id, 'is_active' => 0, 'account_id' => $account->account_id]);
    }

    public function test_update_and_update_me_have_distinct_duplicate_messages_and_blank_checks(): void
    {
        $account = $this->account();
        $patient = $this->patient(['account_id' => $account->account_id, 'phone' => 'old']);
        $this->patient(['identity_num' => 'DUP', 'is_active' => 0]);
        $this->patient(['identity_num' => '   ']);
        $admin = $this->auth($this->account('ADMIN'));
        $this->putJson('/api/patients/'.$patient->patient_id, ['fullName' => 'Rejected', 'identityNum' => 'DUP'], $admin)->assertConflict()->assertContent('Số CCCD đã tồn tại: DUP');
        $this->putJson('/api/patients/me', ['fullName' => 'Rejected', 'identityNum' => 'DUP'], $this->auth($account))->assertConflict()->assertContent('Identity number already exists: DUP');
        $this->putJson('/api/patients/'.$patient->patient_id, ['fullName' => 'Rejected', 'identityNum' => '   '], $admin)->assertConflict()->assertContent('Số CCCD đã tồn tại:    ');
        $this->putJson('/api/patients/me', ['fullName' => 'Rejected', 'identityNum' => '   '], $this->auth($account))->assertStatus(400);
        $this->assertDatabaseHas('patient', ['patient_id' => $patient->patient_id, 'full_name' => 'Nguyễn An', 'phone' => 'old']);
    }

    public function test_update_keeps_null_fields_and_clears_empty_strings_without_relinking(): void
    {
        $account = $this->account();
        $patient = $this->patient(['account_id' => $account->account_id, 'phone' => 'old', 'address' => 'old address']);
        $headers = $this->auth($this->account('ADMIN'));
        $this->putJson('/api/patients/'.$patient->patient_id, ['fullName' => 'Updated', 'phone' => null, 'accountId' => 999999, 'address' => ''], $headers)
            ->assertOk()->assertJsonPath('phone', 'old')->assertJsonPath('accountId', $account->account_id)->assertJsonPath('address', '');
        $this->getJson('/api/patients/'.$patient->patient_id, $headers)->assertOk()->assertJsonPath('address', null);
    }

    public function test_delete_only_deactivates_patient_and_returns_empty_204(): void
    {
        $account = $this->account();
        $patient = $this->patient(['account_id' => $account->account_id]);
        $headers = $this->auth($this->account('ADMIN'));
        $this->deleteJson('/api/patients/'.$patient->patient_id, [], $headers)->assertNoContent();
        $this->assertDatabaseHas('patient', ['patient_id' => $patient->patient_id, 'is_active' => 0]);
        $this->assertDatabaseHas('account', ['account_id' => $account->account_id, 'is_active' => 1]);
        $this->deleteJson('/api/patients/'.$patient->patient_id, [], $headers)->assertNotFound();
    }

    public function test_search_exact_trim_active_and_non_unique_result(): void
    {
        $headers = $this->auth($this->account('ADMIN'));
        $patient = $this->patient(['identity_num' => '  AbC  ', 'phone' => ' 0901 ']);
        $this->patient(['identity_num' => 'OFF', 'phone' => '0902', 'is_active' => 0]);
        foreach (['AbC', ' 0901 ', ' AbC '] as $query) {
            $this->getJson('/api/patients/search?'.http_build_query(['query' => $query]), $headers)->assertOk()->assertJsonPath('patientId', $patient->patient_id);
        }
        foreach (['abc', 'Ab', 'Nguyễn An', 'OFF', '0902', '', '   ', "\tAbC\t"] as $query) {
            $this->getJson('/api/patients/search?'.http_build_query(['query' => $query]), $headers)->assertNotFound()->assertContent('Không tìm thấy bệnh nhân với: '.$query);
        }
        $this->patient(['phone' => '0901']);
        $this->getJson('/api/patients/search?query=0901', $headers)->assertStatus(500)->assertContent('An unexpected error occurred: Query did not return a unique result: 2 results were returned');
        $this->getJson('/api/patients/search', $headers)->assertStatus(500)->assertContent("An unexpected error occurred: Required request parameter 'query' for method parameter type String is not present");
    }

    public function test_body_validation_parsing_and_parameter_order_for_all_write_dtos(): void
    {
        $account = $this->account();
        $patient = $this->patient(['account_id' => $account->account_id]);
        $admin = $this->auth($this->account('ADMIN'));
        foreach ([['POST', '/api/patients', $admin], ['PUT', '/api/patients/'.$patient->patient_id, $admin], ['PUT', '/api/patients/me', $this->auth($account)]] as [$method, $path, $headers]) {
            foreach ([[], ['fullName' => null], ['fullName' => '   ']] as $body) {
                $this->call($method, $path, [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => $headers['Authorization']], json_encode((object) $body, JSON_THROW_ON_ERROR))
                    ->assertStatus(400)->assertExactJson(['fullName' => 'Họ tên không được để trống']);
            }
            $this->json($method, $path, ['fullName' => 'Valid', 'gender' => 'INVALID'], $headers)->assertStatus(400)->assertExactJson(['gender' => 'Giới tính chỉ được là MALE, FEMALE hoặc OTHER']);
            $this->json($method, $path, ['fullName' => 'Valid', 'dateOfBirth' => '2099-01-01'], $headers)->assertStatus(400)->assertExactJson(['dateOfBirth' => 'Ngày sinh không được lớn hơn hiện tại']);
            foreach (['{', '', 'null', '[]', '{"fullName":{}}', '{"fullName":"Valid","dateOfBirth":"2026-02-30"}', '{"fullName":"Valid","accountId":[]}'] as $raw) {
                $this->call($method, $path, [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => $headers['Authorization']], $raw)->assertStatus(400)->assertContent(self::PARSE);
            }
        }
        $this->call('PUT', '/api/patients/invalid', [], [], [], ['CONTENT_TYPE' => 'application/json', 'HTTP_AUTHORIZATION' => $admin['Authorization']], '{')->assertStatus(500);
    }

    public function test_data_too_long_is_500_and_rolls_back_all_patient_writes(): void
    {
        $account = $this->account();
        $patient = $this->patient(['account_id' => $account->account_id]);
        $admin = $this->auth($this->account('ADMIN'));
        foreach ([['POST', '/api/patients', $admin], ['PUT', '/api/patients/'.$patient->patient_id, $admin], ['PUT', '/api/patients/me', $this->auth($account)]] as [$method, $path, $headers]) {
            $response = $this->json($method, $path, ['fullName' => str_repeat('X', 201)], $headers)->assertStatus(500);
            $this->assertStringStartsWith('An unexpected error occurred: ', $response->getContent());
            $this->assertDatabaseCount('patient', 1);
            $this->assertDatabaseHas('patient', ['patient_id' => $patient->patient_id, 'full_name' => 'Nguyễn An']);
        }
    }
}

<?php

namespace App\Modules\Patient\Tests;

use App\Models\Patient;
use App\Models\PatientInsurance;
use App\Modules\Patient\Repositories\PatientInsuranceRepository;
use App\Modules\Patient\Services\PatientInsuranceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class PatientInsuranceTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const BASE = '/api/patient-insurances';

    private const PARSE = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private const CONSTRAINT = 'Request violates database constraints. Please check unique fields, enum values and data types';

    private function payload(array $overrides = []): array
    {
        return $overrides + ['patientId' => $this->patient->patient_id, 'insuranceNum' => 'INS-38',
            'coveragePercent' => 80.5, 'expiryDate' => '2020-01-02'];
    }

    private function insurance(array $overrides = []): PatientInsurance
    {
        return PatientInsurance::create($overrides + ['patient_id' => $this->patient->patient_id,
            'insurance_num' => 'EXISTING-38', 'coverage_percent' => '70.00',
            'expiry_date' => '2020-01-02', 'status' => 'SUSPENDED']);
    }

    public function test_authentication_and_all_seven_roles_on_four_endpoints(): void
    {
        $id = $this->insurance()->patient_insurance_id;
        foreach (['GET', 'POST', 'PUT', 'DELETE'] as $method) {
            $url = match ($method) {
                'GET' => self::BASE.'/patient/'.$this->patient->patient_id,
                'POST' => self::BASE,
                default => self::BASE.'/'.$id,
            };
            $this->json($method, $url, $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
            $this->json($method, $url, $this->payload(), ['Authorization' => 'Bearer invalid.token.value'])
                ->assertUnauthorized()->assertContent('Invalid or expired token');
        }
        foreach (['ADMIN', 'RECEPTIONIST', 'ACCOUNTANT', 'DOCTOR', 'PATIENT', 'TECHNICIAN', 'PHARMACIST'] as $role) {
            $record = $this->insurance(['insurance_num' => 'AUTH-'.$role]);
            $id = $record->patient_insurance_id;
            $headers = $this->auth($role);
            $get = $this->getJson(self::BASE.'/patient/'.$this->patient->patient_id, $headers);
            $post = $this->postJson(self::BASE, $this->payload(['insuranceNum' => 'NEW-'.$role, 'status' => 'EXPIRED']), $headers);
            $put = $this->putJson(self::BASE.'/'.$id, $this->payload(['insuranceNum' => 'UPDATED-'.$role, 'status' => 'SUSPENDED']), $headers);
            $delete = $this->deleteJson(self::BASE.'/'.$id, [], $headers);
            foreach ([[$get, in_array($role, ['ADMIN', 'RECEPTIONIST', 'ACCOUNTANT'], true), 200],
                [$post, in_array($role, ['ADMIN', 'RECEPTIONIST'], true), 201],
                [$put, in_array($role, ['ADMIN', 'RECEPTIONIST'], true), 200],
                [$delete, $role === 'ADMIN', 204]] as [$response, $allowed, $status]) {
                $response->assertStatus($allowed ? $status : 403);
                if (! $allowed) {
                    $response->assertContent('You do not have permission to perform this action');
                }
            }
        }
    }

    public function test_crud_response_empty_list_inactive_patient_and_hard_delete(): void
    {
        $headers = $this->auth('RECEPTIONIST');
        $url = self::BASE.'/patient/'.$this->patient->patient_id;
        $this->getJson($url, $headers)->assertOk()->assertExactJson([]);
        $created = $this->postJson(self::BASE, $this->payload(['extra' => 'ignored']), $headers)->assertCreated()->json();
        $id = $created['patientInsuranceId'];
        $this->assertSame(['patientInsuranceId', 'patientId', 'fullName', 'insuranceNum', 'status', 'expiryDate', 'coveragePercent'], array_keys($created));
        $this->assertSame(['patientInsuranceId' => $id, 'patientId' => $this->patient->patient_id,
            'fullName' => 'Patient One', 'insuranceNum' => 'INS-38', 'status' => 'ACTIVE',
            'expiryDate' => '2020-01-02', 'coveragePercent' => 80.5], $created);
        $this->patient->update(['is_active' => 0]);
        $this->insurance(['status' => 'EXPIRED']);
        $this->insurance(['insurance_num' => 'OTHER-PATIENT', 'patient_id' => Patient::create(['full_name' => 'Other'])->patient_id]);
        $this->getJson($url, $this->auth('ACCOUNTANT'))->assertOk()->assertJsonCount(2)->assertJsonFragment($created);
        $this->deleteJson(self::BASE.'/'.$id, [], $this->auth())->assertNoContent()->assertContent('');
        $this->assertDatabaseMissing('patient_insurance', ['patient_insurance_id' => $id]);
        $this->deleteJson(self::BASE.'/'.$id, [], $this->auth())->assertNotFound()->assertContent('Không tìm thấy bảo hiểm với id: '.$id);
    }

    public function test_missing_patient_and_insurance_messages_and_create_check_order(): void
    {
        $headers = $this->auth();
        $missing = 999999999;
        $this->getJson(self::BASE.'/patient/'.$missing, $headers)->assertNotFound()->assertContent('Không tìm thấy bệnh nhân với id: '.$missing);
        $this->postJson(self::BASE, $this->payload(['patientId' => $missing]), $headers)->assertNotFound()->assertContent('Không tìm thấy bệnh nhân với id: '.$missing);
        $this->putJson(self::BASE.'/'.$missing, $this->payload(), $headers)->assertNotFound()->assertContent('Không tìm thấy bảo hiểm với id: '.$missing);
        $this->deleteJson(self::BASE.'/'.$missing, [], $headers)->assertNotFound()->assertContent('Không tìm thấy bảo hiểm với id: '.$missing);
        $this->insurance(['insurance_num' => 'INS-38', 'status' => 'ACTIVE']);
        $this->patient->update(['is_active' => 0]);
        $this->postJson(self::BASE, $this->payload(), $headers)->assertNotFound()
            ->assertContent('Bệnh nhân không hoạt động với id: '.$this->patient->patient_id);
        $this->patient->update(['is_active' => 1]);
        $this->postJson(self::BASE, $this->payload(), $headers)->assertConflict()->assertContent('Số bảo hiểm đã tồn tại: INS-38');
    }

    public function test_default_status_exact_active_check_and_releasing_active_insurance(): void
    {
        $headers = $this->auth();
        $id = $this->postJson(self::BASE, $this->payload(['status' => null]), $headers)
            ->assertCreated()->assertJsonPath('status', 'ACTIVE')->json('patientInsuranceId');
        $this->postJson(self::BASE, $this->payload(['insuranceNum' => 'SECOND']), $headers)
            ->assertBadRequest()->assertContent('Patient already has an active insurance');
        $this->postJson(self::BASE, $this->payload(['insuranceNum' => 'EXPIRED', 'status' => 'EXPIRED']), $headers)->assertCreated();
        $this->putJson(self::BASE.'/'.$id, $this->payload(['status' => 'EXPIRED']), $headers)->assertOk();
        $this->postJson(self::BASE, $this->payload(['insuranceNum' => 'SECOND']), $headers)->assertCreated();
    }

    public function test_update_checks_original_patient_preserves_association_and_null_status(): void
    {
        $other = Patient::create(['full_name' => 'Other', 'is_active' => 0]);
        $active = $this->insurance(['insurance_num' => 'ACTIVE-38', 'status' => 'ACTIVE']);
        $record = $this->insurance();
        $url = self::BASE.'/'.$record->patient_insurance_id;
        $headers = $this->auth();
        $this->putJson($url, $this->payload(['patientId' => $other->patient_id, 'status' => 'ACTIVE']), $headers)
            ->assertBadRequest()->assertContent('Patient already has an active insurance');
        $this->putJson($url, $this->payload(['insuranceNum' => $active->insurance_num, 'status' => 'ACTIVE']), $headers)
            ->assertConflict()->assertContent('Số bảo hiểm đã tồn tại: ACTIVE-38');
        $this->patient->update(['is_active' => 0]);
        foreach ([$other->patient_id, 999999999] as $requestedPatientId) {
            $this->putJson($url, $this->payload(['patientId' => $requestedPatientId, 'status' => null]), $headers)
                ->assertOk()->assertJsonPath('patientId', $this->patient->patient_id)
                ->assertJsonPath('fullName', 'Patient One')->assertJsonPath('status', 'SUSPENDED');
        }
        $active->delete();
        $this->putJson($url, $this->payload(['patientId' => $other->patient_id, 'status' => 'ACTIVE']), $headers)->assertOk()->assertJsonPath('status', 'ACTIVE');
        $this->insurance(['insurance_num' => 'LEGACY-SECOND-ACTIVE', 'status' => 'ACTIVE']);
        // Java does not recheck other ACTIVE records if this insurance is already ACTIVE.
        $this->putJson($url, $this->payload(), $headers)->assertOk()->assertJsonPath('status', 'ACTIVE');
        $this->putJson($url, $this->payload(['status' => 'ACTIVE']), $headers)->assertOk();
        $this->assertSame($this->patient->patient_id, $record->fresh()->patient_id);
    }

    #[DataProvider('invalidConstraints')]
    public function test_constraints_on_both_post_and_put(array $changes, array $expected): void
    {
        $id = $this->insurance()->patient_insurance_id;
        foreach (['POST', 'PUT'] as $method) {
            $this->json($method, self::BASE.($method === 'PUT' ? '/'.$id : ''), $this->payload($changes), $this->auth())
                ->assertBadRequest()->assertExactJson($expected);
        }
        $this->assertDatabaseCount('patient_insurance', 1);
        $this->assertDatabaseHas('patient_insurance', ['patient_insurance_id' => $id, 'insurance_num' => 'EXISTING-38', 'coverage_percent' => '70.00']);
    }

    public static function invalidConstraints(): array
    {
        return [
            'null patient' => [['patientId' => null], ['patientId' => 'Patient ID không được để trống']],
            'null number' => [['insuranceNum' => null], ['insuranceNum' => 'Số bảo hiểm không được để trống']],
            'empty number' => [['insuranceNum' => ''], ['insuranceNum' => 'Số bảo hiểm không được để trống']],
            'blank number' => [['insuranceNum' => " \t\n"], ['insuranceNum' => 'Số bảo hiểm không được để trống']],
            'unicode blank number' => [['insuranceNum' => "\u{2003}"], ['insuranceNum' => 'Số bảo hiểm không được để trống']],
            'null coverage' => [['coveragePercent' => null], ['coveragePercent' => 'Tỷ lệ thanh toán không được để trống']],
            'below zero' => [['coveragePercent' => '-0.0000000001'], ['coveragePercent' => 'Tỷ lệ thanh toán phải >= 0']],
            'above hundred' => [['coveragePercent' => '100.0000000001'], ['coveragePercent' => 'Tỷ lệ thanh toán phải <= 100']],
            'null expiry' => [['expiryDate' => null], ['expiryDate' => 'Ngày hết hạn không được để trống']],
        ];
    }

    #[DataProvider('invalidBodies')]
    public function test_malformed_json_types_dates_and_missing_fields_on_post_and_put(string $raw): void
    {
        $id = $this->insurance()->patient_insurance_id;
        foreach (['POST', 'PUT'] as $method) {
            $this->call($method, self::BASE.($method === 'PUT' ? '/'.$id : ''), [], [], [],
                ['HTTP_AUTHORIZATION' => $this->auth()['Authorization'], 'CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'], $raw)
                ->assertBadRequest()->assertContent(self::PARSE);
        }
    }

    public static function invalidBodies(): array
    {
        return array_map(fn ($raw) => [$raw], [
            '', '{', '[]', 'null', '{"patientId":{}}', '{"insuranceNum":[]}',
            '{"coveragePercent":true}', '{"coveragePercent":"NaN"}', '{"status":{}}',
            '{"expiryDate":"2026-02-30"}', '{"patientId":9223372036854775808}',
        ]);
    }

    public function test_missing_fields_use_exact_dto_constraint_messages(): void
    {
        $id = $this->insurance()->patient_insurance_id;
        foreach (['POST', 'PUT'] as $method) {
            $this->call($method, self::BASE.($method === 'PUT' ? '/'.$id : ''), [], [], [],
                ['HTTP_AUTHORIZATION' => $this->auth()['Authorization'], 'CONTENT_TYPE' => 'application/json'], '{}')
                ->assertBadRequest()->assertExactJson(['patientId' => 'Patient ID không được để trống',
                    'insuranceNum' => 'Số bảo hiểm không được để trống', 'coveragePercent' => 'Tỷ lệ thanh toán không được để trống',
                    'expiryDate' => 'Ngày hết hạn không được để trống']);
        }
    }

    public function test_coverage_boundaries_precision_and_strings_preserved(): void
    {
        foreach ([0, 100, 12.345] as $index => $value) {
            $number = ' Case-'.$index.' ';
            $created = $this->postJson(self::BASE, $this->payload(['coveragePercent' => $value,
                'insuranceNum' => $number, 'status' => 'EXPIRED']), $this->auth())->assertCreated()->json();
            $this->assertSame($number, $created['insuranceNum']);
            $this->assertEquals($value, $created['coveragePercent']);
            $this->putJson(self::BASE.'/'.$created['patientInsuranceId'], $this->payload(['insuranceNum' => $number,
                'coveragePercent' => $value, 'status' => 'EXPIRED']), $this->auth())->assertOk()->assertJsonPath('coveragePercent', $created['coveragePercent']);
        }
        $this->assertDatabaseHas('patient_insurance', ['insurance_num' => ' Case-2 ', 'coverage_percent' => '12.35']);
        $this->getJson(self::BASE.'/patient/'.$this->patient->patient_id, $this->auth())->assertOk()->assertJsonFragment(['coveragePercent' => 12.35]);
        $this->postJson(self::BASE, $this->payload(['insuranceNum' => ' case-0 ', 'status' => 'EXPIRED']), $this->auth())->assertCreated();
    }

    #[DataProvider('invalidStatuses')]
    public function test_status_remains_a_string_and_db_rejections_rollback_update(string $status): void
    {
        $record = $this->insurance();
        $this->postJson(self::BASE, $this->payload(['status' => $status]), $this->auth())->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->putJson(self::BASE.'/'.$record->patient_insurance_id, $this->payload(['status' => $status]), $this->auth())
            ->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->assertDatabaseCount('patient_insurance', 1);
        $this->assertSame('EXISTING-38', $record->fresh()->insurance_num);
        $this->assertSame('70.00', $record->fresh()->coverage_percent);
        $this->assertSame('SUSPENDED', $record->fresh()->status);
    }

    public static function invalidStatuses(): array
    {
        return array_map(fn ($status) => [$status], ['active', ' ACTIVE ', '', 'UNKNOWN']);
    }

    #[DataProvider('preciseDecimals')]
    public function test_big_decimal_response_remains_an_exact_json_number(string $input, string $jsonNumber): void
    {
        $body = $this->payload(['coveragePercent' => $input, 'status' => 'EXPIRED',
            'insuranceNum' => ' Escaped "coveragePercent":"999" ']);
        $created = $this->postJson(self::BASE, $body, $this->auth())->assertCreated();
        $this->assertStringContainsString('"coveragePercent":'.$jsonNumber.'}', $created->getContent());
        $id = $created->json('patientInsuranceId');
        $updated = $this->putJson(self::BASE.'/'.$id, $body, $this->auth())->assertOk();
        $this->assertStringContainsString('"coveragePercent":'.$jsonNumber.'}', $updated->getContent());
        $this->assertSame($body['insuranceNum'], $updated->json('insuranceNum'));
        $list = $this->getJson(self::BASE.'/patient/'.$this->patient->patient_id, $this->auth())->assertOk();
        $this->assertIsNumeric($list->json('0.coveragePercent'));
        $this->assertFalse(is_string($list->json('0.coveragePercent')));
    }

    public static function preciseDecimals(): array
    {
        return [
            ['12.34567890123456789', '12.34567890123456789'],
            ['+00012.34567890123456789', '12.34567890123456789'],
            ['.1234567890123456789', '0.1234567890123456789'],
            ['1.234567890123456789e1', '1.234567890123456789e1'],
            ['00012.', '12.0'],
        ];
    }

    public function test_service_transactions_rollback_after_successful_insert_update_and_delete(): void
    {
        $record = $this->insurance();
        $repository = new class extends PatientInsuranceRepository
        {
            public function save(PatientInsurance $insurance): PatientInsurance
            {
                parent::save($insurance);
                throw new RuntimeException('Injected failure after SQL write');
            }

            public function deleteById(int $id): void
            {
                parent::deleteById($id);
                throw new RuntimeException('Injected failure after SQL delete');
            }
        };
        $this->app->instance(PatientInsuranceRepository::class, $repository);
        $service = $this->app->make(PatientInsuranceService::class);
        foreach (['create', 'update', 'delete'] as $operation) {
            try {
                match ($operation) {
                    'create' => $service->create($this->payload(['status' => 'EXPIRED'])),
                    'update' => $service->update($record->patient_insurance_id, $this->payload(['status' => 'EXPIRED'])),
                    'delete' => $service->delete($record->patient_insurance_id),
                };
                $this->fail('Expected injected failure');
            } catch (RuntimeException $exception) {
                $this->assertStringStartsWith('Injected failure', $exception->getMessage());
            }
            $this->assertDatabaseCount('patient_insurance', 1);
            $this->assertSame('EXISTING-38', $record->fresh()->insurance_num);
        }
    }

    public function test_invalid_long_path_parameters_use_shared_java_style_handler(): void
    {
        foreach (['not-a-long', '9223372036854775808'] as $id) {
            foreach (['GET', 'PUT', 'DELETE'] as $method) {
                $response = $this->json($method, self::BASE.($method === 'GET' ? '/patient/' : '/').$id, $this->payload(), $this->auth());
                $response->assertStatus(500);
                $this->assertStringContainsString('An unexpected error occurred: Method parameter', $response->getContent());
            }
        }
    }

    public function test_module_headers_adapt_early_auth_business_errors_and_cors_without_changing_other_modules(): void
    {
        $this->getJson(self::BASE.'/patient/'.$this->patient->patient_id)
            ->assertUnauthorized()->assertHeader('Content-Type', 'text/plain;charset=ISO-8859-1')
            ->assertHeaderMissing('Access-Control-Allow-Origin');
        $this->getJson(self::BASE.'/patient/999999999', $this->auth())
            ->assertNotFound()->assertHeader('Content-Type', 'application/json')
            ->assertHeaderMissing('Access-Control-Allow-Origin');
        $this->get(self::BASE.'/patient/999999999', $this->auth() + ['Accept' => '*/*'])
            ->assertNotFound()->assertHeader('Content-Type', 'text/plain;charset=UTF-8');
        $this->getJson(self::BASE.'/patient/'.$this->patient->patient_id, $this->auth() + ['Origin' => 'https://insurance.example.test'])
            ->assertOk()->assertHeader('Access-Control-Allow-Origin', 'https://insurance.example.test')
            ->assertHeader('Access-Control-Allow-Credentials', 'true');
        $this->getJson('/api/specialties')
            ->assertUnauthorized()->assertHeader('Content-Type', 'text/plain;charset=ISO-8859-1')
            ->assertHeaderMissing('Access-Control-Allow-Origin');
    }

    public function test_cors_preflight_uses_java_methods_credentials_and_headers(): void
    {
        $this->options(self::BASE, [], ['Origin' => 'https://insurance.example.test',
            'Access-Control-Request-Method' => 'POST', 'Access-Control-Request-Headers' => 'authorization,content-type'])
            ->assertOk()->assertHeader('Access-Control-Allow-Origin', 'https://insurance.example.test')
            ->assertHeader('Access-Control-Allow-Credentials', 'true')
            ->assertHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,PATCH,OPTIONS')
            ->assertHeader('Access-Control-Allow-Headers', 'authorization, content-type')
            ->assertHeaderMissing('Access-Control-Max-Age')
            ->assertHeaderMissing('Content-Type');
    }

    #[DataProvider('oversizedNumbers')]
    public function test_overlong_insurance_number_uses_oracle_general_error_and_rolls_back(string $number, int $bytes): void
    {
        putenv('PATIENT_INSURANCE_ORACLE_OWNER=INSURANCE_OWNER');
        try {
            $record = $this->insurance();
            foreach (['POST', 'PUT'] as $method) {
                $response = $this->json($method, self::BASE.($method === 'PUT' ? '/'.$record->patient_insurance_id : ''),
                    $this->payload(['insuranceNum' => $number, 'status' => 'EXPIRED']), $this->auth())
                    ->assertStatus(500)->assertHeader('Content-Type', 'application/json');
                $this->assertStringContainsString('An unexpected error occurred: could not execute statement [ORA-12899: value too large for column "INSURANCE_OWNER"."PATIENT_INSURANCE"."INSURANCE_NUM" (actual: '.$bytes.', maximum: 100)', $response->getContent());
                $this->assertStringContainsString($method === 'POST' ? '[insert into patient_insurance ' : '[update patient_insurance set ', $response->getContent());
            }
            $this->assertDatabaseCount('patient_insurance', 1);
            $this->assertSame('EXISTING-38', $record->fresh()->insurance_num);
            $this->assertSame('SUSPENDED', $record->fresh()->status);
        } finally {
            putenv('PATIENT_INSURANCE_ORACLE_OWNER');
        }
    }

    public static function oversizedNumbers(): array
    {
        return [
            'ASCII 101 bytes' => [str_repeat('X', 101), 101],
            'Unicode 51 characters 102 bytes' => [str_repeat('Đ', 51), 102],
            'Unicode 101 characters 202 bytes' => [str_repeat('Đ', 101), 202],
        ];
    }

    public function test_missing_source_owner_does_not_invent_an_oracle_schema_for_driver_errors(): void
    {
        putenv('PATIENT_INSURANCE_ORACLE_OWNER');
        $response = $this->postJson(self::BASE, $this->payload(['insuranceNum' => str_repeat('X', 101), 'status' => 'EXPIRED']), $this->auth())
            ->assertStatus(500);
        $this->assertStringContainsString('Data too long for column', $response->getContent());
        $this->assertStringNotContainsString('ORA-12899', $response->getContent());
    }
}

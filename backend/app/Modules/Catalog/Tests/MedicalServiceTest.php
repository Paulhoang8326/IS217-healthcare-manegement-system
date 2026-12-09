<?php

namespace App\Modules\Catalog\Tests;

use App\Models\MedicalService;
use App\Modules\Catalog\Services\MedicalServiceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class MedicalServiceTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private const DB_CONSTRAINT = 'Request violates database constraints. Please check unique fields, enum values and data types';

    private const FORBIDDEN = 'You do not have permission to perform this action';

    private const ALL_ROLES = ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT', 'ACCOUNTANT', 'TECHNICIAN', 'PHARMACIST'];

    private function payload(array $overrides = []): array
    {
        return $overrides + [
            'medicalServiceName' => 'Chest X-Ray',
            'price' => 250000.75,
        ];
    }

    public function test_authentication_and_seven_role_authorization_matrix(): void
    {
        $service = MedicalService::create([
            'medical_service_name' => 'Auth Medical Service',
            'price' => '80000.00',
            'is_active' => 1,
        ]);
        $id = $service->med_service_id;

        $this->getJson('/api/medical-services')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->getJson("/api/medical-services/$id")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson('/api/medical-services', $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->putJson("/api/medical-services/$id", $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->patchJson("/api/medical-services/$id/deactivate")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');

        $this->getJson('/api/medical-services', ['Authorization' => 'Bearer invalid.token.value'])
            ->assertUnauthorized()
            ->assertContent('Invalid or expired token');

        $readAllowed = ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'TECHNICIAN'];
        $writeAllowed = ['ADMIN', 'TECHNICIAN'];

        foreach (self::ALL_ROLES as $index => $role) {
            $headers = $this->auth($role);

            $getAllResponse = $this->getJson('/api/medical-services', $headers);
            $getByIdResponse = $this->getJson("/api/medical-services/$id", $headers);
            if (in_array($role, $readAllowed, true)) {
                $getAllResponse->assertOk();
                $getByIdResponse->assertOk();
            } else {
                $getAllResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $getByIdResponse->assertForbidden()->assertContent(self::FORBIDDEN);
            }

            $createResponse = $this->postJson('/api/medical-services', $this->payload([
                'medicalServiceName' => "Role Service {$role} {$index}",
            ]), $headers);
            $updateResponse = $this->putJson("/api/medical-services/$id", $this->payload([
                'medicalServiceName' => "Auth Medical Service Updated {$index}",
            ]), $headers);

            if (in_array($role, $writeAllowed, true)) {
                $createdId = $createResponse->assertCreated()->json('medServiceId');
                $updateResponse->assertOk();
                $this->patchJson("/api/medical-services/$createdId/deactivate", [], $headers)
                    ->assertOk()
                    ->assertJsonPath('active', false);
            } else {
                $createResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $updateResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $this->patchJson("/api/medical-services/$id/deactivate", [], $headers)
                    ->assertForbidden()
                    ->assertContent(self::FORBIDDEN);
            }
        }
    }

    public function test_crud_ordering_active_only_filter_and_price_serialization(): void
    {
        $created = $this->postJson('/api/medical-services', [
            'medicalServiceName' => '  MRI Brain  ',
            'price' => 1250000.25,
            'extraField' => 'ignored',
        ], $this->auth('TECHNICIAN'))->assertCreated()->json();

        $this->assertSame(
            ['medServiceId', 'medicalServiceName', 'price', 'active'],
            array_keys($created),
        );
        $this->assertSame('MRI Brain', $created['medicalServiceName']);
        $this->assertSame(1250000.25, $created['price']);
        $this->assertTrue($created['active']);

        // Price 0 is valid and serialized as JSON number.
        $zeroPrice = $this->postJson('/api/medical-services', [
            'medicalServiceName' => 'ECG Standard',
            'price' => 0,
        ], $this->auth('ADMIN'))->assertCreated()->json();
        $this->assertSame(0, $zeroPrice['price']);
        $this->assertSame(0, $this->getJson('/api/medical-services/'.$zeroPrice['medServiceId'], $this->auth('DOCTOR'))->assertOk()->json('price'));

        $inactive = MedicalService::create([
            'medical_service_name' => 'Aardvark Inactive Service',
            'price' => '10000.00',
            'is_active' => 0,
        ]);
        MedicalService::create([
            'medical_service_name' => 'Ultrasound Abdomen',
            'price' => '300000.00',
            'is_active' => 1,
        ]);

        // List returns active only, sorted by medicalServiceName ASC.
        $list = $this->getJson('/api/medical-services', $this->auth('RECEPTIONIST'))->assertOk()->json();
        $this->assertSame(
            ['ECG Standard', 'MRI Brain', 'Ultrasound Abdomen'],
            array_column($list, 'medicalServiceName'),
        );
        $this->assertSame([0, 1250000.25, 300000], array_column($list, 'price'));

        // PUT updates name and price.
        $updated = $this->putJson('/api/medical-services/'.$created['medServiceId'], [
            'medicalServiceName' => '  MRI Spine  ',
            'price' => 0.00,
        ], $this->auth('TECHNICIAN'))->assertOk()->json();
        $this->assertSame('MRI Spine', $updated['medicalServiceName']);
        $this->assertSame(0, $updated['price']);
        $this->assertTrue($updated['active']);

        // PATCH deactivate returns 200 active=false and marks DB inactive.
        $deactivated = $this->patchJson('/api/medical-services/'.$created['medServiceId'].'/deactivate', [], $this->auth('ADMIN'))
            ->assertOk()
            ->json();
        $this->assertFalse($deactivated['active']);
        $this->assertSame(0, MedicalService::find($created['medServiceId'])->is_active);

        // Inactive rows return 404 on GET, PUT, and PATCH deactivate.
        foreach ([$inactive->med_service_id, $created['medServiceId']] as $inactiveId) {
            $expectedMessage = 'Medical service not found with id: '.$inactiveId;
            $this->getJson("/api/medical-services/$inactiveId", $this->auth('ADMIN'))
                ->assertNotFound()
                ->assertContent($expectedMessage);
            $this->putJson("/api/medical-services/$inactiveId", $this->payload(['medicalServiceName' => 'Try Update']), $this->auth('ADMIN'))
                ->assertNotFound()
                ->assertContent($expectedMessage);
            $this->patchJson("/api/medical-services/$inactiveId/deactivate", [], $this->auth('ADMIN'))
                ->assertNotFound()
                ->assertContent($expectedMessage);
        }
    }

    public function test_duplicates_error_precedence_and_not_found(): void
    {
        $active = MedicalService::create([
            'medical_service_name' => 'Alpha Service',
            'price' => '10000.00',
            'is_active' => 1,
        ]);
        $inactive = MedicalService::create([
            'medical_service_name' => 'Beta Inactive Service',
            'price' => '20000.00',
            'is_active' => 0,
        ]);

        // Missing ID -> 404.
        $this->getJson('/api/medical-services/999999', $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Medical service not found with id: 999999');
        $this->patchJson('/api/medical-services/999999/deactivate', [], $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Medical service not found with id: 999999');

        // Duplicate name (case-insensitive + trimmed) against active and inactive rows -> 409.
        $this->postJson('/api/medical-services', $this->payload([
            'medicalServiceName' => '  alpha service  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Medical service name already exists');

        $this->postJson('/api/medical-services', $this->payload([
            'medicalServiceName' => '  BETA INACTIVE SERVICE  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Medical service name already exists');

        // Overlapping update error: missing ID + duplicate name -> 404 checked before 409.
        $this->putJson('/api/medical-services/999999', $this->payload([
            'medicalServiceName' => 'alpha service',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Medical service not found with id: 999999');

        // Overlapping update error: inactive ID + duplicate name -> 404 checked before 409.
        $this->putJson('/api/medical-services/'.$inactive->med_service_id, $this->payload([
            'medicalServiceName' => 'alpha service',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Medical service not found with id: '.$inactive->med_service_id);

        // Update active row to inactive row's name -> 409.
        $this->putJson('/api/medical-services/'.$active->med_service_id, $this->payload([
            'medicalServiceName' => '  beta inactive service  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Medical service name already exists');

        // Self-update keeping same name in different case/spaces -> 200.
        $this->putJson('/api/medical-services/'.$active->med_service_id, $this->payload([
            'medicalServiceName' => '  ALPHA SERVICE  ',
            'price' => 45000,
        ]), $this->auth('ADMIN'))
            ->assertOk()
            ->assertJsonPath('medicalServiceName', 'ALPHA SERVICE')
            ->assertJsonPath('price', 45000);
    }

    public function test_validation_malformed_body_path_mismatch_and_transaction_rollback(): void
    {
        $headers = $this->auth('ADMIN');

        // Malformed JSON and wrong types -> 400 plain text.
        $this->call('POST', '/api/medical-services', [], [], [], [
            'HTTP_AUTHORIZATION' => $headers['Authorization'],
            'CONTENT_TYPE' => 'application/json',
        ], '{bad-json')->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/medical-services', [
            'medicalServiceName' => 'Valid Service',
            'price' => 'not-a-number',
        ], $headers)->assertStatus(400)->assertContent(self::INVALID_BODY);

        // Blank name & null price -> 400 JSON map.
        $this->postJson('/api/medical-services', [
            'medicalServiceName' => '   ',
            'price' => null,
        ], $headers)->assertStatus(400)->assertExactJson([
            'medicalServiceName' => 'Medical service name must not be blank',
            'price' => 'Price must not be null',
        ]);

        // Max length & negative price -> 400 JSON map.
        $this->postJson('/api/medical-services', [
            'medicalServiceName' => str_repeat('a', 201),
            'price' => -0.01,
        ], $headers)->assertStatus(400)->assertExactJson([
            'medicalServiceName' => 'Medical service name must not exceed 200 characters',
            'price' => 'Price must be greater than or equal to 0',
        ]);

        // Out-of-range DECIMAL(15,2) -> 400 DB constraint message.
        $this->postJson('/api/medical-services', [
            'medicalServiceName' => 'Overflow Price Service',
            'price' => 10000000000000.00,
        ], $headers)->assertStatus(400)->assertContent(self::DB_CONSTRAINT);

        // Non-numeric path id -> 500 general handler.
        $this->getJson('/api/medical-services/abc', $headers)
            ->assertStatus(500)
            ->assertSee('An unexpected error occurred:');

        // Transaction rollback check.
        try {
            DB::transaction(function (): void {
                app(MedicalServiceService::class)->createMedicalService([
                    'medicalServiceName' => 'Rollback Medical Service',
                    'price' => '15000',
                ]);
                $this->assertTrue(MedicalService::where('medical_service_name', 'Rollback Medical Service')->exists());
                throw new RuntimeException('Force rollback');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('Force rollback', $exception->getMessage());
        }

        $this->assertFalse(MedicalService::where('medical_service_name', 'Rollback Medical Service')->exists());
    }
}

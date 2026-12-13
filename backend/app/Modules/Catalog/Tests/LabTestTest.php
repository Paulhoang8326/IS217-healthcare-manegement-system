<?php

namespace App\Modules\Catalog\Tests;

use App\Models\LabTest;
use App\Modules\Catalog\Services\LabTestService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class LabTestTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private const DB_CONSTRAINT = 'Request violates database constraints. Please check unique fields, enum values and data types';

    private const FORBIDDEN = 'You do not have permission to perform this action';

    private const ALL_ROLES = ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT', 'ACCOUNTANT', 'TECHNICIAN', 'PHARMACIST'];

    private function payload(array $overrides = []): array
    {
        return $overrides + [
            'labTestName' => 'Complete Blood Count',
            'price' => 120000.5,
        ];
    }

    public function test_authentication_and_seven_role_authorization_matrix(): void
    {
        $labTest = LabTest::create([
            'lab_test_name' => 'Auth Lab Test',
            'price' => '50000.00',
            'is_active' => 1,
        ]);
        $id = $labTest->lab_test_id;

        $this->getJson('/api/lab-tests')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->getJson("/api/lab-tests/$id")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson('/api/lab-tests', $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->putJson("/api/lab-tests/$id", $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->patchJson("/api/lab-tests/$id/deactivate")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');

        $this->getJson('/api/lab-tests', ['Authorization' => 'Bearer invalid.token.value'])
            ->assertUnauthorized()
            ->assertContent('Invalid or expired token');

        $readAllowed = ['ADMIN', 'DOCTOR', 'RECEPTIONIST', 'TECHNICIAN'];
        $writeAllowed = ['ADMIN', 'TECHNICIAN'];

        foreach (self::ALL_ROLES as $index => $role) {
            $headers = $this->auth($role);

            $getAllResponse = $this->getJson('/api/lab-tests', $headers);
            $getByIdResponse = $this->getJson("/api/lab-tests/$id", $headers);
            if (in_array($role, $readAllowed, true)) {
                $getAllResponse->assertOk();
                $getByIdResponse->assertOk();
            } else {
                $getAllResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $getByIdResponse->assertForbidden()->assertContent(self::FORBIDDEN);
            }

            $createResponse = $this->postJson('/api/lab-tests', $this->payload([
                'labTestName' => "Role Lab Test {$role} {$index}",
            ]), $headers);
            $updateResponse = $this->putJson("/api/lab-tests/$id", $this->payload([
                'labTestName' => "Auth Lab Test Updated {$index}",
            ]), $headers);

            if (in_array($role, $writeAllowed, true)) {
                $createdId = $createResponse->assertCreated()->json('labTestId');
                $updateResponse->assertOk();
                $this->patchJson("/api/lab-tests/$createdId/deactivate", [], $headers)
                    ->assertOk()
                    ->assertJsonPath('active', false);
            } else {
                $createResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $updateResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $this->patchJson("/api/lab-tests/$id/deactivate", [], $headers)
                    ->assertForbidden()
                    ->assertContent(self::FORBIDDEN);
            }
        }
    }

    public function test_crud_ordering_active_only_filter_and_price_serialization(): void
    {
        $created = $this->postJson('/api/lab-tests', [
            'labTestName' => '  Glucose Fasting  ',
            'price' => 150000.5,
            'extraField' => 'ignored',
        ], $this->auth('TECHNICIAN'))->assertCreated()->json();

        $this->assertSame(
            ['labTestId', 'labTestName', 'price', 'active'],
            array_keys($created),
        );
        $this->assertSame('Glucose Fasting', $created['labTestName']);
        $this->assertSame(150000.5, $created['price']);
        $this->assertTrue($created['active']);

        // Price 0 is valid and serialized as JSON number.
        $zeroPrice = $this->postJson('/api/lab-tests', [
            'labTestName' => 'Blood Group',
            'price' => 0,
        ], $this->auth('ADMIN'))->assertCreated()->json();
        $this->assertSame(0, $zeroPrice['price']);
        $this->assertSame(0, $this->getJson('/api/lab-tests/'.$zeroPrice['labTestId'], $this->auth('DOCTOR'))->assertOk()->json('price'));

        $inactive = LabTest::create([
            'lab_test_name' => 'Aardvark Inactive Test',
            'price' => '10000.00',
            'is_active' => 0,
        ]);
        LabTest::create([
            'lab_test_name' => 'Lipid Panel',
            'price' => '200000.00',
            'is_active' => 1,
        ]);

        // List returns active only, sorted by labTestName ASC.
        $list = $this->getJson('/api/lab-tests', $this->auth('RECEPTIONIST'))->assertOk()->json();
        $this->assertSame(
            ['Blood Group', 'Glucose Fasting', 'Lipid Panel'],
            array_column($list, 'labTestName'),
        );
        $this->assertSame([0, 150000.5, 200000], array_column($list, 'price'));

        // PUT updates name and price.
        $updated = $this->putJson('/api/lab-tests/'.$created['labTestId'], [
            'labTestName' => '  Glucose Random  ',
            'price' => 0.00,
        ], $this->auth('TECHNICIAN'))->assertOk()->json();
        $this->assertSame('Glucose Random', $updated['labTestName']);
        $this->assertSame(0, $updated['price']);
        $this->assertTrue($updated['active']);

        // PATCH deactivate returns 200 active=false and marks DB inactive.
        $deactivated = $this->patchJson('/api/lab-tests/'.$created['labTestId'].'/deactivate', [], $this->auth('ADMIN'))
            ->assertOk()
            ->json();
        $this->assertFalse($deactivated['active']);
        $this->assertSame(0, LabTest::find($created['labTestId'])->is_active);

        // Inactive rows return 404 on GET, PUT, and PATCH deactivate.
        foreach ([$inactive->lab_test_id, $created['labTestId']] as $inactiveId) {
            $expectedMessage = 'Lab test not found with id: '.$inactiveId;
            $this->getJson("/api/lab-tests/$inactiveId", $this->auth('ADMIN'))
                ->assertNotFound()
                ->assertContent($expectedMessage);
            $this->putJson("/api/lab-tests/$inactiveId", $this->payload(['labTestName' => 'Try Update']), $this->auth('ADMIN'))
                ->assertNotFound()
                ->assertContent($expectedMessage);
            $this->patchJson("/api/lab-tests/$inactiveId/deactivate", [], $this->auth('ADMIN'))
                ->assertNotFound()
                ->assertContent($expectedMessage);
        }
    }

    public function test_duplicates_error_precedence_and_not_found(): void
    {
        $active = LabTest::create([
            'lab_test_name' => 'Alpha Test',
            'price' => '10000.00',
            'is_active' => 1,
        ]);
        $inactive = LabTest::create([
            'lab_test_name' => 'Beta Inactive Test',
            'price' => '20000.00',
            'is_active' => 0,
        ]);

        // Missing ID -> 404.
        $this->getJson('/api/lab-tests/999999', $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Lab test not found with id: 999999');
        $this->patchJson('/api/lab-tests/999999/deactivate', [], $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Lab test not found with id: 999999');

        // Duplicate name (case-insensitive + trimmed) against active and inactive rows -> 409.
        $this->postJson('/api/lab-tests', $this->payload([
            'labTestName' => '  alpha test  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Lab test name already exists');

        $this->postJson('/api/lab-tests', $this->payload([
            'labTestName' => '  BETA INACTIVE TEST  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Lab test name already exists');

        // Overlapping update error: missing ID + duplicate name -> 404 checked before 409.
        $this->putJson('/api/lab-tests/999999', $this->payload([
            'labTestName' => 'alpha test',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Lab test not found with id: 999999');

        // Overlapping update error: inactive ID + duplicate name -> 404 checked before 409.
        $this->putJson('/api/lab-tests/'.$inactive->lab_test_id, $this->payload([
            'labTestName' => 'alpha test',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Lab test not found with id: '.$inactive->lab_test_id);

        // Update active row to inactive row's name -> 409.
        $this->putJson('/api/lab-tests/'.$active->lab_test_id, $this->payload([
            'labTestName' => '  beta inactive test  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Lab test name already exists');

        // Self-update keeping same name in different case/spaces -> 200.
        $this->putJson('/api/lab-tests/'.$active->lab_test_id, $this->payload([
            'labTestName' => '  ALPHA TEST  ',
            'price' => 30000,
        ]), $this->auth('ADMIN'))
            ->assertOk()
            ->assertJsonPath('labTestName', 'ALPHA TEST')
            ->assertJsonPath('price', 30000);
    }

    public function test_validation_malformed_body_path_mismatch_and_transaction_rollback(): void
    {
        $headers = $this->auth('ADMIN');

        // Malformed JSON and wrong types -> 400 plain text.
        $this->call('POST', '/api/lab-tests', [], [], [], [
            'HTTP_AUTHORIZATION' => $headers['Authorization'],
            'CONTENT_TYPE' => 'application/json',
        ], '{bad-json')->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/lab-tests', [
            'labTestName' => 'Valid Test',
            'price' => 'not-a-number',
        ], $headers)->assertStatus(400)->assertContent(self::INVALID_BODY);

        // Blank name & null price -> 400 JSON map.
        $this->postJson('/api/lab-tests', [
            'labTestName' => '   ',
            'price' => null,
        ], $headers)->assertStatus(400)->assertExactJson([
            'labTestName' => 'Lab test name must not be blank',
            'price' => 'Price must not be null',
        ]);

        // Max length & negative price -> 400 JSON map.
        $this->postJson('/api/lab-tests', [
            'labTestName' => str_repeat('a', 201),
            'price' => -0.01,
        ], $headers)->assertStatus(400)->assertExactJson([
            'labTestName' => 'Lab test name must not exceed 200 characters',
            'price' => 'Price must be greater than or equal to 0',
        ]);

        // Out-of-range DECIMAL(15,2) -> 400 DB constraint message.
        $this->postJson('/api/lab-tests', [
            'labTestName' => 'Overflow Price Test',
            'price' => 10000000000000.00,
        ], $headers)->assertStatus(400)->assertContent(self::DB_CONSTRAINT);

        // Non-numeric path id -> 500 general handler.
        $this->getJson('/api/lab-tests/abc', $headers)
            ->assertStatus(500)
            ->assertSee('An unexpected error occurred:');

        // Transaction rollback check.
        try {
            DB::transaction(function (): void {
                app(LabTestService::class)->createLabTest([
                    'labTestName' => 'Rollback Lab Test',
                    'price' => '10000',
                ]);
                $this->assertTrue(LabTest::where('lab_test_name', 'Rollback Lab Test')->exists());
                throw new RuntimeException('Force rollback');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('Force rollback', $exception->getMessage());
        }

        $this->assertFalse(LabTest::where('lab_test_name', 'Rollback Lab Test')->exists());
    }
}

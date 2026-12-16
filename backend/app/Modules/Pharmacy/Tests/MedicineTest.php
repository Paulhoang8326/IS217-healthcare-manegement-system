<?php

namespace App\Modules\Pharmacy\Tests;

use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Modules\Pharmacy\Services\MedicineService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class MedicineTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private const DB_CONSTRAINT = 'Request violates database constraints. Please check unique fields, enum values and data types';

    private function payload(array $overrides = []): array
    {
        return $overrides + [
            'medicineName' => 'Paracetamol 500mg',
            'activeIngredient' => 'Paracetamol',
            'unit' => 'Viên',
            'description' => 'Giảm đau, hạ sốt',
            'sellingPrice' => 1500.5,
        ];
    }

    public function test_all_endpoints_require_valid_token_and_allow_every_role(): void
    {
        $medicine = Medicine::create([
            'medicine_name' => 'Auth Seed Medicine',
            'unit' => 'Viên',
            'is_active' => 1,
            'selling_price' => '1000.00',
        ]);
        $id = $medicine->medicine_id;

        $this->getJson('/api/medicines')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->getJson("/api/medicines/$id")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson('/api/medicines', $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->putJson("/api/medicines/$id", $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->deleteJson("/api/medicines/$id")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');

        $this->getJson('/api/medicines', ['Authorization' => 'Bearer invalid.token.value'])
            ->assertUnauthorized()
            ->assertContent('Invalid or expired token');

        foreach (['ADMIN', 'PHARMACIST', 'DOCTOR', 'RECEPTIONIST', 'PATIENT', 'TECHNICIAN', 'ACCOUNTANT'] as $index => $role) {
            $headers = $this->auth($role);
            $createdId = $this->postJson('/api/medicines', $this->payload([
                'medicineName' => "Role Medicine {$role} {$index}",
            ]), $headers)->assertCreated()->json('medicineId');

            $this->getJson('/api/medicines', $headers)->assertOk();
            $this->getJson("/api/medicines/$createdId", $headers)->assertOk();
            $this->putJson("/api/medicines/$createdId", $this->payload([
                'medicineName' => "Role Medicine Updated {$role} {$index}",
            ]), $headers)->assertOk();
            $this->deleteJson("/api/medicines/$createdId", [], $headers)
                ->assertOk()
                ->assertJsonPath('active', false);
        }
    }

    public function test_crud_happy_path_ordering_active_filter_and_normalization(): void
    {
        $created = $this->postJson('/api/medicines', [
            'medicineName' => '  Paracetamol 500mg  ',
            'activeIngredient' => '  Paracetamol  ',
            'unit' => '  Viên  ',
            'description' => '  Giảm đau  ',
            'sellingPrice' => 15000.5,
            'extraField' => 'ignored',
        ], $this->auth('PHARMACIST'))->assertCreated()->json();

        $this->assertSame(
            ['medicineId', 'medicineName', 'activeIngredient', 'unit', 'description', 'active', 'sellingPrice'],
            array_keys($created),
        );
        $this->assertSame('Paracetamol 500mg', $created['medicineName']);
        $this->assertSame('Paracetamol', $created['activeIngredient']);
        $this->assertSame('Viên', $created['unit']);
        $this->assertSame('Giảm đau', $created['description']);
        $this->assertTrue($created['active']);
        $this->assertSame(15000.5, $created['sellingPrice']);
        $paracetamolId = $created['medicineId'];

        $defaultPrice = $this->postJson('/api/medicines', [
            'medicineName' => 'Amoxicillin 500mg',
            'activeIngredient' => null,
            'unit' => 'Viên',
            'description' => null,
        ], $this->auth('PHARMACIST'))->assertCreated()->json();
        $this->assertNull($defaultPrice['activeIngredient']);
        $this->assertNull($defaultPrice['description']);
        $this->assertSame(0, $defaultPrice['sellingPrice']);

        $blankOptionals = $this->postJson('/api/medicines', [
            'medicineName' => 'Ibuprofen 400mg',
            'activeIngredient' => '   ',
            'unit' => 'Viên',
            'description' => '   ',
            'sellingPrice' => 5000,
        ], $this->auth('PHARMACIST'))->assertCreated()->json();
        $this->assertSame('', $blankOptionals['activeIngredient']);
        $this->assertSame('', $blankOptionals['description']);
        $this->assertNull(Medicine::find($blankOptionals['medicineId'])->active_ingredient);
        $this->assertNull(Medicine::find($blankOptionals['medicineId'])->description);

        $inactive = Medicine::create([
            'medicine_name' => 'Aardvark Inactive',
            'unit' => 'Hộp',
            'is_active' => 0,
            'selling_price' => '100.00',
        ]);

        $list = $this->getJson('/api/medicines', $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertSame(
            ['Amoxicillin 500mg', 'Ibuprofen 400mg', 'Paracetamol 500mg'],
            array_column($list, 'medicineName'),
        );

        $fetched = $this->getJson("/api/medicines/$paracetamolId", $this->auth('PATIENT'))->assertOk()->json();
        $this->assertSame($paracetamolId, $fetched['medicineId']);
        $this->assertSame(15000.5, $fetched['sellingPrice']);

        $this->getJson('/api/medicines/999999', $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: 999999');
        $this->getJson('/api/medicines/'.$inactive->medicine_id, $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: '.$inactive->medicine_id);
        $this->getJson('/api/medicines/abc', $this->auth())
            ->assertStatus(500)
            ->assertContent('An unexpected error occurred: Method parameter \'id\': Failed to convert value of type \'java.lang.String\' to required type \'java.lang.Long\'; For input string: "abc"');

        // Self-update with different case & whitespace succeeds; null sellingPrice preserves previous price, null optionals clear.
        $updated = $this->putJson("/api/medicines/$paracetamolId", [
            'medicineName' => '  paracetamol 500mg  ',
            'activeIngredient' => null,
            'unit' => '  Hộp  ',
            'description' => null,
            'sellingPrice' => null,
        ], $this->auth())->assertOk()->json();
        $this->assertSame('paracetamol 500mg', $updated['medicineName']);
        $this->assertNull($updated['activeIngredient']);
        $this->assertSame('Hộp', $updated['unit']);
        $this->assertNull($updated['description']);
        $this->assertTrue($updated['active']);
        $this->assertSame(15000.5, $updated['sellingPrice']);

        // Explicit sellingPrice on PUT updates it.
        $this->putJson("/api/medicines/$paracetamolId", [
            'medicineName' => 'Paracetamol 500mg',
            'activeIngredient' => 'Acetaminophen',
            'unit' => 'Vỉ',
            'description' => 'Updated',
            'sellingPrice' => 22500.25,
        ], $this->auth())
            ->assertOk()
            ->assertJsonPath('sellingPrice', 22500.25)
            ->assertJsonPath('activeIngredient', 'Acetaminophen');
    }

    public function test_duplicate_name_and_update_error_precedence(): void
    {
        $firstId = $this->postJson('/api/medicines', $this->payload([
            'medicineName' => 'Thuốc Cảm Cúm',
        ]), $this->auth())->assertCreated()->json('medicineId');

        $secondId = $this->postJson('/api/medicines', $this->payload([
            'medicineName' => 'Vitamin C',
        ]), $this->auth())->assertCreated()->json('medicineId');

        $inactive = Medicine::create([
            'medicine_name' => 'Archived Drug',
            'unit' => 'Viên',
            'is_active' => 0,
            'selling_price' => '0.00',
        ]);

        // Create duplicate: trimmed + case-insensitive (including Vietnamese characters).
        $this->postJson('/api/medicines', $this->payload([
            'medicineName' => '  THUỐC CẢM CÚM  ',
        ]), $this->auth())
            ->assertStatus(409)
            ->assertContent('Medicine name already exists');

        // Create duplicate colliding with an inactive medicine still returns 409.
        $this->postJson('/api/medicines', $this->payload([
            'medicineName' => '  archived drug ',
        ]), $this->auth())
            ->assertStatus(409)
            ->assertContent('Medicine name already exists');

        // Update colliding with another medicine returns 409.
        $this->putJson("/api/medicines/$secondId", $this->payload([
            'medicineName' => '  thuốc cảm cúm ',
        ]), $this->auth())
            ->assertStatus(409)
            ->assertContent('Medicine name already exists');

        // Update with non-existent ID + duplicate name must return 404 (findActiveMedicineById runs before duplicate check).
        $this->putJson('/api/medicines/999999', $this->payload([
            'medicineName' => 'Thuốc Cảm Cúm',
        ]), $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: 999999');

        // Update targeting an inactive medicine + duplicate name also returns 404 first.
        $this->putJson('/api/medicines/'.$inactive->medicine_id, $this->payload([
            'medicineName' => 'Thuốc Cảm Cúm',
        ]), $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: '.$inactive->medicine_id);

        $this->assertNotNull(Medicine::find($firstId));
    }

    public function test_validation_and_selling_price_edge_cases(): void
    {
        // Malformed JSON -> 400 plain text.
        $this->call(
            'POST',
            '/api/medicines',
            [],
            [],
            [],
            $this->transformHeadersToServerVars($this->auth() + ['Content-Type' => 'application/json']),
            '{bad',
        )->assertStatus(400)->assertContent(self::INVALID_BODY);

        // Wrong type for sellingPrice -> 400 plain text (Jackson parse error, not field map).
        $this->postJson('/api/medicines', $this->payload(['sellingPrice' => 'not-a-number']), $this->auth())
            ->assertStatus(400)
            ->assertContent(self::INVALID_BODY);
        $this->postJson('/api/medicines', $this->payload(['sellingPrice' => true]), $this->auth())
            ->assertStatus(400)
            ->assertContent(self::INVALID_BODY);

        // Required constraints -> 400 JSON field map.
        $this->postJson('/api/medicines', ['medicineName' => '   ', 'unit' => null], $this->auth())
            ->assertStatus(400)
            ->assertExactJson([
                'medicineName' => 'Medicine name must not be blank',
                'unit' => 'Unit must not be blank',
            ]);

        // Max length constraints -> 400 JSON field map.
        $this->postJson('/api/medicines', [
            'medicineName' => str_repeat('a', 201),
            'activeIngredient' => str_repeat('b', 201),
            'unit' => str_repeat('c', 51),
            'description' => str_repeat('d', 501),
        ], $this->auth())
            ->assertStatus(400)
            ->assertExactJson([
                'medicineName' => 'Medicine name must not exceed 200 characters',
                'activeIngredient' => 'Active ingredient must not exceed 200 characters',
                'unit' => 'Unit must not exceed 50 characters',
                'description' => 'Description must not exceed 500 characters',
            ]);

        // Negative sellingPrice is allowed (no validation / no DB CHECK).
        $neg = $this->postJson('/api/medicines', $this->payload([
            'medicineName' => 'Negative Price Drug',
            'sellingPrice' => -250.75,
        ]), $this->auth())->assertCreated()->json();
        $this->assertSame(-250.75, $neg['sellingPrice']);
        $this->assertSame(-250.75, $this->getJson('/api/medicines/'.$neg['medicineId'], $this->auth())->assertOk()->json('sellingPrice'));

        // Empty string sellingPrice treated as null: defaults to 0 on create, preserves old value on update.
        $emptyPrice = $this->postJson('/api/medicines', $this->payload([
            'medicineName' => 'Empty Price Drug',
            'sellingPrice' => '',
        ]), $this->auth())->assertCreated()->json();
        $this->assertSame(0, $emptyPrice['sellingPrice']);

        $this->putJson('/api/medicines/'.$neg['medicineId'], $this->payload([
            'medicineName' => 'Negative Price Drug',
            'sellingPrice' => '',
        ]), $this->auth())->assertOk()->assertJsonPath('sellingPrice', -250.75);

        // Out-of-range DECIMAL(15,2) -> 400 DB constraint message.
        $this->postJson('/api/medicines', $this->payload([
            'medicineName' => 'Overflow Price Drug',
            'sellingPrice' => 10000000000000.00,
        ]), $this->auth())
            ->assertStatus(400)
            ->assertContent(self::DB_CONSTRAINT);
    }

    public function test_deactivate_medicine_stock_rules_for_update_query_and_rollback(): void
    {
        // 1. No lots -> allowed, returns 200 with active=false; second delete returns 404.
        $noLots = Medicine::create([
            'medicine_name' => 'No Lot Medicine',
            'unit' => 'Viên',
            'is_active' => 1,
            'selling_price' => '1000.00',
        ]);
        $this->deleteJson('/api/medicines/'.$noLots->medicine_id, [], $this->auth())
            ->assertOk()
            ->assertJsonPath('medicineId', $noLots->medicine_id)
            ->assertJsonPath('active', false);
        $this->assertSame(0, Medicine::find($noLots->medicine_id)->is_active);
        $this->deleteJson('/api/medicines/'.$noLots->medicine_id, [], $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: '.$noLots->medicine_id);

        // 2. Total active stock == 10 (4 non-expired + 6 expired active; inactive lot qty 50 ignored) -> allowed; lots stay active.
        $atLimit = Medicine::create([
            'medicine_name' => 'Stock Ten Medicine',
            'unit' => 'Viên',
            'is_active' => 1,
            'selling_price' => '2000.00',
        ]);
        $validLot = MedicineLot::create([
            'medicine_id' => $atLimit->medicine_id,
            'lot_number' => 'LOT-VALID-4',
            'expiry_date' => '2027-06-01',
            'quantity' => 4,
            'is_active' => 1,
        ]);
        $expiredActiveLot = MedicineLot::create([
            'medicine_id' => $atLimit->medicine_id,
            'lot_number' => 'LOT-EXPIRED-6',
            'expiry_date' => '2025-01-01',
            'quantity' => 6,
            'is_active' => 1,
        ]);
        $inactiveLot = MedicineLot::create([
            'medicine_id' => $atLimit->medicine_id,
            'lot_number' => 'LOT-INACTIVE-50',
            'expiry_date' => '2027-06-01',
            'quantity' => 50,
            'is_active' => 0,
        ]);

        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->deleteJson('/api/medicines/'.$atLimit->medicine_id, [], $this->auth())
            ->assertOk()
            ->assertJsonPath('active', false);
        $queries = array_map(static fn (array $entry): string => strtolower($entry['query']), DB::getQueryLog());
        DB::disableQueryLog();

        $this->assertNotEmpty(array_filter(
            $queries,
            static fn (string $sql): bool => str_contains($sql, 'medicine_lot') && str_contains($sql, 'for update'),
        ));
        $this->assertSame(0, Medicine::find($atLimit->medicine_id)->is_active);
        $this->assertSame(1, $validLot->fresh()->is_active);
        $this->assertSame(1, $expiredActiveLot->fresh()->is_active);
        $this->assertSame(0, $inactiveLot->fresh()->is_active);

        // 3. Total active stock == 11 (5 non-expired + 6 expired active; inactive lot qty 100 ignored) -> blocked 400.
        $overLimit = Medicine::create([
            'medicine_name' => 'Stock Eleven Medicine',
            'unit' => 'Viên',
            'is_active' => 1,
            'selling_price' => '3000.00',
        ]);
        MedicineLot::create([
            'medicine_id' => $overLimit->medicine_id,
            'lot_number' => 'LOT-VALID-5',
            'expiry_date' => '2027-06-01',
            'quantity' => 5,
            'is_active' => 1,
        ]);
        MedicineLot::create([
            'medicine_id' => $overLimit->medicine_id,
            'lot_number' => 'LOT-EXPIRED-6',
            'expiry_date' => '2025-01-01',
            'quantity' => 6,
            'is_active' => 1,
        ]);
        MedicineLot::create([
            'medicine_id' => $overLimit->medicine_id,
            'lot_number' => 'LOT-INACTIVE-100',
            'expiry_date' => '2027-06-01',
            'quantity' => 100,
            'is_active' => 0,
        ]);

        $this->deleteJson('/api/medicines/'.$overLimit->medicine_id, [], $this->auth())
            ->assertStatus(400)
            ->assertContent('Không thể ngừng kinh doanh thuốc này vì số lượng tồn kho (11 đơn vị) lớn hơn mức cho phép (<= 10 đơn vị)');
        $this->assertSame(1, Medicine::find($overLimit->medicine_id)->is_active);

        // 4. Outer transaction rollback reverts deactivation cleanly.
        $rollbackTarget = Medicine::create([
            'medicine_name' => 'Rollback Medicine',
            'unit' => 'Viên',
            'is_active' => 1,
            'selling_price' => '500.00',
        ]);
        try {
            DB::transaction(function () use ($rollbackTarget): void {
                app(MedicineService::class)->deactivateMedicine($rollbackTarget->medicine_id);
                $this->assertSame(0, Medicine::find($rollbackTarget->medicine_id)->is_active);
                throw new RuntimeException('Force rollback');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('Force rollback', $exception->getMessage());
        }
        $this->assertSame(1, Medicine::find($rollbackTarget->medicine_id)->is_active);
    }
}

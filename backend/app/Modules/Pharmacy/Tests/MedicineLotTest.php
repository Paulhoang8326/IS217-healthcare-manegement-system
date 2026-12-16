<?php

namespace App\Modules\Pharmacy\Tests;

use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Modules\Pharmacy\Services\MedicineLotService;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class MedicineLotTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private const DB_CONSTRAINT = 'Request violates database constraints. Please check unique fields, enum values and data types';

    private function createMedicine(string $name, int $isActive = 1): Medicine
    {
        return Medicine::create([
            'medicine_name' => $name,
            'unit' => 'Viên',
            'is_active' => $isActive,
            'selling_price' => '1000.00',
        ]);
    }

    private function payload(int $medicineId, array $overrides = []): array
    {
        return $overrides + [
            'medicineId' => $medicineId,
            'lotNumber' => 'LOT-2026-001',
            'manufacturingDate' => '2026-01-10',
            'expiryDate' => '2027-01-10',
            'quantity' => 100,
            'importPrice' => 5000.5,
            'importDate' => '2026-02-01',
        ];
    }

    public function test_all_endpoints_require_valid_token_and_allow_every_role(): void
    {
        $medicine = $this->createMedicine('Auth Lot Medicine');
        $lot = MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'LOT-AUTH-SEED',
            'expiry_date' => '2027-06-01',
            'quantity' => 20,
            'is_active' => 1,
        ]);
        $id = $lot->medicine_lot_id;

        $this->getJson('/api/medicine-lots')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->getJson("/api/medicine-lots/$id")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson('/api/medicine-lots', $this->payload($medicine->medicine_id))
            ->assertUnauthorized()
            ->assertContent('Missing Authorization Bearer token');
        $this->putJson("/api/medicine-lots/$id", $this->payload($medicine->medicine_id))
            ->assertUnauthorized()
            ->assertContent('Missing Authorization Bearer token');
        $this->deleteJson("/api/medicine-lots/$id")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');

        $this->getJson('/api/medicine-lots', ['Authorization' => 'Bearer invalid.token.value'])
            ->assertUnauthorized()
            ->assertContent('Invalid or expired token');

        foreach (['ADMIN', 'PHARMACIST', 'DOCTOR', 'RECEPTIONIST', 'PATIENT', 'TECHNICIAN', 'ACCOUNTANT'] as $index => $role) {
            $headers = $this->auth($role);
            $createdId = $this->postJson('/api/medicine-lots', $this->payload($medicine->medicine_id, [
                'lotNumber' => "LOT-ROLE-{$role}-{$index}",
            ]), $headers)->assertCreated()->json('medicineLotId');

            $this->getJson('/api/medicine-lots', $headers)->assertOk();
            $this->getJson("/api/medicine-lots/$createdId", $headers)->assertOk();
            $this->putJson("/api/medicine-lots/$createdId", $this->payload($medicine->medicine_id, [
                'lotNumber' => "LOT-ROLE-UPD-{$role}-{$index}",
            ]), $headers)->assertOk();
            $this->deleteJson("/api/medicine-lots/$createdId", [], $headers)
                ->assertOk()
                ->assertJsonPath('active', false);
        }
    }

    public function test_crud_happy_path_ordering_filtering_and_import_date_rules(): void
    {
        $medA = $this->createMedicine('Paracetamol 500mg');
        $medB = $this->createMedicine('Amoxicillin 500mg');
        $inactiveMed = $this->createMedicine('Inactive Drug', 0);

        // 1. Create with explicit importDate, trimmed lotNumber, extra field ignored.
        $created = $this->postJson('/api/medicine-lots', [
            'medicineId' => $medA->medicine_id,
            'lotNumber' => '  LOT-A-MID  ',
            'manufacturingDate' => '2026-01-15',
            'expiryDate' => '2027-06-15',
            'quantity' => 50,
            'importPrice' => 12500.75,
            'importDate' => '2026-02-10',
            'extraField' => 'ignored',
        ], $this->auth('PHARMACIST'))->assertCreated()->json();

        $this->assertSame(
            [
                'medicineLotId',
                'medicineId',
                'medicineName',
                'lotNumber',
                'manufacturingDate',
                'expiryDate',
                'quantity',
                'importPrice',
                'active',
                'importDate',
            ],
            array_keys($created),
        );
        $this->assertSame($medA->medicine_id, $created['medicineId']);
        $this->assertSame('Paracetamol 500mg', $created['medicineName']);
        $this->assertSame('LOT-A-MID', $created['lotNumber']);
        $this->assertSame('2026-01-15', $created['manufacturingDate']);
        $this->assertSame('2027-06-15', $created['expiryDate']);
        $this->assertSame(50, $created['quantity']);
        $this->assertSame(12500.75, $created['importPrice']);
        $this->assertTrue($created['active']);
        $this->assertSame('2026-02-10', $created['importDate']);
        $lotAId = $created['medicineLotId'];

        // 2. Create without importDate (model creating event assigns today()), null optionals, quantity = 0.
        $defaultImportDate = $this->postJson('/api/medicine-lots', [
            'medicineId' => $medA->medicine_id,
            'lotNumber' => 'LOT-A-LATE',
            'manufacturingDate' => null,
            'expiryDate' => '2028-09-01',
            'quantity' => 0,
            'importPrice' => null,
        ], $this->auth('PHARMACIST'))->assertCreated()->json();
        $this->assertNull($defaultImportDate['manufacturingDate']);
        $this->assertNull($defaultImportDate['importPrice']);
        $this->assertSame(0, $defaultImportDate['quantity']);
        $this->assertSame(today()->toDateString(), $defaultImportDate['importDate']);

        // 3. Expired lots are allowed when expiryDate > manufacturingDate or manufacturingDate is null.
        $expiredWithMfg = $this->postJson('/api/medicine-lots', [
            'medicineId' => $medA->medicine_id,
            'lotNumber' => 'LOT-A-EXPIRED',
            'manufacturingDate' => '2020-01-01',
            'expiryDate' => '2020-06-01',
            'quantity' => 10,
            'importPrice' => 0,
            'importDate' => '2020-01-05',
        ], $this->auth('PHARMACIST'))->assertCreated()->json();
        $this->assertSame('2020-06-01', $expiredWithMfg['expiryDate']);
        $this->assertSame(0, $expiredWithMfg['importPrice']);

        $expiredNoMfg = $this->postJson('/api/medicine-lots', [
            'medicineId' => $medB->medicine_id,
            'lotNumber' => 'LOT-B-EXPIRED',
            'manufacturingDate' => null,
            'expiryDate' => '2021-03-15',
            'quantity' => 5,
            'importPrice' => 1000,
        ], $this->auth('PHARMACIST'))->assertCreated()->json();
        $this->assertSame('2021-03-15', $expiredNoMfg['expiryDate']);
        $this->assertSame(1000, $expiredNoMfg['importPrice']);

        // Active lot of an inactive medicine + inactive lot of active medicine (all distinct expiryDates).
        MedicineLot::create([
            'medicine_id' => $inactiveMed->medicine_id,
            'lot_number' => 'LOT-INACTIVE-MED',
            'expiry_date' => '2025-05-01',
            'quantity' => 8,
            'is_active' => 1,
        ]);
        $inactiveLot = MedicineLot::create([
            'medicine_id' => $medA->medicine_id,
            'lot_number' => 'LOT-INACTIVE-ROW',
            'expiry_date' => '2019-01-01',
            'quantity' => 12,
            'is_active' => 0,
        ]);

        // 4. GET list returns only active lots ordered by expiryDate ASC.
        $allLots = $this->getJson('/api/medicine-lots', $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertSame(
            ['LOT-A-EXPIRED', 'LOT-B-EXPIRED', 'LOT-INACTIVE-MED', 'LOT-A-MID', 'LOT-A-LATE'],
            array_column($allLots, 'lotNumber'),
        );

        // Empty medicineId query parameter behaves as null (returns all active lots).
        $emptyParamLots = $this->getJson('/api/medicine-lots?medicineId=', $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertSame(
            ['LOT-A-EXPIRED', 'LOT-B-EXPIRED', 'LOT-INACTIVE-MED', 'LOT-A-MID', 'LOT-A-LATE'],
            array_column($emptyParamLots, 'lotNumber'),
        );

        // Filter by medicineId (active medicine, inactive medicine, and non-existent medicine).
        $medALots = $this->getJson('/api/medicine-lots?medicineId='.$medA->medicine_id, $this->auth())
            ->assertOk()
            ->json();
        $this->assertSame(
            ['LOT-A-EXPIRED', 'LOT-A-MID', 'LOT-A-LATE'],
            array_column($medALots, 'lotNumber'),
        );

        $inactiveMedLots = $this->getJson('/api/medicine-lots?medicineId='.$inactiveMed->medicine_id, $this->auth())
            ->assertOk()
            ->json();
        $this->assertSame(['LOT-INACTIVE-MED'], array_column($inactiveMedLots, 'lotNumber'));

        $this->getJson('/api/medicine-lots?medicineId=999999', $this->auth())
            ->assertOk()
            ->assertExactJson([]);

        // Non-Long medicineId query param returns Spring-style 500 error.
        $this->getJson('/api/medicine-lots?medicineId=abc', $this->auth())
            ->assertStatus(500)
            ->assertContent('An unexpected error occurred: Method parameter \'medicineId\': Failed to convert value of type \'java.lang.String\' to required type \'java.lang.Long\'; For input string: "abc"');

        // 5. GET by id.
        $fetched = $this->getJson("/api/medicine-lots/$lotAId", $this->auth('PATIENT'))->assertOk()->json();
        $this->assertSame($lotAId, $fetched['medicineLotId']);
        $this->assertSame('Paracetamol 500mg', $fetched['medicineName']);
        $this->assertSame(12500.75, $fetched['importPrice']);

        $this->getJson('/api/medicine-lots/999999', $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine lot not found with id: 999999');
        $this->getJson('/api/medicine-lots/'.$inactiveLot->medicine_lot_id, $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine lot not found with id: '.$inactiveLot->medicine_lot_id);
        $this->getJson('/api/medicine-lots/abc', $this->auth())
            ->assertStatus(500)
            ->assertContent('An unexpected error occurred: Method parameter \'id\': Failed to convert value of type \'java.lang.String\' to required type \'java.lang.Long\'; For input string: "abc"');

        // 6. PUT: change medicine, keep importDate when null, clear nullable fields, allow self-update with different case.
        $updated = $this->putJson("/api/medicine-lots/$lotAId", [
            'medicineId' => $medB->medicine_id,
            'lotNumber' => '  lot-a-mid  ',
            'manufacturingDate' => null,
            'expiryDate' => '2027-08-20',
            'quantity' => 75,
            'importPrice' => null,
            'importDate' => null,
        ], $this->auth())->assertOk()->json();
        $this->assertSame($medB->medicine_id, $updated['medicineId']);
        $this->assertSame('Amoxicillin 500mg', $updated['medicineName']);
        $this->assertSame('lot-a-mid', $updated['lotNumber']);
        $this->assertNull($updated['manufacturingDate']);
        $this->assertSame('2027-08-20', $updated['expiryDate']);
        $this->assertSame(75, $updated['quantity']);
        $this->assertNull($updated['importPrice']);
        $this->assertTrue($updated['active']);
        $this->assertSame('2026-02-10', $updated['importDate']);

        // PUT with explicit importDate updates importDate.
        $updatedDate = $this->putJson("/api/medicine-lots/$lotAId", [
            'medicineId' => $medB->medicine_id,
            'lotNumber' => 'LOT-A-MID',
            'manufacturingDate' => '2026-03-01',
            'expiryDate' => '2027-09-01',
            'quantity' => 80,
            'importPrice' => 9500.25,
            'importDate' => '2026-03-05',
        ], $this->auth())->assertOk()->json();
        $this->assertSame('2026-03-05', $updatedDate['importDate']);
        $this->assertSame('2026-03-01', $updatedDate['manufacturingDate']);
        $this->assertSame(9500.25, $updatedDate['importPrice']);

        // 7. DELETE soft-deactivates and returns 200 with MedicineLotResponse; second call returns 404.
        $deactivated = $this->deleteJson("/api/medicine-lots/$lotAId", [], $this->auth())
            ->assertOk()
            ->json();
        $this->assertSame($lotAId, $deactivated['medicineLotId']);
        $this->assertSame('Amoxicillin 500mg', $deactivated['medicineName']);
        $this->assertFalse($deactivated['active']);
        $this->assertSame(0, MedicineLot::find($lotAId)->is_active);

        $this->deleteJson("/api/medicine-lots/$lotAId", [], $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine lot not found with id: '.$lotAId);
    }

    public function test_validation_bad_body_and_business_date_rules(): void
    {
        $medicine = $this->createMedicine('Validation Medicine');

        // Malformed JSON -> 400 plain text.
        $this->call(
            'POST',
            '/api/medicine-lots',
            [],
            [],
            [],
            $this->transformHeadersToServerVars($this->auth() + ['Content-Type' => 'application/json']),
            '{bad',
        )->assertStatus(400)->assertContent(self::INVALID_BODY);

        // Wrong types / invalid date formats -> 400 plain text (Jackson parse error, not field map).
        $badPayloads = [
            $this->payload($medicine->medicine_id, ['medicineId' => 'not-a-long']),
            $this->payload($medicine->medicine_id, ['quantity' => 'ten']),
            $this->payload($medicine->medicine_id, ['importPrice' => 'not-a-number']),
            $this->payload($medicine->medicine_id, ['importPrice' => true]),
            $this->payload($medicine->medicine_id, ['expiryDate' => '2026-02-30']),
            $this->payload($medicine->medicine_id, ['manufacturingDate' => '15-01-2026']),
            $this->payload($medicine->medicine_id, ['importDate' => 'not-a-date']),
        ];
        foreach ($badPayloads as $badPayload) {
            $this->postJson('/api/medicine-lots', $badPayload, $this->auth())
                ->assertStatus(400)
                ->assertContent(self::INVALID_BODY);
        }

        // Required constraints -> 400 JSON field map.
        $this->postJson('/api/medicine-lots', [
            'medicineId' => null,
            'lotNumber' => '   ',
            'expiryDate' => null,
            'quantity' => null,
        ], $this->auth())
            ->assertStatus(400)
            ->assertExactJson([
                'medicineId' => 'Medicine id must not be null',
                'lotNumber' => 'Lot number must not be blank',
                'expiryDate' => 'Expiry date must not be null',
                'quantity' => 'Quantity must not be null',
            ]);

        // Size, Min, DecimalMin constraints -> 400 JSON field map.
        $this->postJson('/api/medicine-lots', $this->payload($medicine->medicine_id, [
            'lotNumber' => str_repeat('L', 101),
            'quantity' => -1,
            'importPrice' => -0.01,
        ]), $this->auth())
            ->assertStatus(400)
            ->assertExactJson([
                'lotNumber' => 'Lot number must not exceed 100 characters',
                'quantity' => 'Quantity must be greater than or equal to 0',
                'importPrice' => 'Import price must be greater than or equal to 0',
            ]);

        // Out-of-range DECIMAL(15,2) -> 400 DB constraint message.
        $this->postJson('/api/medicine-lots', $this->payload($medicine->medicine_id, [
            'lotNumber' => 'LOT-OVERFLOW',
            'importPrice' => 10000000000000.00,
        ]), $this->auth())
            ->assertStatus(400)
            ->assertContent(self::DB_CONSTRAINT);

        // expiryDate == manufacturingDate -> 400 BusinessException text.
        $this->postJson('/api/medicine-lots', $this->payload($medicine->medicine_id, [
            'lotNumber' => 'LOT-SAME-DATE',
            'manufacturingDate' => '2026-05-01',
            'expiryDate' => '2026-05-01',
        ]), $this->auth())
            ->assertStatus(400)
            ->assertContent('Expiry date must be after manufacturing date');

        // expiryDate < manufacturingDate -> 400 BusinessException text.
        $this->postJson('/api/medicine-lots', $this->payload($medicine->medicine_id, [
            'lotNumber' => 'LOT-BEFORE-DATE',
            'manufacturingDate' => '2026-05-02',
            'expiryDate' => '2026-05-01',
        ]), $this->auth())
            ->assertStatus(400)
            ->assertContent('Expiry date must be after manufacturing date');

        // Direct service call checks quantity < 0 (matching MedicineLotServiceImpl.validateMedicineLotRequest).
        try {
            app(MedicineLotService::class)->createMedicineLot($this->payload($medicine->medicine_id, [
                'lotNumber' => 'LOT-NEG-QTY',
                'quantity' => -5,
            ]));
            $this->fail('Expected BusinessException for negative quantity');
        } catch (BusinessException $exception) {
            $this->assertSame('Quantity must be greater than or equal to 0', $exception->getMessage());
        }
    }

    public function test_duplicate_lot_number_and_error_precedence(): void
    {
        $medA = $this->createMedicine('Dup Medicine A');
        $medB = $this->createMedicine('Dup Medicine B');
        $inactiveMed = $this->createMedicine('Dup Inactive Medicine', 0);

        $lotA1Id = $this->postJson('/api/medicine-lots', $this->payload($medA->medicine_id, [
            'lotNumber' => 'LOT-DUP-01',
        ]), $this->auth())->assertCreated()->json('medicineLotId');

        $lotA2Id = $this->postJson('/api/medicine-lots', $this->payload($medA->medicine_id, [
            'lotNumber' => 'LOT-DUP-02',
        ]), $this->auth())->assertCreated()->json('medicineLotId');

        $inactiveLot = MedicineLot::create([
            'medicine_id' => $medA->medicine_id,
            'lot_number' => 'LOT-ARCHIVED',
            'expiry_date' => '2027-06-01',
            'quantity' => 5,
            'is_active' => 0,
        ]);

        // Duplicate with different case & surrounding spaces/control chars in same medicine -> 409.
        $this->postJson('/api/medicine-lots', $this->payload($medA->medicine_id, [
            'lotNumber' => "\t  lot-dup-01 \n",
        ]), $this->auth())
            ->assertStatus(409)
            ->assertContent('Medicine lot number already exists for this medicine');

        // Duplicate colliding with inactive lot of the same medicine -> 409.
        $this->postJson('/api/medicine-lots', $this->payload($medA->medicine_id, [
            'lotNumber' => '  lot-archived  ',
        ]), $this->auth())
            ->assertStatus(409)
            ->assertContent('Medicine lot number already exists for this medicine');

        // Same lotNumber in a DIFFERENT medicine -> 201 succeeds.
        $lotB1Id = $this->postJson('/api/medicine-lots', $this->payload($medB->medicine_id, [
            'lotNumber' => 'LOT-DUP-01',
        ]), $this->auth())->assertCreated()->json('medicineLotId');
        $this->assertNotNull($lotB1Id);

        // Update colliding with another lot in the same medicine -> 409.
        $this->putJson("/api/medicine-lots/$lotA2Id", $this->payload($medA->medicine_id, [
            'lotNumber' => '  lot-dup-01  ',
        ]), $this->auth())
            ->assertStatus(409)
            ->assertContent('Medicine lot number already exists for this medicine');

        // Update switching medicineId and colliding with lot in target medicine -> 409.
        $this->putJson("/api/medicine-lots/$lotA2Id", $this->payload($medB->medicine_id, [
            'lotNumber' => 'lot-dup-01',
        ]), $this->auth())
            ->assertStatus(409)
            ->assertContent('Medicine lot number already exists for this medicine');

        // --- CREATE error precedence: medicine active (404) -> validate (400) -> duplicate (409) ---

        // Non-existent medicine + invalid dates + duplicate lotNumber -> 404 medicine.
        $this->postJson('/api/medicine-lots', $this->payload(999999, [
            'lotNumber' => 'LOT-DUP-01',
            'manufacturingDate' => '2026-06-01',
            'expiryDate' => '2026-06-01',
        ]), $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: 999999');

        // Inactive medicine + invalid dates + duplicate lotNumber -> 404 medicine.
        $this->postJson('/api/medicine-lots', $this->payload($inactiveMed->medicine_id, [
            'lotNumber' => 'LOT-DUP-01',
            'manufacturingDate' => '2026-06-01',
            'expiryDate' => '2026-05-01',
        ]), $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: '.$inactiveMed->medicine_id);

        // Active medicine + invalid dates + duplicate lotNumber -> 400 expiryDate before/equal manufacturingDate.
        $this->postJson('/api/medicine-lots', $this->payload($medA->medicine_id, [
            'lotNumber' => 'LOT-DUP-01',
            'manufacturingDate' => '2026-06-01',
            'expiryDate' => '2026-06-01',
        ]), $this->auth())
            ->assertStatus(400)
            ->assertContent('Expiry date must be after manufacturing date');

        // --- UPDATE error precedence: lot active (404) -> medicine active (404) -> validate (400) -> duplicate (409) ---

        // Non-existent lot + non-existent medicine + invalid dates + duplicate -> 404 lot.
        $this->putJson('/api/medicine-lots/999999', $this->payload(888888, [
            'lotNumber' => 'LOT-DUP-01',
            'manufacturingDate' => '2026-06-01',
            'expiryDate' => '2026-06-01',
        ]), $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine lot not found with id: 999999');

        // Inactive lot + non-existent medicine + invalid dates + duplicate -> 404 lot.
        $this->putJson('/api/medicine-lots/'.$inactiveLot->medicine_lot_id, $this->payload(888888, [
            'lotNumber' => 'LOT-DUP-01',
            'manufacturingDate' => '2026-06-01',
            'expiryDate' => '2026-06-01',
        ]), $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine lot not found with id: '.$inactiveLot->medicine_lot_id);

        // Active lot + non-existent medicine + invalid dates + duplicate -> 404 medicine.
        $this->putJson("/api/medicine-lots/$lotA2Id", $this->payload(888888, [
            'lotNumber' => 'LOT-DUP-01',
            'manufacturingDate' => '2026-06-01',
            'expiryDate' => '2026-06-01',
        ]), $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: 888888');

        // Active lot + inactive medicine + invalid dates + duplicate -> 404 medicine.
        $this->putJson("/api/medicine-lots/$lotA2Id", $this->payload($inactiveMed->medicine_id, [
            'lotNumber' => 'LOT-DUP-01',
            'manufacturingDate' => '2026-06-01',
            'expiryDate' => '2026-06-01',
        ]), $this->auth())
            ->assertNotFound()
            ->assertContent('Medicine not found with id: '.$inactiveMed->medicine_id);

        // Active lot + active medicine + invalid dates + duplicate -> 400 expiryDate before/equal manufacturingDate.
        $this->putJson("/api/medicine-lots/$lotA2Id", $this->payload($medA->medicine_id, [
            'lotNumber' => 'LOT-DUP-01',
            'manufacturingDate' => '2026-06-01',
            'expiryDate' => '2026-05-31',
        ]), $this->auth())
            ->assertStatus(400)
            ->assertContent('Expiry date must be after manufacturing date');

        $this->assertNotNull(MedicineLot::find($lotA1Id));
    }

    public function test_transaction_rollback_reverts_create_update_and_deactivate(): void
    {
        $medicine = $this->createMedicine('Rollback Lot Medicine');
        $service = app(MedicineLotService::class);

        // 1. Rollback create.
        try {
            DB::transaction(function () use ($service, $medicine): void {
                $created = $service->createMedicineLot($this->payload($medicine->medicine_id, [
                    'lotNumber' => 'LOT-ROLLBACK-CREATE',
                ]));
                $this->assertNotNull(MedicineLot::find($created['medicineLotId']));
                throw new RuntimeException('Force rollback create');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('Force rollback create', $exception->getMessage());
        }
        $this->assertFalse(MedicineLot::where('lot_number', 'LOT-ROLLBACK-CREATE')->exists());

        // 2. Rollback update and deactivate.
        $existing = MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'LOT-ROLLBACK-ORIG',
            'expiry_date' => '2027-10-01',
            'quantity' => 30,
            'is_active' => 1,
        ]);

        try {
            DB::transaction(function () use ($service, $existing, $medicine): void {
                $service->updateMedicineLot($existing->medicine_lot_id, $this->payload($medicine->medicine_id, [
                    'lotNumber' => 'LOT-ROLLBACK-CHANGED',
                    'quantity' => 99,
                ]));
                $this->assertSame('LOT-ROLLBACK-CHANGED', MedicineLot::find($existing->medicine_lot_id)->lot_number);
                throw new RuntimeException('Force rollback update');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('Force rollback update', $exception->getMessage());
        }
        $this->assertSame('LOT-ROLLBACK-ORIG', $existing->fresh()->lot_number);
        $this->assertSame(30, $existing->fresh()->quantity);

        try {
            DB::transaction(function () use ($service, $existing): void {
                $service->deactivateMedicineLot($existing->medicine_lot_id);
                $this->assertSame(0, MedicineLot::find($existing->medicine_lot_id)->is_active);
                throw new RuntimeException('Force rollback deactivate');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('Force rollback deactivate', $exception->getMessage());
        }
        $this->assertSame(1, $existing->fresh()->is_active);
    }
}

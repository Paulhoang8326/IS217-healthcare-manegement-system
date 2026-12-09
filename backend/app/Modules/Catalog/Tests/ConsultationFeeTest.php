<?php

namespace App\Modules\Catalog\Tests;

use App\Models\ConsultationFee;
use App\Models\Specialty;
use App\Modules\Catalog\Services\ConsultationFeeService;
use App\Shared\Support\JavaDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class ConsultationFeeTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private const DB_CONSTRAINT = 'Request violates database constraints. Please check unique fields, enum values and data types';

    private const FORBIDDEN = 'You do not have permission to perform this action';

    private const ALL_ROLES = ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT', 'ACCOUNTANT', 'TECHNICIAN', 'PHARMACIST'];

    private function payload(int $specialtyId, array $overrides = []): array
    {
        return $overrides + [
            'feeCode' => 'FEE-CARDIO-1',
            'feeName' => 'Cardiology Consultation',
            'specialtyId' => $specialtyId,
            'price' => 200000.5,
        ];
    }

    public function test_authentication_and_seven_role_authorization_matrix(): void
    {
        $specialty = Specialty::create([
            'specialty_code' => 'AUTH-CF-SPEC',
            'specialty_name' => 'Auth Fee Specialty',
            'is_active' => 1,
        ]);
        $fee = ConsultationFee::create([
            'fee_code' => 'AUTH-CF',
            'fee_name' => 'Auth Fee',
            'specialty' => $specialty->specialty_name,
            'specialty_id' => $specialty->specialty_id,
            'price' => '100000.00',
            'is_active' => 1,
        ]);
        $id = $fee->fee_id;

        $this->getJson('/api/consultation-fees')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->getJson("/api/consultation-fees/$id")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson('/api/consultation-fees', $this->payload($specialty->specialty_id))->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->putJson("/api/consultation-fees/$id", $this->payload($specialty->specialty_id))->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->patchJson("/api/consultation-fees/$id/deactivate")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');

        $this->getJson('/api/consultation-fees', ['Authorization' => 'Bearer invalid.token.value'])
            ->assertUnauthorized()
            ->assertContent('Invalid or expired token');

        // GET allows PATIENT but excludes TECHNICIAN; write allows ADMIN & TECHNICIAN.
        $readAllowed = ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT'];
        $writeAllowed = ['ADMIN', 'TECHNICIAN'];

        foreach (self::ALL_ROLES as $index => $role) {
            $headers = $this->auth($role);

            $getAllResponse = $this->getJson('/api/consultation-fees', $headers);
            $getByIdResponse = $this->getJson("/api/consultation-fees/$id", $headers);
            if (in_array($role, $readAllowed, true)) {
                $getAllResponse->assertOk();
                $getByIdResponse->assertOk();
            } else {
                $getAllResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $getByIdResponse->assertForbidden()->assertContent(self::FORBIDDEN);
            }

            $createResponse = $this->postJson('/api/consultation-fees', $this->payload($specialty->specialty_id, [
                'feeCode' => "ROLE-FEE-{$index}",
                'feeName' => "Role Fee {$role}",
            ]), $headers);
            $updateResponse = $this->putJson("/api/consultation-fees/$id", $this->payload($specialty->specialty_id, [
                'feeCode' => "AUTH-CF-UPD-{$index}",
                'feeName' => "Auth Fee Updated {$index}",
            ]), $headers);
            $deactivateResponse = $this->patchJson("/api/consultation-fees/$id/deactivate", [], $headers);

            if (in_array($role, $writeAllowed, true)) {
                $createResponse->assertCreated();
                $updateResponse->assertOk();
                $deactivateResponse->assertOk();
            } else {
                $createResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $updateResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $deactivateResponse->assertForbidden()->assertContent(self::FORBIDDEN);
            }
        }
    }

    public function test_crud_multiple_fees_per_specialty_inactive_behavior_and_updated_at_parity(): void
    {
        $cardio = Specialty::create([
            'specialty_code' => 'CARDIO',
            'specialty_name' => 'Cardiology',
            'is_active' => 1,
        ]);
        $neuro = Specialty::create([
            'specialty_code' => 'NEURO',
            'specialty_name' => 'Neurology',
            'is_active' => 1,
        ]);

        $created = $this->postJson('/api/consultation-fees', [
            'feeCode' => '  FEE-C1  ',
            'feeName' => '  Cardiology Standard  ',
            'specialtyId' => $cardio->specialty_id,
            'price' => 250000.5,
            'extraField' => 'ignored',
        ], $this->auth('TECHNICIAN'))->assertCreated()->json();

        $this->assertSame(
            [
                'feeId',
                'feeCode',
                'feeName',
                'specialty',
                'specialtyId',
                'specialtyCode',
                'specialtyName',
                'price',
                'active',
                'createdAt',
                'updatedAt',
            ],
            array_keys($created),
        );
        $this->assertSame('FEE-C1', $created['feeCode']);
        $this->assertSame('Cardiology Standard', $created['feeName']);
        $this->assertSame('Cardiology', $created['specialty']);
        $this->assertSame($cardio->specialty_id, $created['specialtyId']);
        $this->assertSame('CARDIO', $created['specialtyCode']);
        $this->assertSame('Cardiology', $created['specialtyName']);
        $this->assertSame(250000.5, $created['price']);
        $this->assertTrue($created['active']);
        $this->assertSame('2026-11-17T09:00:00', $created['createdAt']);
        $this->assertNull($created['updatedAt']);

        $dbCreated = ConsultationFee::find($created['feeId']);
        $this->assertSame($cardio->specialty_id, $dbCreated->specialty_id);
        $this->assertSame('Cardiology', $dbCreated->specialty);
        $this->assertNull($dbCreated->updated_at);

        // Multiple fees can reference the same specialty (V29 removed unique constraint); price 0 is allowed.
        $secondForSameSpecialty = $this->postJson('/api/consultation-fees', [
            'feeCode' => 'FEE-C2',
            'feeName' => 'Cardiology Follow-up',
            'specialtyId' => $cardio->specialty_id,
            'price' => 0,
        ], $this->auth('ADMIN'))->assertCreated()->json();
        $this->assertSame($cardio->specialty_id, $secondForSameSpecialty['specialtyId']);
        $this->assertSame(0, $secondForSameSpecialty['price']);

        // First PUT: response returns old updatedAt (null), DB stores now() and syncs specialty_id + specialty text.
        Carbon::setTestNow(Carbon::parse('2026-11-17 10:00:00'));
        $firstUpdate = $this->putJson('/api/consultation-fees/'.$created['feeId'], [
            'feeCode' => '  FEE-N1  ',
            'feeName' => '  Neurology VIP  ',
            'specialtyId' => $neuro->specialty_id,
            'price' => 400000,
        ], $this->auth('TECHNICIAN'))->assertOk()->json();

        $this->assertSame('FEE-N1', $firstUpdate['feeCode']);
        $this->assertSame('Neurology VIP', $firstUpdate['feeName']);
        $this->assertSame('Neurology', $firstUpdate['specialty']);
        $this->assertSame($neuro->specialty_id, $firstUpdate['specialtyId']);
        $this->assertSame('NEURO', $firstUpdate['specialtyCode']);
        $this->assertSame('Neurology', $firstUpdate['specialtyName']);
        $this->assertSame(400000, $firstUpdate['price']);
        $this->assertNull($firstUpdate['updatedAt']);

        $dbFirstUpdate = ConsultationFee::find($created['feeId']);
        $this->assertSame($neuro->specialty_id, $dbFirstUpdate->specialty_id);
        $this->assertSame('Neurology', $dbFirstUpdate->specialty);
        $this->assertSame('2026-11-17T10:00:00', JavaDate::localDateTime($dbFirstUpdate->getAttribute('updated_at')));

        // Subsequent GET reflects DB updated_at.
        $this->getJson('/api/consultation-fees/'.$created['feeId'], $this->auth('PATIENT'))
            ->assertOk()
            ->assertJsonPath('updatedAt', '2026-11-17T10:00:00');

        // Second PUT: response returns previous updatedAt (10:00:00), DB stores 11:00:00.
        Carbon::setTestNow(Carbon::parse('2026-11-17 11:00:00'));
        $secondUpdate = $this->putJson('/api/consultation-fees/'.$created['feeId'], [
            'feeCode' => 'FEE-N1-V2',
            'feeName' => 'Neurology VIP Plus',
            'specialtyId' => $neuro->specialty_id,
            'price' => 450000,
        ], $this->auth('ADMIN'))->assertOk()->json();
        $this->assertSame('2026-11-17T10:00:00', $secondUpdate['updatedAt']);
        $this->assertSame(
            '2026-11-17T11:00:00',
            JavaDate::localDateTime(ConsultationFee::find($created['feeId'])->getAttribute('updated_at')),
        );

        // PATCH deactivate: response returns previous updatedAt (11:00:00), DB stores 12:00:00 and is_active = 0.
        Carbon::setTestNow(Carbon::parse('2026-11-17 12:00:00'));
        $deactivated = $this->patchJson('/api/consultation-fees/'.$created['feeId'].'/deactivate', [], $this->auth('TECHNICIAN'))
            ->assertOk()
            ->json();
        $this->assertFalse($deactivated['active']);
        $this->assertSame('2026-11-17T11:00:00', $deactivated['updatedAt']);
        $dbAfterDeactivate = ConsultationFee::find($created['feeId']);
        $this->assertSame(0, $dbAfterDeactivate->is_active);
        $this->assertSame('2026-11-17T12:00:00', JavaDate::localDateTime($dbAfterDeactivate->getAttribute('updated_at')));

        // Inactive fee still returns 200 on GET, re-PATCH deactivate, and PUT (stays inactive).
        $this->getJson('/api/consultation-fees/'.$created['feeId'], $this->auth('PATIENT'))
            ->assertOk()
            ->assertJsonPath('active', false)
            ->assertJsonPath('updatedAt', '2026-11-17T12:00:00');

        Carbon::setTestNow(Carbon::parse('2026-11-17 13:00:00'));
        $reDeactivated = $this->patchJson('/api/consultation-fees/'.$created['feeId'].'/deactivate', [], $this->auth('ADMIN'))
            ->assertOk()
            ->json();
        $this->assertFalse($reDeactivated['active']);
        $this->assertSame('2026-11-17T12:00:00', $reDeactivated['updatedAt']);
        $this->assertSame(
            '2026-11-17T12:00:00',
            JavaDate::localDateTime(ConsultationFee::find($created['feeId'])->getAttribute('updated_at')),
        );

        Carbon::setTestNow(Carbon::parse('2026-11-17 14:00:00'));
        $updatedInactive = $this->putJson('/api/consultation-fees/'.$created['feeId'], [
            'feeCode' => 'FEE-N1-INACTIVE-UPD',
            'feeName' => 'Neurology Inactive Updated',
            'specialtyId' => $cardio->specialty_id,
            'price' => 350000,
        ], $this->auth('ADMIN'))->assertOk()->json();
        $this->assertFalse($updatedInactive['active']);
        $this->assertSame('2026-11-17T12:00:00', $updatedInactive['updatedAt']);
        $this->assertSame(
            '2026-11-17T14:00:00',
            JavaDate::localDateTime(ConsultationFee::find($created['feeId'])->getAttribute('updated_at')),
        );

        // First deactivate on a fresh fee: response updatedAt is null, DB stores now().
        Carbon::setTestNow(Carbon::parse('2026-11-17 15:00:00'));
        $freshDeactivated = $this->patchJson('/api/consultation-fees/'.$secondForSameSpecialty['feeId'].'/deactivate', [], $this->auth('ADMIN'))
            ->assertOk()
            ->json();
        $this->assertFalse($freshDeactivated['active']);
        $this->assertNull($freshDeactivated['updatedAt']);
        $this->assertSame(
            '2026-11-17T15:00:00',
            JavaDate::localDateTime(ConsultationFee::find($secondForSameSpecialty['feeId'])->getAttribute('updated_at')),
        );
    }

    public function test_ordering_by_specialty_text_then_fee_name_and_legacy_null_specialty_ref(): void
    {
        $alphaSpec = Specialty::create([
            'specialty_code' => 'ALPHA',
            'specialty_name' => 'Alpha Specialty',
            'is_active' => 1,
        ]);
        $gammaSpec = Specialty::create([
            'specialty_code' => 'GAMMA',
            'specialty_name' => 'Gamma Specialty',
            'is_active' => 1,
        ]);

        // Create two fees under Alpha Specialty (one inactive) with distinct fee names.
        $alphaZ = $this->postJson('/api/consultation-fees', [
            'feeCode' => 'FEE-A-Z',
            'feeName' => 'Zebra Visit',
            'specialtyId' => $alphaSpec->specialty_id,
            'price' => 100000,
        ], $this->auth('ADMIN'))->assertCreated()->json();

        $alphaA = $this->postJson('/api/consultation-fees', [
            'feeCode' => 'FEE-A-A',
            'feeName' => 'Acorn Visit',
            'specialtyId' => $alphaSpec->specialty_id,
            'price' => 120000,
        ], $this->auth('ADMIN'))->assertCreated()->json();
        $this->patchJson('/api/consultation-fees/'.$alphaA['feeId'].'/deactivate', [], $this->auth('ADMIN'))->assertOk();

        // Legacy row with specialty_id = null and specialty text = 'Beta Legacy'.
        $legacy = ConsultationFee::create([
            'fee_code' => 'FEE-LEGACY',
            'fee_name' => 'Legacy Visit',
            'specialty' => 'Beta Legacy',
            'specialty_id' => null,
            'price' => '90000.00',
            'is_active' => 1,
        ]);

        // Fee under Gamma Specialty.
        $this->postJson('/api/consultation-fees', [
            'feeCode' => 'FEE-G-1',
            'feeName' => 'General Visit',
            'specialtyId' => $gammaSpec->specialty_id,
            'price' => 180000,
        ], $this->auth('ADMIN'))->assertCreated();

        // Rename Alpha Specialty to 'Zeta Renamed' via Specialty API:
        // consultation_fee.specialty column keeps 'Alpha Specialty', while specialtyRef.specialty_name is now 'Zeta Renamed'.
        $this->putJson('/api/specialties/'.$alphaSpec->specialty_id, [
            'specialtyCode' => 'ALPHA',
            'specialtyName' => 'Zeta Renamed',
        ], $this->auth('ADMIN'))->assertOk();

        // List includes inactive rows, sorts by consultation_fee.specialty text column ASC then fee_name ASC
        // ('Alpha Specialty' < 'Beta Legacy' < 'Gamma Specialty' < 'Test specialty' from setUp).
        $list = $this->getJson('/api/consultation-fees', $this->auth('PATIENT'))->assertOk()->json();
        $this->assertSame(
            ['FEE-A-A', 'FEE-A-Z', 'FEE-LEGACY', 'FEE-G-1', 'TEST-FEE'],
            array_column($list, 'feeCode'),
        );

        // Renamed specialtyRef is reflected in response fields even though SQL sorted by old text column 'Alpha Specialty'.
        $this->assertSame('Zeta Renamed', $list[0]['specialty']);
        $this->assertSame('Zeta Renamed', $list[0]['specialtyName']);
        $this->assertFalse($list[0]['active']);
        $this->assertSame('Zeta Renamed', $list[1]['specialty']);
        $this->assertSame($alphaZ['feeId'], $list[1]['feeId']);

        // Legacy row (specialty_id = null): specialty falls back to text column, specialtyId/Code/Name are null.
        $this->assertSame('Beta Legacy', $list[2]['specialty']);
        $this->assertNull($list[2]['specialtyId']);
        $this->assertNull($list[2]['specialtyCode']);
        $this->assertNull($list[2]['specialtyName']);

        $legacyDetail = $this->getJson('/api/consultation-fees/'.$legacy->fee_id, $this->auth('DOCTOR'))
            ->assertOk()
            ->json();
        $this->assertSame('Beta Legacy', $legacyDetail['specialty']);
        $this->assertNull($legacyDetail['specialtyId']);
        $this->assertNull($legacyDetail['specialtyCode']);
        $this->assertNull($legacyDetail['specialtyName']);
    }

    public function test_duplicates_specialty_checks_and_overlapping_error_precedence(): void
    {
        $activeSpec = Specialty::create([
            'specialty_code' => 'ACT-SPEC',
            'specialty_name' => 'Active Specialty',
            'is_active' => 1,
        ]);
        $inactiveSpec = Specialty::create([
            'specialty_code' => 'INACT-SPEC',
            'specialty_name' => 'Inactive Specialty',
            'is_active' => 0,
        ]);

        $feeA = ConsultationFee::create([
            'fee_code' => 'CODE-A',
            'fee_name' => 'Fee A',
            'specialty' => $activeSpec->specialty_name,
            'specialty_id' => $activeSpec->specialty_id,
            'price' => '100000.00',
            'is_active' => 1,
        ]);
        ConsultationFee::create([
            'fee_code' => 'CODE-B',
            'fee_name' => 'Fee B Inactive',
            'specialty' => $activeSpec->specialty_name,
            'specialty_id' => $activeSpec->specialty_id,
            'price' => '110000.00',
            'is_active' => 0,
        ]);

        // Missing fee ID -> 404.
        $this->getJson('/api/consultation-fees/999999', $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Consultation fee not found with id: 999999');
        $this->patchJson('/api/consultation-fees/999999/deactivate', [], $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Consultation fee not found with id: 999999');

        // Create: missing specialty -> 404; inactive specialty -> same 404 message.
        $this->postJson('/api/consultation-fees', $this->payload(999999, [
            'feeCode' => 'NEW-1',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Specialty not found with id: 999999');

        $this->postJson('/api/consultation-fees', $this->payload($inactiveSpec->specialty_id, [
            'feeCode' => 'NEW-2',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Specialty not found with id: '.$inactiveSpec->specialty_id);

        // Create overlapping error: missing or inactive specialty + duplicate feeCode -> 404 specialty before 409 feeCode.
        $this->postJson('/api/consultation-fees', $this->payload(999999, [
            'feeCode' => '  code-a  ',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Specialty not found with id: 999999');

        $this->postJson('/api/consultation-fees', $this->payload($inactiveSpec->specialty_id, [
            'feeCode' => '  code-a  ',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Specialty not found with id: '.$inactiveSpec->specialty_id);

        // Create duplicate feeCode (active & inactive, case-insensitive + trimmed) -> 409.
        $this->postJson('/api/consultation-fees', $this->payload($activeSpec->specialty_id, [
            'feeCode' => '  code-a  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Consultation fee code already exists');

        $this->postJson('/api/consultation-fees', $this->payload($activeSpec->specialty_id, [
            'feeCode' => '  code-b  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Consultation fee code already exists');

        // Update overlapping error 1: missing fee + missing specialty + duplicate feeCode -> 404 fee first.
        $this->putJson('/api/consultation-fees/999999', $this->payload(888888, [
            'feeCode' => 'code-b',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Consultation fee not found with id: 999999');

        // Update overlapping error 2: existing fee + missing/inactive specialty + duplicate feeCode -> 404 specialty second.
        $this->putJson('/api/consultation-fees/'.$feeA->fee_id, $this->payload(888888, [
            'feeCode' => 'code-b',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Specialty not found with id: 888888');

        $this->putJson('/api/consultation-fees/'.$feeA->fee_id, $this->payload($inactiveSpec->specialty_id, [
            'feeCode' => 'code-b',
        ]), $this->auth('ADMIN'))->assertNotFound()->assertContent('Specialty not found with id: '.$inactiveSpec->specialty_id);

        // Update overlapping error 3: existing fee + active specialty + duplicate feeCode -> 409 third.
        $this->putJson('/api/consultation-fees/'.$feeA->fee_id, $this->payload($activeSpec->specialty_id, [
            'feeCode' => '  code-b  ',
        ]), $this->auth('ADMIN'))->assertConflict()->assertContent('Consultation fee code already exists');

        // Self-update keeping same feeCode (different case/spaces) -> 200.
        $this->putJson('/api/consultation-fees/'.$feeA->fee_id, $this->payload($activeSpec->specialty_id, [
            'feeCode' => '  code-a  ',
            'feeName' => 'Fee A Self Updated',
        ]), $this->auth('ADMIN'))
            ->assertOk()
            ->assertJsonPath('feeCode', 'code-a')
            ->assertJsonPath('feeName', 'Fee A Self Updated');
    }

    public function test_validation_malformed_body_db_constraint_path_mismatch_and_transaction_rollback(): void
    {
        $headers = $this->auth('ADMIN');
        $specialty = Specialty::create([
            'specialty_code' => 'VAL-SPEC',
            'specialty_name' => 'Validation Specialty',
            'is_active' => 1,
        ]);

        // Malformed JSON and wrong types -> 400 plain text.
        $this->call('POST', '/api/consultation-fees', [], [], [], [
            'HTTP_AUTHORIZATION' => $headers['Authorization'],
            'CONTENT_TYPE' => 'application/json',
        ], '{bad-json')->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/consultation-fees', [
            'feeCode' => 'F-1',
            'feeName' => 'Fee 1',
            'specialtyId' => 'not-a-long',
            'price' => 10000,
        ], $headers)->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/consultation-fees', [
            'feeCode' => 'F-1',
            'feeName' => 'Fee 1',
            'specialtyId' => $specialty->specialty_id,
            'price' => 'not-a-decimal',
        ], $headers)->assertStatus(400)->assertContent(self::INVALID_BODY);

        // Blank / null fields -> 400 JSON map.
        $this->postJson('/api/consultation-fees', [
            'feeCode' => '   ',
            'feeName' => '',
            'specialtyId' => null,
            'price' => null,
        ], $headers)->assertStatus(400)->assertExactJson([
            'feeCode' => 'Fee code must not be blank',
            'feeName' => 'Fee name must not be blank',
            'specialtyId' => 'Specialty id must not be null',
            'price' => 'Price must not be null',
        ]);

        // Max length & negative price -> 400 JSON map.
        $this->postJson('/api/consultation-fees', [
            'feeCode' => str_repeat('a', 51),
            'feeName' => str_repeat('b', 201),
            'specialtyId' => $specialty->specialty_id,
            'price' => -0.01,
        ], $headers)->assertStatus(400)->assertExactJson([
            'feeCode' => 'Fee code must not exceed 50 characters',
            'feeName' => 'Fee name must not exceed 200 characters',
            'price' => 'Price must be greater than or equal to 0',
        ]);

        // Out-of-range DECIMAL(15,2) -> 400 DB constraint message.
        $this->postJson('/api/consultation-fees', $this->payload($specialty->specialty_id, [
            'feeCode' => 'OVERFLOW-PRICE',
            'price' => 10000000000000.00,
        ]), $headers)->assertStatus(400)->assertContent(self::DB_CONSTRAINT);

        // Non-numeric path id -> 500 general handler.
        $this->getJson('/api/consultation-fees/abc', $headers)
            ->assertStatus(500)
            ->assertSee('An unexpected error occurred:');

        // Transaction rollback check.
        try {
            DB::transaction(function () use ($specialty): void {
                app(ConsultationFeeService::class)->create([
                    'feeCode' => 'ROLLBACK-FEE',
                    'feeName' => 'Rollback Fee',
                    'specialtyId' => $specialty->specialty_id,
                    'price' => '50000',
                ]);
                $this->assertTrue(ConsultationFee::where('fee_code', 'ROLLBACK-FEE')->exists());
                throw new RuntimeException('Force rollback');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('Force rollback', $exception->getMessage());
        }

        $this->assertFalse(ConsultationFee::where('fee_code', 'ROLLBACK-FEE')->exists());
    }
}

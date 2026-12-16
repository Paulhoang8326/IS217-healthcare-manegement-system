<?php

namespace App\Modules\Catalog\Tests;

use App\Models\Specialty;
use App\Modules\Catalog\Services\SpecialtyService;
use App\Shared\Support\JavaDate;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Shared\PersonOneModuleTestCase;

class SpecialtyTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private const FORBIDDEN = 'You do not have permission to perform this action';

    private const ALL_ROLES = ['ADMIN', 'RECEPTIONIST', 'DOCTOR', 'PATIENT', 'ACCOUNTANT', 'TECHNICIAN', 'PHARMACIST'];

    private function payload(array $overrides = []): array
    {
        return $overrides + [
            'specialtyCode' => 'CARDIO',
            'specialtyName' => 'Cardiology',
        ];
    }

    public function test_create_specialty_binds_after_authentication_before_authorization(): void
    {
        $url = '/api/specialties';
        $headers = $this->auth('TECHNICIAN');
        $this->call('POST', $url, [], [], [], ['CONTENT_TYPE' => 'application/json'], '{')->assertUnauthorized();
        $this->call('POST', $url, [], [], [], $this->transformHeadersToServerVars($headers + ['Content-Type' => 'application/json']), '{')
            ->assertBadRequest()->assertContent(self::INVALID_BODY);
        $this->postJson($url, $this->payload(['specialtyCode' => '']), $headers)
            ->assertBadRequest()->assertExactJson(['specialtyCode' => 'Specialty code must not be blank']);
        $this->postJson($url, $this->payload(), $headers)->assertForbidden()->assertContent(self::FORBIDDEN);
        $this->assertDatabaseMissing('specialty', ['specialty_code' => 'CARDIO']);
    }

    public function test_authentication_and_seven_role_authorization_matrix(): void
    {
        $specialty = Specialty::create([
            'specialty_code' => 'AUTH-SPEC',
            'specialty_name' => 'Auth Specialty',
            'is_active' => 1,
        ]);
        $id = $specialty->specialty_id;

        $this->getJson('/api/specialties')->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->getJson("/api/specialties/$id")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson('/api/specialties', $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->putJson("/api/specialties/$id", $this->payload())->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->patchJson("/api/specialties/$id/deactivate")->assertUnauthorized()->assertContent('Missing Authorization Bearer token');

        $this->getJson('/api/specialties', ['Authorization' => 'Bearer invalid.token.value'])
            ->assertUnauthorized()
            ->assertContent('Invalid or expired token');

        $readAllowed = ['ADMIN', 'RECEPTIONIST', 'DOCTOR'];
        $writeAllowed = ['ADMIN'];

        foreach (self::ALL_ROLES as $index => $role) {
            $headers = $this->auth($role);

            $getAllResponse = $this->getJson('/api/specialties', $headers);
            $getByIdResponse = $this->getJson("/api/specialties/$id", $headers);
            if (in_array($role, $readAllowed, true)) {
                $getAllResponse->assertOk();
                $getByIdResponse->assertOk();
            } else {
                $getAllResponse->assertForbidden()->assertContent(self::FORBIDDEN);
                $getByIdResponse->assertForbidden()->assertContent(self::FORBIDDEN);
            }

            $createResponse = $this->postJson('/api/specialties', $this->payload([
                'specialtyCode' => "ROLE-SPEC-{$index}",
                'specialtyName' => "Role Specialty {$role}",
            ]), $headers);
            $updateResponse = $this->putJson("/api/specialties/$id", $this->payload([
                'specialtyCode' => "AUTH-SPEC-UPD-{$index}",
                'specialtyName' => "Auth Specialty Updated {$index}",
            ]), $headers);
            $deactivateResponse = $this->patchJson("/api/specialties/$id/deactivate", [], $headers);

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

    public function test_crud_ordering_inactive_behavior_and_updated_at_parity(): void
    {
        $created = $this->postJson('/api/specialties', [
            'specialtyCode' => '  CARDIO  ',
            'specialtyName' => '  Cardiology  ',
            'extraField' => 'ignored',
        ], $this->auth('ADMIN'))->assertCreated()->json();

        $this->assertSame(
            ['specialtyId', 'specialtyCode', 'specialtyName', 'active', 'createdAt', 'updatedAt'],
            array_keys($created),
        );
        $this->assertSame('CARDIO', $created['specialtyCode']);
        $this->assertSame('Cardiology', $created['specialtyName']);
        $this->assertTrue($created['active']);
        $this->assertSame('2026-11-17T09:00:00', $created['createdAt']);
        $this->assertNull($created['updatedAt']);
        $this->assertNull(Specialty::find($created['specialtyId'])->updated_at);

        $inactive = Specialty::create([
            'specialty_code' => 'DERM',
            'specialty_name' => 'Dermatology',
            'is_active' => 0,
        ]);
        $neuro = Specialty::create([
            'specialty_code' => 'NEURO',
            'specialty_name' => 'Neurology',
            'is_active' => 1,
        ]);

        // List includes both active and inactive rows, sorted by specialtyName ASC (includes 'Test specialty' from setUp).
        $list = $this->getJson('/api/specialties', $this->auth('DOCTOR'))->assertOk()->json();
        $this->assertSame(
            ['Cardiology', 'Dermatology', 'Neurology', 'Test specialty'],
            array_column($list, 'specialtyName'),
        );
        $this->assertSame(
            [true, false, true, true],
            array_column($list, 'active'),
        );

        // First PUT: response returns old updatedAt (null), while DB persists now().
        Carbon::setTestNow(Carbon::parse('2026-11-17 10:00:00'));
        $firstUpdate = $this->putJson('/api/specialties/'.$created['specialtyId'], [
            'specialtyCode' => '  CARDIO-V2  ',
            'specialtyName' => '  Cardiology Clinic  ',
        ], $this->auth('ADMIN'))->assertOk()->json();

        $this->assertSame('CARDIO-V2', $firstUpdate['specialtyCode']);
        $this->assertSame('Cardiology Clinic', $firstUpdate['specialtyName']);
        $this->assertSame('2026-11-17T09:00:00', $firstUpdate['createdAt']);
        $this->assertNull($firstUpdate['updatedAt']);
        $this->assertSame(
            '2026-11-17T10:00:00',
            JavaDate::localDateTime(Specialty::find($created['specialtyId'])->getAttribute('updated_at')),
        );

        // Subsequent GET reflects DB updated_at.
        $this->getJson('/api/specialties/'.$created['specialtyId'], $this->auth('RECEPTIONIST'))
            ->assertOk()
            ->assertJsonPath('updatedAt', '2026-11-17T10:00:00');

        // Second PUT: response returns previous updatedAt (10:00:00), DB stores 11:00:00.
        Carbon::setTestNow(Carbon::parse('2026-11-17 11:00:00'));
        $secondUpdate = $this->putJson('/api/specialties/'.$created['specialtyId'], [
            'specialtyCode' => 'CARDIO-V3',
            'specialtyName' => 'Cardiology Center',
        ], $this->auth('ADMIN'))->assertOk()->json();

        $this->assertSame('2026-11-17T10:00:00', $secondUpdate['updatedAt']);
        $this->assertSame(
            '2026-11-17T11:00:00',
            JavaDate::localDateTime(Specialty::find($created['specialtyId'])->getAttribute('updated_at')),
        );

        // PATCH deactivate: response returns previous updatedAt (11:00:00), DB stores 12:00:00 and is_active = 0.
        Carbon::setTestNow(Carbon::parse('2026-11-17 12:00:00'));
        $deactivated = $this->patchJson('/api/specialties/'.$created['specialtyId'].'/deactivate', [], $this->auth('ADMIN'))
            ->assertOk()
            ->json();

        $this->assertFalse($deactivated['active']);
        $this->assertSame('2026-11-17T11:00:00', $deactivated['updatedAt']);
        $dbAfterDeactivate = Specialty::find($created['specialtyId']);
        $this->assertSame(0, $dbAfterDeactivate->is_active);
        $this->assertSame('2026-11-17T12:00:00', JavaDate::localDateTime($dbAfterDeactivate->getAttribute('updated_at')));

        // Inactive specialty still returns 200 on GET, PUT, and re-PATCH deactivate.
        $this->getJson('/api/specialties/'.$created['specialtyId'], $this->auth('DOCTOR'))
            ->assertOk()
            ->assertJsonPath('active', false)
            ->assertJsonPath('updatedAt', '2026-11-17T12:00:00');

        Carbon::setTestNow(Carbon::parse('2026-11-17 13:00:00'));
        $reDeactivated = $this->patchJson('/api/specialties/'.$created['specialtyId'].'/deactivate', [], $this->auth('ADMIN'))
            ->assertOk()
            ->json();
        $this->assertFalse($reDeactivated['active']);
        $this->assertSame('2026-11-17T12:00:00', $reDeactivated['updatedAt']);
        $this->assertSame(
            '2026-11-17T12:00:00',
            JavaDate::localDateTime(Specialty::find($created['specialtyId'])->getAttribute('updated_at')),
        );

        // PUT on inactive specialty returns 200 and preserves active = false.
        Carbon::setTestNow(Carbon::parse('2026-11-17 14:00:00'));
        $updatedInactive = $this->putJson('/api/specialties/'.$inactive->specialty_id, [
            'specialtyCode' => 'DERM-V2',
            'specialtyName' => 'Dermatology Updated',
        ], $this->auth('ADMIN'))->assertOk()->json();
        $this->assertFalse($updatedInactive['active']);
        $this->assertNull($updatedInactive['updatedAt']);
        $this->assertSame(
            '2026-11-17T14:00:00',
            JavaDate::localDateTime(Specialty::find($inactive->specialty_id)->getAttribute('updated_at')),
        );

        // First deactivate on a fresh specialty: response updatedAt is null, DB stores now().
        Carbon::setTestNow(Carbon::parse('2026-11-17 15:00:00'));
        $freshDeactivated = $this->patchJson('/api/specialties/'.$neuro->specialty_id.'/deactivate', [], $this->auth('ADMIN'))
            ->assertOk()
            ->json();
        $this->assertFalse($freshDeactivated['active']);
        $this->assertNull($freshDeactivated['updatedAt']);
        $this->assertSame(
            '2026-11-17T15:00:00',
            JavaDate::localDateTime(Specialty::find($neuro->specialty_id)->getAttribute('updated_at')),
        );
    }

    public function test_duplicates_error_precedence_and_not_found(): void
    {
        $first = Specialty::create([
            'specialty_code' => 'SPEC-A',
            'specialty_name' => 'Alpha Specialty',
            'is_active' => 1,
        ]);
        $second = Specialty::create([
            'specialty_code' => 'SPEC-B',
            'specialty_name' => 'Beta Specialty',
            'is_active' => 0,
        ]);

        // 404 for missing ID on GET/PUT/PATCH.
        $this->getJson('/api/specialties/999999', $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Specialty not found with id: 999999');
        $this->patchJson('/api/specialties/999999/deactivate', [], $this->auth('ADMIN'))
            ->assertNotFound()
            ->assertContent('Specialty not found with id: 999999');

        // Duplicate code (case-insensitive + trimmed) on active & inactive rows -> 409.
        $this->postJson('/api/specialties', [
            'specialtyCode' => '  spec-a  ',
            'specialtyName' => 'Unique Name',
        ], $this->auth('ADMIN'))->assertConflict()->assertContent('Specialty code already exists');

        $this->postJson('/api/specialties', [
            'specialtyCode' => '  spec-b  ',
            'specialtyName' => 'Unique Name 2',
        ], $this->auth('ADMIN'))->assertConflict()->assertContent('Specialty code already exists');

        // Duplicate name (case-insensitive + trimmed) on active & inactive rows -> 409.
        $this->postJson('/api/specialties', [
            'specialtyCode' => 'UNIQUE-1',
            'specialtyName' => '  ALPHA SPECIALTY  ',
        ], $this->auth('ADMIN'))->assertConflict()->assertContent('Specialty name already exists');

        $this->postJson('/api/specialties', [
            'specialtyCode' => 'UNIQUE-2',
            'specialtyName' => '  beta specialty  ',
        ], $this->auth('ADMIN'))->assertConflict()->assertContent('Specialty name already exists');

        // Overlapping create error: both code and name duplicate -> code checked first.
        $this->postJson('/api/specialties', [
            'specialtyCode' => 'spec-a',
            'specialtyName' => 'alpha specialty',
        ], $this->auth('ADMIN'))->assertConflict()->assertContent('Specialty code already exists');

        // Overlapping update error: missing ID + duplicate code & name -> 404 checked before 409.
        $this->putJson('/api/specialties/999999', [
            'specialtyCode' => 'spec-a',
            'specialtyName' => 'alpha specialty',
        ], $this->auth('ADMIN'))->assertNotFound()->assertContent('Specialty not found with id: 999999');

        // Overlapping update error: existing ID + duplicate code & name of another row -> code checked first.
        $this->putJson('/api/specialties/'.$first->specialty_id, [
            'specialtyCode' => '  spec-b  ',
            'specialtyName' => '  beta specialty  ',
        ], $this->auth('ADMIN'))->assertConflict()->assertContent('Specialty code already exists');

        // Update with unique code but duplicate name -> name error.
        $this->putJson('/api/specialties/'.$first->specialty_id, [
            'specialtyCode' => 'SPEC-A-NEW',
            'specialtyName' => '  beta specialty  ',
        ], $this->auth('ADMIN'))->assertConflict()->assertContent('Specialty name already exists');

        // Self-update with same code/name in different case/spaces -> 200.
        $this->putJson('/api/specialties/'.$first->specialty_id, [
            'specialtyCode' => '  spec-a  ',
            'specialtyName' => '  ALPHA SPECIALTY  ',
        ], $this->auth('ADMIN'))
            ->assertOk()
            ->assertJsonPath('specialtyCode', 'spec-a')
            ->assertJsonPath('specialtyName', 'ALPHA SPECIALTY');
    }

    public function test_validation_malformed_body_path_mismatch_and_transaction_rollback(): void
    {
        $headers = $this->auth('ADMIN');

        // Malformed JSON and invalid types -> 400 plain text.
        $this->call('POST', '/api/specialties', [], [], [], [
            'HTTP_AUTHORIZATION' => $headers['Authorization'],
            'CONTENT_TYPE' => 'application/json',
        ], '{invalid-json')->assertStatus(400)->assertContent(self::INVALID_BODY);

        $this->postJson('/api/specialties', [
            'specialtyCode' => ['not-a-string'],
            'specialtyName' => 'Valid',
        ], $headers)->assertStatus(400)->assertContent(self::INVALID_BODY);

        // Blank fields -> 400 JSON field map.
        $this->postJson('/api/specialties', [
            'specialtyCode' => '   ',
            'specialtyName' => '',
        ], $headers)->assertStatus(400)->assertExactJson([
            'specialtyCode' => 'Specialty code must not be blank',
            'specialtyName' => 'Specialty name must not be blank',
        ]);

        // Max length violations -> 400 JSON field map.
        $this->postJson('/api/specialties', [
            'specialtyCode' => str_repeat('a', 51),
            'specialtyName' => str_repeat('b', 201),
        ], $headers)->assertStatus(400)->assertExactJson([
            'specialtyCode' => 'Specialty code must not exceed 50 characters',
            'specialtyName' => 'Specialty name must not exceed 200 characters',
        ]);

        // Non-numeric path id -> 500 general handler.
        $this->getJson('/api/specialties/abc', $headers)
            ->assertStatus(500)
            ->assertSee('An unexpected error occurred:');

        // Transaction rollback check.
        try {
            DB::transaction(function (): void {
                app(SpecialtyService::class)->create([
                    'specialtyCode' => 'ROLLBACK-CODE',
                    'specialtyName' => 'Rollback Specialty',
                ]);
                $this->assertTrue(Specialty::where('specialty_code', 'ROLLBACK-CODE')->exists());
                throw new RuntimeException('Force rollback');
            });
        } catch (RuntimeException $exception) {
            $this->assertSame('Force rollback', $exception->getMessage());
        }

        $this->assertFalse(Specialty::where('specialty_code', 'ROLLBACK-CODE')->exists());
    }
}

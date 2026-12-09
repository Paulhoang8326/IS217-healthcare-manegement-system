<?php

namespace App\Modules\Facility\Tests;

use App\Models\Bed;
use App\Models\Branch;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\Specialty;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Shared\PersonOneModuleTestCase;

class FacilityTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private function clinicType(): RoomType
    {
        return RoomType::create(['room_type_name' => 'phòng KHÁM']);
    }

    private function roomPayload(array $overrides = []): array
    {
        return $overrides + ['roomCode' => 'R-101', 'roomTypeId' => $this->room->room_type_id,
            'branchId' => $this->room->branch_id, 'floor' => 2];
    }

    public function test_branch_crud_keeps_mapper_and_exception_types(): void
    {
        $created = $this->postJson('/api/branches', ['branchName' => 'Main', 'branchAddress' => 'Street 1', 'extra' => 1], $this->auth())
            ->assertCreated()->assertJsonPath('branchHotline', null)->json();
        $this->assertSame(['branchId', 'branchName', 'branchAddress', 'branchHotline'], array_keys($created));
        $id = $created['branchId'];

        $this->postJson('/api/branches', ['branchName' => 'Main', 'branchAddress' => 'x'], $this->auth())
            ->assertStatus(409)->assertContent('Tên chi nhánh đã tồn tại: Main');
        $this->postJson('/api/branches', ['branchName' => 'MAIN', 'branchAddress' => 'x'], $this->auth())->assertCreated();

        $this->putJson("/api/branches/$id", ['branchName' => 'Main', 'branchAddress' => 'Street 2', 'branchHotline' => '0901'], $this->auth())
            ->assertOk()->assertJsonPath('branchAddress', 'Street 2')->assertJsonPath('branchHotline', '0901');
        $this->putJson("/api/branches/$id", ['branchName' => 'Main', 'branchAddress' => 'Street 2', 'branchHotline' => null], $this->auth())
            ->assertOk()->assertJsonPath('branchHotline', '0901');
        $this->putJson("/api/branches/$id", ['branchName' => 'Test branch', 'branchAddress' => 'x'], $this->auth())
            ->assertStatus(409)->assertContent('Tên chi nhánh đã tồn tại: Test branch');

        $this->getJson('/api/branches/999999', $this->auth('DOCTOR'))
            ->assertNotFound()->assertContent('Không tìm thấy chi nhánh với id: 999999');
        $this->assertCount(3, $this->getJson('/api/branches', $this->auth('RECEPTIONIST'))->assertOk()->json());

        $this->deleteJson("/api/branches/$id", [], $this->auth())->assertNoContent();
        $this->assertNull(Branch::find($id));
        $this->deleteJson("/api/branches/$id", [], $this->auth())->assertNotFound();
        $this->deleteJson('/api/branches/'.$this->room->branch_id, [], $this->auth())
            ->assertStatus(400)->assertContent('Request violates database constraints. Please check unique fields, enum values and data types');
    }

    public function test_branch_validation_messages(): void
    {
        $this->postJson('/api/branches', ['branchName' => '  ', 'branchAddress' => null], $this->auth())
            ->assertStatus(400)->assertExactJson([
                'branchName' => 'Tên chi nhánh không được để trống',
                'branchAddress' => 'Địa chỉ chi nhánh không được để trống',
            ]);
        $this->call('POST', '/api/branches', [], [], [], $this->transformHeadersToServerVars($this->auth() + ['Content-Type' => 'application/json']), '{bad')
            ->assertStatus(400)->assertContent(self::INVALID_BODY);
    }

    public function test_room_type_errors_are_runtime_exceptions(): void
    {
        $prefix = 'An unexpected error occurred: ';
        $this->getJson('/api/room-types/999999', $this->auth('PATIENT'))
            ->assertStatus(500)->assertContent($prefix.'Room type not found with id: 999999');
        $this->postJson('/api/room-types', ['roomTypeName' => 'Consultation'], $this->auth())
            ->assertStatus(500)->assertContent($prefix.'Room type name already exists: Consultation');
        $this->postJson('/api/room-types', ['roomTypeName' => str_repeat('a', 101)], $this->auth())
            ->assertStatus(400)->assertExactJson(['roomTypeName' => 'Tên loại phòng không được vượt quá 100 ký tự']);

        $id = $this->postJson('/api/room-types', ['roomTypeName' => 'Ward'], $this->auth())
            ->assertCreated()->assertExactJson(['roomTypeId' => RoomType::max('room_type_id'), 'roomTypeName' => 'Ward'])->json('roomTypeId');
        $this->putJson("/api/room-types/$id", ['roomTypeName' => 'Consultation'], $this->auth())
            ->assertStatus(500)->assertContent($prefix.'Room type name already exists: Consultation');
        $this->putJson("/api/room-types/$id", ['roomTypeName' => 'ICU'], $this->auth())->assertOk()->assertJsonPath('roomTypeName', 'ICU');

        $this->deleteJson('/api/room-types/'.$this->room->room_type_id, [], $this->auth())
            ->assertStatus(500)->assertContent($prefix.'Cannot delete room type: There are rooms currently using this room type.');
        $this->deleteJson("/api/room-types/$id", [], $this->auth())->assertNoContent();
        $this->deleteJson("/api/room-types/$id", [], $this->auth())
            ->assertStatus(500)->assertContent($prefix."Room type not found with id: $id");
    }

    public function test_room_create_update_and_specialty_rules(): void
    {
        $prefix = 'An unexpected error occurred: ';
        $created = $this->postJson('/api/rooms', $this->roomPayload(['position' => '']), $this->auth())->assertCreated()->json();
        $this->assertSame(['roomId', 'roomCode', 'position', 'note', 'floor', 'roomTypeId', 'roomTypeName',
            'branchId', 'branchName', 'specialtyId', 'specialtyName'], array_keys($created));
        $this->assertSame('', $created['position']);
        $this->assertNull(Room::find($created['roomId'])->position);
        $this->assertSame(['Consultation', 'Test branch', 2, null], [$created['roomTypeName'], $created['branchName'], $created['floor'], $created['specialtyId']]);

        $this->postJson('/api/rooms', $this->roomPayload(), $this->auth())
            ->assertStatus(500)->assertContent($prefix.'Room code already exists: R-101');
        $this->postJson('/api/rooms', $this->roomPayload(['roomCode' => 'R-2', 'roomTypeId' => 999999]), $this->auth())
            ->assertStatus(500)->assertContent($prefix.'Room type not found with id: 999999');
        $this->postJson('/api/rooms', $this->roomPayload(['roomCode' => 'R-2', 'branchId' => 999999]), $this->auth())
            ->assertStatus(500)->assertContent($prefix.'Branch not found with id: 999999');

        $specialty = Specialty::first();
        $this->postJson('/api/rooms', $this->roomPayload(['roomCode' => 'R-2', 'specialtyId' => $specialty->specialty_id]), $this->auth())
            ->assertStatus(400)->assertContent("Chỉ loại phòng 'Phòng khám' mới được phép chọn chuyên khoa");
        $clinic = $this->clinicType();
        $this->postJson('/api/rooms', $this->roomPayload(['roomCode' => 'R-2', 'roomTypeId' => $clinic->room_type_id, 'specialtyId' => 999999]), $this->auth())
            ->assertStatus(400)->assertContent('Không tìm thấy chuyên khoa với id: 999999');
        $clinicRoom = $this->postJson('/api/rooms', $this->roomPayload(['roomCode' => 'R-2', 'roomTypeId' => $clinic->room_type_id,
            'specialtyId' => $specialty->specialty_id]), $this->auth())->assertCreated()
            ->assertJsonPath('specialtyName', 'Test specialty')->json('roomId');

        $this->putJson("/api/rooms/$clinicRoom", $this->roomPayload(['roomCode' => 'R-101', 'roomTypeId' => $clinic->room_type_id]), $this->auth())
            ->assertStatus(500)->assertContent($prefix.'Room code already exists: R-101');
        $this->putJson("/api/rooms/$clinicRoom", $this->roomPayload(['roomCode' => 'R-2', 'roomTypeId' => $clinic->room_type_id]), $this->auth())
            ->assertOk()->assertJsonPath('specialtyId', null)->assertJsonPath('specialtyName', null);
        $this->assertNull(Room::find($clinicRoom)->specialty_id);
        $this->putJson('/api/rooms/999999', $this->roomPayload(), $this->auth())
            ->assertStatus(500)->assertContent($prefix.'Room not found with id: 999999');

        $this->assertCount(1, $this->getJson('/api/rooms?roomTypeId='.$clinic->room_type_id, $this->auth('PHARMACIST'))->assertOk()->json());
        $this->assertCount(3, $this->getJson('/api/rooms', $this->auth('PHARMACIST'))->assertOk()->json());
    }

    public function test_room_validation_and_delete(): void
    {
        $this->postJson('/api/rooms', ['roomCode' => str_repeat('x', 51), 'floor' => 'one'], $this->auth())
            ->assertStatus(400)->assertContent(self::INVALID_BODY);
        $this->postJson('/api/rooms', ['roomCode' => str_repeat('x', 51), 'note' => str_repeat('n', 501)], $this->auth())
            ->assertStatus(400)->assertExactJson([
                'roomCode' => 'Mã phòng không được vượt quá 50 ký tự',
                'note' => 'Ghi chú không được vượt quá 500 ký tự',
                'roomTypeId' => 'Loại phòng không được để trống',
                'branchId' => 'Chi nhánh không được để trống',
                'floor' => 'Tầng không được để trống',
            ]);

        Bed::create(['price' => '1.00', 'room_id' => $this->room->room_id]);
        $this->deleteJson('/api/rooms/'.$this->room->room_id, [], $this->auth())
            ->assertStatus(500)->assertContent('An unexpected error occurred: Cannot delete room: There are beds currently in this room.');
        $empty = $this->postJson('/api/rooms', $this->roomPayload(), $this->auth())->json('roomId');
        $this->deleteJson("/api/rooms/$empty", [], $this->auth())->assertNoContent();
        $this->deleteJson("/api/rooms/$empty", [], $this->auth())
            ->assertStatus(500)->assertContent("An unexpected error occurred: Room not found with id: $empty");
    }

    public function test_bed_rules_follow_java_service(): void
    {
        $roomId = $this->room->room_id;
        $bed = $this->postJson("/api/rooms/$roomId/beds", ['price' => 0, 'status' => 'OCCUPIED'], $this->auth('RECEPTIONIST'))
            ->assertCreated()->assertJsonPath('status', 'AVAILABLE')->assertJsonPath('roomId', $roomId)->json();
        $this->assertSame(['bedId', 'price', 'status', 'roomId'], array_keys($bed));
        $this->assertEquals(0, $bed['price']);
        $id = $bed['bedId'];

        $this->postJson("/api/rooms/$roomId/beds", ['price' => -0.01], $this->auth())
            ->assertStatus(400)->assertExactJson(['price' => 'Giá trị tối thiểu là 0']);
        $this->postJson("/api/rooms/$roomId/beds", ['status' => null], $this->auth())
            ->assertStatus(400)->assertExactJson(['price' => 'Giá không được để trống']);
        $this->postJson('/api/rooms/999999/beds', ['price' => 1], $this->auth())
            ->assertStatus(500)->assertContent('An unexpected error occurred: Room not found with id: 999999');

        $this->putJson("/api/beds/$id", ['price' => 250000.5, 'status' => 'maintenance'], $this->auth())
            ->assertOk()->assertJsonPath('status', 'MAINTENANCE')->assertJsonPath('price', 250000.5);
        $this->putJson("/api/beds/$id", ['price' => 1, 'status' => '   '], $this->auth())
            ->assertOk()->assertJsonPath('status', 'MAINTENANCE');
        $this->putJson("/api/beds/$id", ['price' => 1, 'status' => ' available '], $this->auth())
            ->assertStatus(500)->assertContent('An unexpected error occurred: No enum constant com.healthcare.backend.entity.Bed.BedStatus. AVAILABLE ');
        $this->putJson("/api/beds/$id", ['price' => 1, 'status' => 'broken'], $this->auth())
            ->assertStatus(500)->assertContent('An unexpected error occurred: No enum constant com.healthcare.backend.entity.Bed.BedStatus.BROKEN');
        $this->assertSame('MAINTENANCE', Bed::find($id)->getAttribute('status')->value);

        $this->getJson("/api/rooms/$roomId/beds", $this->auth('PATIENT'))->assertOk()->assertJsonCount(1)->assertJsonPath('0.price', 1);
        $this->getJson('/api/rooms/999999/beds', $this->auth('PATIENT'))
            ->assertStatus(500)->assertContent('An unexpected error occurred: Room not found with id: 999999');

        $this->deleteJson("/api/beds/$id", [], $this->auth())->assertNoContent();
        $this->deleteJson("/api/beds/$id", [], $this->auth())
            ->assertStatus(500)->assertContent("An unexpected error occurred: Bed not found with id: $id");
    }

    public function test_roles_match_pre_authorize_annotations(): void
    {
        foreach (['/api/branches', '/api/room-types', '/api/rooms', '/api/rooms/'.$this->room->room_id.'/beds'] as $path) {
            $this->getJson($path)->assertUnauthorized();
        }
        foreach (['ADMIN', 'RECEPTIONIST', 'DOCTOR'] as $role) {
            $this->getJson('/api/branches', $this->auth($role))->assertOk();
        }
        foreach (['PATIENT', 'TECHNICIAN', 'PHARMACIST', 'ACCOUNTANT'] as $role) {
            $this->getJson('/api/branches', $this->auth($role))->assertForbidden()
                ->assertContent('You do not have permission to perform this action');
            $this->getJson('/api/room-types', $this->auth($role))->assertOk();
            $this->getJson('/api/rooms', $this->auth($role))->assertOk();
        }
        foreach (['RECEPTIONIST', 'DOCTOR'] as $role) {
            $this->postJson('/api/branches', [], $this->auth($role))->assertForbidden();
            $this->postJson('/api/room-types', [], $this->auth($role))->assertForbidden();
            $this->postJson('/api/rooms', [], $this->auth($role))->assertForbidden();
        }
        $this->postJson('/api/rooms/'.$this->room->room_id.'/beds', ['price' => 1], $this->auth('DOCTOR'))->assertForbidden();
        $this->putJson('/api/beds/1', ['price' => 1], $this->auth('PATIENT'))->assertForbidden();
    }
}

<?php

namespace App\Modules\Staff\Tests;

use App\Models\Doctor;
use App\Models\Specialty;
use PHPUnit\Framework\Attributes\DataProvider;

class DoctorListApiTest extends StaffTestCase
{
    #[DataProvider('roles')]
    public function test_only_admin_and_receptionist_can_list_doctors(string $role, int $status): void
    {
        $this->getJson('/api/doctors', $this->auth($this->account($role, 'actor')))->assertStatus($status);
    }

    public static function roles(): iterable
    {
        yield 'admin' => ['ADMIN', 200];
        yield 'receptionist' => ['RECEPTIONIST', 200];
        yield 'doctor' => ['DOCTOR', 403];
        yield 'patient' => ['PATIENT', 403];
        yield 'technician' => ['TECHNICIAN', 403];
        yield 'pharmacist' => ['PHARMACIST', 403];
        yield 'accountant' => ['ACCOUNTANT', 403];
        yield 'nurse' => ['NURSE', 403];
    }

    public function test_missing_and_invalid_jwt_are_rejected_before_page_binding(): void
    {
        $this->getJson('/api/doctors?sort=%25xx')->assertUnauthorized()
            ->assertContent('Missing Authorization Bearer token');
        $this->getJson('/api/doctors', ['Authorization' => 'Bearer invalid'])->assertUnauthorized()
            ->assertContent('Invalid or expired token');
    }

    public function test_empty_list_has_the_complete_spring_page_shape(): void
    {
        $sort = ['empty' => true, 'sorted' => false, 'unsorted' => true];
        $this->getJson('/api/doctors', $this->auth($this->account('ADMIN', 'actor')))->assertOk()
            ->assertExactJson([
                'content' => [], 'empty' => true, 'first' => true, 'last' => true,
                'number' => 0, 'numberOfElements' => 0, 'size' => 20,
                'totalElements' => 0, 'totalPages' => 0, 'sort' => $sort,
                'pageable' => ['offset' => 0, 'pageNumber' => 0, 'pageSize' => 20,
                    'paged' => true, 'sort' => $sort, 'unpaged' => false],
            ]);
    }

    public function test_list_maps_all_response_fields_and_preserves_inactive_relations(): void
    {
        $actor = $this->auth($this->account('RECEPTIONIST', 'actor'));
        $account = $this->account('DOCTOR', 'inactive', 0);
        $account->update(['password_hash' => 'must-not-be-returned', 'google_id' => 'private-google-id']);
        $specialty = Specialty::create(['specialty_code' => 'CARD', 'specialty_name' => 'Tim mạch', 'is_active' => 0]);
        $doctor = Doctor::create([
            'account_id' => $account->account_id, 'full_name' => 'Bác sĩ Nguyễn An',
            'qualification' => 'Thạc sĩ', 'specialization' => 'Legacy specialization',
            'specialty_id' => $specialty->specialty_id, 'license_num' => 'DOC-001',
            'identity_num' => '001234567890', 'gender' => 'FEMALE', 'phone' => '0900123456',
            'address' => 'Hồ Chí Minh', 'date_of_birth' => '1980-02-03', 'hire_date' => '2010-04-05',
            'experience' => 'Mười hai năm, chuyên điều trị tim mạch', 'is_active' => 0,
        ]);

        $this->getJson('/api/doctors', $actor)->assertOk()->assertJsonPath('content', [[
            'doctorId' => $doctor->doctor_id, 'accountId' => $account->account_id,
            'email' => $account->email, 'fullName' => 'Bác sĩ Nguyễn An', 'qualification' => 'Thạc sĩ',
            'specialization' => 'Tim mạch', 'specialtyId' => $specialty->specialty_id,
            'specialtyCode' => 'CARD', 'specialtyName' => 'Tim mạch', 'licenseNum' => 'DOC-001',
            'identityNum' => '001234567890', 'gender' => 'FEMALE', 'phone' => '0900123456',
            'address' => 'Hồ Chí Minh', 'dateOfBirth' => '1980-02-03', 'hireDate' => '2010-04-05',
            'experience' => 'Mười hai năm, chuyên điều trị tim mạch', 'active' => false,
        ]]);
        $this->assertDatabaseHas('doctor', ['doctor_id' => $doctor->doctor_id, 'is_active' => 0]);
        $this->assertDatabaseHas('account', ['account_id' => $account->account_id, 'is_active' => 0]);
        $this->assertDatabaseHas('specialty', ['specialty_id' => $specialty->specialty_id, 'is_active' => 0]);
    }

    public function test_unlinked_specialty_uses_legacy_specialization_and_keeps_null_fields(): void
    {
        $doctor = $this->doctor('legacy', ['specialization' => 'Legacy specialty']);
        $this->getJson('/api/doctors', $this->auth($this->account('ADMIN', 'actor')))->assertOk()
            ->assertJsonPath('content', [[
                'doctorId' => $doctor->doctor_id, 'accountId' => $doctor->account_id,
                'email' => 'legacy@staff.test', 'fullName' => 'legacy', 'qualification' => null,
                'specialization' => 'Legacy specialty', 'specialtyId' => null, 'specialtyCode' => null,
                'specialtyName' => null, 'licenseNum' => 'LIC-legacy', 'identityNum' => null,
                'gender' => null, 'phone' => null, 'address' => null, 'dateOfBirth' => null,
                'hireDate' => null, 'experience' => null, 'active' => true,
            ]]);
    }

    public function test_default_page_size_is_twenty_and_explicit_pages_keep_the_total(): void
    {
        $actor = $this->auth($this->account('ADMIN', 'actor'));
        for ($i = 0; $i < 21; $i++) {
            $this->doctor('doctor-'.$i);
        }
        $this->getJson('/api/doctors', $actor)->assertOk()->assertJsonCount(20, 'content')
            ->assertJsonPath('number', 0)->assertJsonPath('size', 20)->assertJsonPath('totalElements', 21)
            ->assertJsonPath('totalPages', 2)->assertJsonPath('first', true)->assertJsonPath('last', false)
            ->assertJsonPath('sort.unsorted', true);
        $last = $this->getJson('/api/doctors?page=1&sort=doctorId,asc', $actor)->assertOk()
            ->assertJsonCount(1, 'content')->assertJsonPath('number', 1)->assertJsonPath('pageable.offset', 20)
            ->assertJsonPath('numberOfElements', 1)->assertJsonPath('totalElements', 21)
            ->assertJsonPath('first', false)->assertJsonPath('last', true)->assertJsonPath('sort.sorted', true);
        $this->assertSame(Doctor::max('doctor_id'), $last->json('content.0.doctorId'));
        $this->getJson('/api/doctors?page=2&size=20', $actor)->assertOk()->assertJsonPath('content', [])
            ->assertJsonPath('empty', true)->assertJsonPath('first', false)->assertJsonPath('last', true)
            ->assertJsonPath('totalElements', 21)->assertJsonPath('totalPages', 2);
    }

    public function test_page_parameters_follow_spring_defaults_and_limits(): void
    {
        $actor = $this->auth($this->account('ADMIN', 'actor'));
        foreach ([
            ['page=-1&size=0', 0, 20], ['page=invalid&size=invalid', 0, 20],
            ['page=0&size=9999', 0, 2000], ['page=1&size=2', 1, 2],
            ['page=1&page=2&size=2&size=3', 1, 2],
        ] as [$query, $page, $size]) {
            $this->getJson('/api/doctors?'.$query, $actor)->assertOk()
                ->assertJsonPath('number', $page)->assertJsonPath('size', $size)
                ->assertJsonPath('pageable.offset', $page * $size);
        }
    }

    public function test_non_page_query_parameters_do_not_filter_the_list(): void
    {
        $active = $this->doctor('active');
        $inactive = $this->doctor('inactive', ['is_active' => 0]);
        $this->getJson('/api/doctors?isActive=1&specialtyId=999&doctorId=999&fullName=missing&sort=doctorId,asc',
            $this->auth($this->account('ADMIN', 'actor')))->assertOk()
            ->assertJsonPath('totalElements', 2)->assertJsonPath('content.0.doctorId', $active->doctor_id)
            ->assertJsonPath('content.1.doctorId', $inactive->doctor_id)->assertJsonPath('content.1.active', false);
    }

    public function test_repeated_sort_orders_are_applied_before_pagination(): void
    {
        $first = $this->doctor('first', ['full_name' => 'Same']);
        $second = $this->doctor('second', ['full_name' => 'Same']);
        $this->doctor('third', ['full_name' => 'Zed']);
        $actor = $this->auth($this->account('ADMIN', 'actor'));
        $this->getJson('/api/doctors?sort=fullName,asc&sort=doctorId,desc&size=1', $actor)->assertOk()
            ->assertJsonPath('content.0.doctorId', $second->doctor_id)->assertJsonPath('totalElements', 3);
        $this->getJson('/api/doctors?sort=fullName,asc&sort=doctorId,desc&size=1&page=1', $actor)->assertOk()
            ->assertJsonPath('content.0.doctorId', $first->doctor_id);
    }

    public function test_text_sort_is_case_sensitive_unless_ignorecase_is_requested(): void
    {
        $upper = $this->doctor('upper', ['full_name' => 'Bravo']);
        $lower = $this->doctor('lower', ['full_name' => 'alpha']);
        $actor = $this->auth($this->account('ADMIN', 'actor'));
        $this->getJson('/api/doctors?sort=fullName,asc', $actor)->assertOk()
            ->assertJsonPath('content.0.doctorId', $upper->doctor_id)->assertJsonPath('content.1.doctorId', $lower->doctor_id);
        $this->getJson('/api/doctors?sort=fullName,asc,ignorecase', $actor)->assertOk()
            ->assertJsonPath('content.0.doctorId', $lower->doctor_id)->assertJsonPath('content.1.doctorId', $upper->doctor_id);
    }

    public function test_nullable_sort_uses_oracle_null_ordering(): void
    {
        $null = $this->doctor('null');
        $value = $this->doctor('value', ['qualification' => 'MD']);
        $actor = $this->auth($this->account('ADMIN', 'actor'));
        $this->getJson('/api/doctors?sort=qualification,asc', $actor)->assertOk()
            ->assertJsonPath('content.0.doctorId', $value->doctor_id)->assertJsonPath('content.1.doctorId', $null->doctor_id);
        $this->getJson('/api/doctors?sort=qualification,desc', $actor)->assertOk()
            ->assertJsonPath('content.0.doctorId', $null->doctor_id)->assertJsonPath('content.1.doctorId', $value->doctor_id);
    }

    public function test_related_property_sorts_keep_doctors_without_a_specialty(): void
    {
        $specialty = Specialty::create(['specialty_code' => 'CARD', 'specialty_name' => 'Cardiology']);
        $unlinked = $this->doctor('alpha');
        $linked = $this->doctor('zulu', ['specialty_id' => $specialty->specialty_id]);
        $actor = $this->auth($this->account('ADMIN', 'actor'));
        foreach (['account.email', 'accountEmail', 'account_email', 'Account.Email'] as $property) {
            $this->getJson('/api/doctors?sort='.$property.',desc', $actor)->assertOk()
                ->assertJsonPath('content.0.doctorId', $linked->doctor_id)->assertJsonPath('totalElements', 2);
        }
        foreach (['specialty.specialtyName', 'specialtySpecialtyName', 'specialty_specialtyName'] as $property) {
            $this->getJson('/api/doctors?sort='.$property.',asc', $actor)->assertOk()
                ->assertJsonPath('content.0.doctorId', $linked->doctor_id)->assertJsonPath('content.1.doctorId', $unlinked->doctor_id)
                ->assertJsonPath('content.1.specialtyId', null)->assertJsonPath('totalElements', 2);
        }
    }

    public function test_invalid_sort_is_a_server_error_and_does_not_change_data(): void
    {
        $doctor = $this->doctor('unchanged', ['is_active' => 0]);
        $actor = $this->auth($this->account('ADMIN', 'actor'));
        foreach ([
            'missing' => "No property 'missing' found for type 'Doctor'",
            'full_name' => "No property 'full' found for type 'Doctor'",
            'email' => "No property 'email' found for type 'Doctor'",
            'active' => "Could not resolve attribute 'active' of 'com.healthcare.backend.entity.Doctor'",
            'specialtyName' => "No property 'name' found for type 'Specialty'; Traversed path: Doctor.specialty",
            'accountId' => "No property 'id' found for type 'Account'; Traversed path: Doctor.account",
            'fullNam' => "No property 'fullNam' found for type 'Doctor'; Did you mean 'fullName'",
        ] as $property => $message) {
            $this->getJson('/api/doctors?sort='.urlencode($property).',asc', $actor)->assertInternalServerError()
                ->assertHeader('Content-Type', 'text/plain;charset=UTF-8')->assertContent('An unexpected error occurred: '.$message);
        }
        $this->getJson('/api/doctors?page=2147483647&size=2', $actor)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Page offset exceeds Integer.MAX_VALUE (2147483647)');
        $this->assertDatabaseCount('doctor', 1);
        $this->assertDatabaseHas('doctor', ['doctor_id' => $doctor->doctor_id, 'is_active' => 0]);
    }

    private function doctor(string $label, array $attributes = []): Doctor
    {
        return Doctor::create($attributes + [
            'account_id' => $this->account('DOCTOR', $label)->account_id,
            'full_name' => $label, 'license_num' => 'LIC-'.$label,
        ]);
    }
}

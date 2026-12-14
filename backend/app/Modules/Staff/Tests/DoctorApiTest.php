<?php

namespace App\Modules\Staff\Tests;

use App\Models\Doctor;
use App\Models\Specialty;

class DoctorApiTest extends StaffTestCase
{
    public function test_oversized_unconstrained_fields_return_java_generic_status_and_roll_back(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('DOCTOR', 'owner');
        $candidate = $this->account('DOCTOR', 'candidate');
        $specialty = Specialty::create(['specialty_code' => 'SIZE', 'specialty_name' => 'Original']);
        $doctor = Doctor::create(['account_id' => $owner->account_id, 'full_name' => 'Original',
            'license_num' => 'SIZE-1', 'specialty_id' => $specialty->specialty_id, 'is_active' => 0]);
        $body = ['fullName' => str_repeat('X', 201), 'licenseNum' => 'SIZE-1', 'specialtyId' => $specialty->specialty_id];

        $this->postJson('/api/doctors', array_replace($body, ['accountId' => $candidate->account_id, 'licenseNum' => 'SIZE-2']), $admin)
            ->assertInternalServerError()->assertSee('An unexpected error occurred: Data too long for column', false);
        $this->putJson('/api/doctors/'.$doctor->doctor_id, $body, $admin)
            ->assertInternalServerError()->assertSee('An unexpected error occurred: Data too long for column', false);
        $this->putJson('/api/doctors/me', $body, $this->auth($owner))
            ->assertInternalServerError()->assertSee('An unexpected error occurred: Data too long for column', false);

        $this->assertDatabaseCount('doctor', 1);
        $this->assertDatabaseHas('doctor', ['doctor_id' => $doctor->doctor_id, 'full_name' => 'Original',
            'license_num' => 'SIZE-1', 'is_active' => 0, 'account_id' => $owner->account_id]);
        $this->assertDatabaseMissing('doctor', ['account_id' => $candidate->account_id]);
    }

    public function test_crud_preserves_specialty_projection_and_read_only_reactivation(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $doctorAccount = $this->account('DOCTOR', 'doctor');
        $receptionist = $this->auth($this->account('RECEPTIONIST', 'reception'));
        $specialty = Specialty::create(['specialty_code' => 'SP', 'specialty_name' => 'Cardiology']);
        $body = ['accountId' => $doctorAccount->account_id, 'fullName' => 'Doctor A',
            'licenseNum' => 'D-1', 'gender' => 'female', 'identityNum' => 'ID-1',
            'specialtyId' => $specialty->specialty_id, 'specialization' => 'Ignored on create',
            'experience' => '12 years', 'dateOfBirth' => '1980-02-03', 'phone' => '001'];
        $id = $this->postJson('/api/doctors', $body, $admin)->assertCreated()
            ->assertExactJson([
                'doctorId' => Doctor::max('doctor_id'), 'accountId' => $doctorAccount->account_id,
                'email' => $doctorAccount->email, 'fullName' => 'Doctor A', 'qualification' => null,
                'specialization' => 'Cardiology', 'specialtyId' => $specialty->specialty_id,
                'specialtyCode' => 'SP', 'specialtyName' => 'Cardiology', 'licenseNum' => 'D-1',
                'identityNum' => 'ID-1', 'gender' => 'FEMALE', 'phone' => '001', 'address' => null,
                'dateOfBirth' => '1980-02-03', 'hireDate' => null, 'experience' => '12 years', 'active' => true,
            ])->json('doctorId');
        $self = $this->auth($doctorAccount);

        $this->putJson('/api/doctors/me', ['fullName' => 'Changed by self', 'licenseNum' => 'D-1', 'phone' => null,
            'accountId' => 999, 'specialtyId' => null], $self)->assertOk()
            ->assertJsonPath('fullName', 'Changed by self')->assertJsonPath('phone', '001')
            ->assertJsonPath('accountId', $doctorAccount->account_id)->assertJsonPath('specialtyId', $specialty->specialty_id);
        $this->putJson("/api/doctors/$id", ['fullName' => 'Changed by admin', 'licenseNum' => 'D-1',
            'specialtyId' => $specialty->specialty_id], $admin)->assertOk()->assertJsonPath('fullName', 'Changed by admin');
        $this->getJson("/api/doctors/$id", $receptionist)->assertOk();
        $this->deleteJson("/api/doctors/$id", [], $admin)->assertNoContent();

        $this->assertNotSame($id, $doctorAccount->account_id);
        $this->getJson('/api/doctors/'.$doctorAccount->account_id, $admin)->assertOk()->assertJsonPath('active', true);
        $this->assertDatabaseHas('doctor', ['doctor_id' => $id, 'is_active' => 0]);
        $this->getJson('/api/doctors/me', $self)->assertOk()->assertJsonPath('active', false);
        $this->putJson('/api/doctors/'.$doctorAccount->account_id, ['fullName' => 'Alias', 'licenseNum' => 'D-1',
            'specialtyId' => $specialty->specialty_id], $admin)
            ->assertConflict()->assertContent('Số giấy phép hành nghề đã tồn tại: D-1');
        $this->assertDatabaseHas('doctor', ['doctor_id' => $id, 'is_active' => 0]);

        $other = Doctor::create([
            'account_id' => $this->account('DOCTOR', 'aaa-doctor')->account_id,
            'full_name' => 'Other Doctor', 'license_num' => 'D-2', 'specialty_id' => $specialty->specialty_id,
        ]);
        $list = '/api/doctors?sort=account.email,asc&size=1';
        $this->getJson($list, $receptionist)->assertOk()
            ->assertJsonPath('totalElements', 2)->assertJsonPath('content.0.doctorId', $other->doctor_id);
        $this->getJson($list.'&page=1', $receptionist)->assertOk()
            ->assertJsonPath('content.0.doctorId', $id)->assertJsonPath('content.0.active', false);
        $this->putJson("/api/doctors/$id", ['fullName' => 'Reactivated', 'licenseNum' => 'D-1',
            'specialtyId' => $specialty->specialty_id], $admin)->assertOk()->assertJsonPath('active', true);
        $this->assertDatabaseHas('doctor', ['doctor_id' => $id, 'is_active' => 1]);
    }

    public function test_validation_guards_duplicate_and_specialty_failures(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $doctor = $this->account('DOCTOR', 'doctor');
        $inactive = $this->account('DOCTOR', 'inactive', 0);
        $patient = $this->auth($this->account('PATIENT', 'patient'));
        $specialty = Specialty::create(['specialty_code' => 'OFF', 'specialty_name' => 'Inactive', 'is_active' => 0]);

        $this->getJson('/api/doctors')->assertUnauthorized();
        $this->getJson('/api/doctors/me', $patient)->assertForbidden();
        $this->getJson('/api/doctors/me', $admin)->assertNotFound()
            ->assertContent('Bác sĩ không tồn tại cho tài khoản email: admin@staff.test');
        $this->getJson('/api/doctors/99999', $admin)->assertNotFound()
            ->assertContent('[SVC] Không tìm thấy bác sĩ với id: 99999');
        $this->postJson('/api/doctors', ['gender' => 'x', 'hireDate' => '2999-01-01'], $admin)->assertBadRequest()
            ->assertExactJson(['fullName' => 'Họ tên không được để trống', 'licenseNum' => 'Số giấy phép hành nghề không được để trống',
                'gender' => 'Giới tính chỉ được là MALE, FEMALE hoặc OTHER', 'hireDate' => 'Ngày vào làm không được lớn hơn hiện tại']);
        $this->postJson('/api/doctors', ['specialtyId' => []], $admin)->assertBadRequest()->assertContent(self::PARSE);

        $body = ['fullName' => 'Doctor', 'licenseNum' => 'DOC-1', 'identityNum' => 'ID-1'];
        $this->postJson('/api/doctors', $body + ['accountId' => $inactive->account_id], $admin)->assertNotFound()
            ->assertContent('Tài khoản không hoạt động với id: '.$inactive->account_id);
        $this->postJson('/api/doctors', $body + ['accountId' => $doctor->account_id, 'specialtyId' => $specialty->specialty_id], $admin)
            ->assertNotFound()->assertContent('Không tìm thấy chuyên khoa với id: '.$specialty->specialty_id);
        $this->postJson('/api/doctors', $body + ['accountId' => $doctor->account_id, 'specialtyId' => 9999], $admin)
            ->assertNotFound()->assertContent('Không tìm thấy chuyên khoa với id: 9999');
        $this->postJson('/api/doctors', $body, $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: The given id must not be null');
        $specialty->update(['is_active' => 1]);
        $data = $body + ['accountId' => $doctor->account_id, 'specialtyId' => $specialty->specialty_id];
        $this->postJson('/api/doctors', $data, $admin)->assertCreated();
        $this->postJson('/api/doctors', $data, $admin)->assertConflict()
            ->assertContent('Account đã được liên kết với bác sĩ khác');
        $candidate = $this->account('DOCTOR', 'candidate');
        $data['accountId'] = $candidate->account_id;
        $this->postJson('/api/doctors', $data, $admin)->assertConflict()
            ->assertContent('Số giấy phép hành nghề đã tồn tại: DOC-1');
        $data['licenseNum'] = 'DOC-2';
        $this->postJson('/api/doctors', $data, $admin)->assertConflict()->assertContent('Số CCCD đã tồn tại: ID-1');
        $this->assertDatabaseMissing('doctor', ['account_id' => $candidate->account_id]);
    }
}

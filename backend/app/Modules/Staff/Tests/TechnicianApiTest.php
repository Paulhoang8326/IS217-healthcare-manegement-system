<?php

namespace App\Modules\Staff\Tests;

use App\Models\Technician;

class TechnicianApiTest extends StaffTestCase
{
    public function test_staff_profile_routes_and_partial_updates(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('TECHNICIAN', 'owner');
        $self = $this->auth($owner);
        $other = $this->account('TECHNICIAN', 'other');
        $body = ['fullName' => 'Profile', 'identityNum' => 'SELF', 'phone' => '001', 'qualification' => 'Diploma', 'specialtyArea' => 'Lab', 'licenseNum' => 'TECH-LIC', 'experience' => 2];
        $id = $this->postJson('/api/technicians', $body + ['accountId' => $owner->account_id], $admin)
            ->assertCreated()->assertJsonPath('isActive', 1)->json('technicianId');

        $this->getJson('/api/technicians/'.$id, $admin)->assertOk()
            ->assertJsonPath('technicianId', $id)->assertJsonPath('accountId', $owner->account_id)
            ->assertJsonStructure(['technicianId', 'accountId', 'fullName', 'identityNum', 'gender', 'phone', 'address', 'dateOfBirth', 'hireDate', 'isActive', 'qualification', 'specialtyArea', 'licenseNum', 'experience'])
            ->assertJsonMissingPath('email');
        $this->getJson('/api/technicians/me', $self)->assertOk()->assertJsonPath('technicianId', $id);
        $this->putJson('/api/technicians/me', $body + ['accountId' => $other->account_id, 'address' => 'Updated'], $self)
            ->assertOk()->assertJsonPath('accountId', $owner->account_id)->assertJsonPath('address', 'Updated');
        $this->putJson('/api/technicians/'.$id, ['fullName' => 'New name', 'phone' => null] + $body, $admin)
            ->assertOk()->assertJsonPath('fullName', 'New name')->assertJsonPath('phone', '001');
        $this->deleteJson('/api/technicians/'.$id, [], $admin)->assertNoContent();
        $otherProfile = Technician::create([
            'account_id' => $other->account_id, 'full_name' => 'ZZZ Active', 'identity_num' => 'OTHER',
            'license_num' => 'OTHER-LIC',
        ]);
        $list = '/api/technicians?size=1&sort=fullName,desc&sort=technicianId,asc';
        $this->getJson($list, $admin)->assertOk()
            ->assertJsonPath('content.0.technicianId', $otherProfile->technician_id)
            ->assertJsonPath('totalElements', 2)->assertJsonPath('totalPages', 2);
        $this->getJson($list.'&page=1', $admin)->assertOk()
            ->assertJsonPath('content.0.technicianId', $id)->assertJsonPath('content.0.isActive', 0);
        $this->getJson('/api/technicians/me', $self)->assertOk()->assertJsonPath('isActive', 0);
    }

    public function test_guards_validation_and_duplicate_update_errors(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('TECHNICIAN', 'owner');
        $other = $this->account('TECHNICIAN', 'other');
        $self = $this->auth($owner);
        $profile = Technician::create(['account_id' => $owner->account_id, 'full_name' => 'Owner', 'identity_num' => 'SELF']);
        Technician::create(['account_id' => $other->account_id, 'full_name' => 'Other', 'identity_num' => 'OTHER']);
        $this->getJson('/api/technicians')->assertUnauthorized();
        $this->getJson('/api/technicians', $self)->assertForbidden();
        $this->getJson('/api/technicians/me', $admin)->assertForbidden();
        $this->getJson('/api/technicians/9999', $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Technician not found with id: 9999');
        $this->putJson('/api/technicians/me', ['experience' => -1], $self)->assertBadRequest()
            ->assertJsonPath('fullName', 'Họ tên không được để trống')->assertJsonPath('identityNum', 'Số CCCD không được để trống')
            ->assertJsonPath('experience', 'Kinh nghiệm không được âm');
        $this->putJson('/api/technicians/me', ['accountId' => []], $self)->assertBadRequest()->assertContent(self::PARSE);
        $body = ['fullName' => 'Duplicate identity', 'identityNum' => 'OTHER'];
        $this->putJson('/api/technicians/me', $body, $self)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Số CCCD đã tồn tại: OTHER');
        $this->putJson('/api/technicians/'.$profile->technician_id, $body, $admin)->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->postJson('/api/technicians', $body, $admin)->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->postJson('/api/technicians', $body + ['accountId' => 9999], $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Account not found with id: 9999');
        $this->postJson('/api/technicians', $body + ['accountId' => $other->account_id], $admin)
            ->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->assertDatabaseHas('technician', ['technician_id' => $profile->technician_id, 'identity_num' => 'SELF']);
    }
}

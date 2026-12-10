<?php

namespace App\Modules\Staff\Tests;

use App\Models\Pharmacist;

class PharmacistApiTest extends StaffTestCase
{
    public function test_staff_profile_routes_and_partial_updates(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('PHARMACIST', 'owner');
        $self = $this->auth($owner);
        $other = $this->account('PHARMACIST', 'other');
        $body = ['fullName' => 'Profile', 'identityNum' => 'SELF', 'phone' => '001', 'qualification' => 'Diploma', 'licenseNum' => 'PHARM-LIC', 'experience' => 2];
        $id = $this->postJson('/api/pharmacists', $body + ['accountId' => $owner->account_id], $admin)
            ->assertCreated()->assertJsonPath('isActive', 1)->json('pharmacistId');

        $this->getJson('/api/pharmacists/'.$id, $admin)->assertOk()
            ->assertJsonPath('pharmacistId', $id)->assertJsonPath('accountId', $owner->account_id)
            ->assertJsonStructure(['pharmacistId', 'accountId', 'fullName', 'identityNum', 'gender', 'phone', 'address', 'dateOfBirth', 'hireDate', 'isActive', 'qualification', 'licenseNum', 'experience'])
            ->assertJsonMissingPath('email');
        $this->getJson('/api/pharmacists/me', $self)->assertOk()->assertJsonPath('pharmacistId', $id);
        $this->putJson('/api/pharmacists/me', $body + ['accountId' => $other->account_id, 'address' => 'Updated'], $self)
            ->assertOk()->assertJsonPath('accountId', $owner->account_id)->assertJsonPath('address', 'Updated');
        $this->putJson('/api/pharmacists/'.$id, ['fullName' => 'New name', 'phone' => null] + $body, $admin)
            ->assertOk()->assertJsonPath('fullName', 'New name')->assertJsonPath('phone', '001');
        $this->deleteJson('/api/pharmacists/'.$id, [], $admin)->assertNoContent();
        $otherProfile = Pharmacist::create([
            'account_id' => $other->account_id, 'full_name' => 'ZZZ Active', 'identity_num' => 'OTHER',
            'license_num' => 'OTHER-LIC',
        ]);
        $list = '/api/pharmacists?size=1&sort=fullName,desc&sort=pharmacistId,asc';
        $this->getJson($list, $admin)->assertOk()
            ->assertJsonPath('content.0.pharmacistId', $otherProfile->pharmacist_id)
            ->assertJsonPath('totalElements', 2)->assertJsonPath('totalPages', 2);
        $this->getJson($list.'&page=1', $admin)->assertOk()
            ->assertJsonPath('content.0.pharmacistId', $id)->assertJsonPath('content.0.isActive', 0);
        $this->getJson('/api/pharmacists/me', $self)->assertOk()->assertJsonPath('isActive', 0);
    }

    public function test_guards_validation_and_duplicate_update_errors(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('PHARMACIST', 'owner');
        $other = $this->account('PHARMACIST', 'other');
        $self = $this->auth($owner);
        $profile = Pharmacist::create(['account_id' => $owner->account_id, 'full_name' => 'Owner', 'identity_num' => 'SELF', 'license_num' => 'SELF-LIC']);
        Pharmacist::create(['account_id' => $other->account_id, 'full_name' => 'Other', 'identity_num' => 'OTHER', 'license_num' => 'OTHER-LIC']);
        $this->getJson('/api/pharmacists')->assertUnauthorized();
        $this->getJson('/api/pharmacists', $self)->assertForbidden();
        $this->getJson('/api/pharmacists/me', $admin)->assertForbidden();
        $this->getJson('/api/pharmacists/9999', $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Pharmacist not found with id: 9999');
        $this->putJson('/api/pharmacists/me', ['experience' => -1], $self)->assertBadRequest()
            ->assertJsonPath('fullName', 'Họ tên không được để trống')->assertJsonPath('identityNum', 'Số CCCD không được để trống')
            ->assertJsonPath('experience', 'Kinh nghiệm không được âm');
        $this->putJson('/api/pharmacists/me', ['accountId' => []], $self)->assertBadRequest()->assertContent(self::PARSE);
        $body = ['fullName' => 'Duplicate identity', 'identityNum' => 'OTHER', 'licenseNum' => 'SELF-LIC'];
        $this->putJson('/api/pharmacists/me', $body, $self)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Số CCCD đã tồn tại: OTHER');
        $this->putJson('/api/pharmacists/'.$profile->pharmacist_id, $body, $admin)->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->putJson('/api/pharmacists/me', ['fullName' => 'Duplicate license', 'identityNum' => 'SELF', 'licenseNum' => 'OTHER-LIC'], $self)
            ->assertInternalServerError()->assertContent('An unexpected error occurred: Số chứng chỉ hành nghề đã tồn tại: OTHER-LIC');
        $this->putJson('/api/pharmacists/'.$profile->pharmacist_id, ['fullName' => 'Duplicate license', 'identityNum' => 'SELF', 'licenseNum' => 'OTHER-LIC'], $admin)
            ->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->postJson('/api/pharmacists', $body, $admin)->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->postJson('/api/pharmacists', $body + ['accountId' => 9999], $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Account not found with id: 9999');
        $this->postJson('/api/pharmacists', $body + ['accountId' => $other->account_id], $admin)
            ->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->assertDatabaseHas('pharmacist', ['pharmacist_id' => $profile->pharmacist_id, 'identity_num' => 'SELF']);
    }
}

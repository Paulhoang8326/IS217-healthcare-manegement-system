<?php

namespace App\Modules\Staff\Tests;

use App\Models\Receptionist;

class ReceptionistApiTest extends StaffTestCase
{
    public function test_staff_profile_routes_and_partial_updates(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('RECEPTIONIST', 'owner');
        $self = $this->auth($owner);
        $other = $this->account('RECEPTIONIST', 'other');
        $body = ['fullName' => 'Profile', 'identityNum' => 'SELF', 'phone' => '001', 'shift' => 'NIGHT'];
        $id = $this->postJson('/api/receptionists', $body + ['accountId' => $owner->account_id], $admin)
            ->assertCreated()->assertJsonPath('isActive', 1)->json('receptionistId');

        $this->getJson('/api/receptionists/'.$id, $admin)->assertOk()
            ->assertJsonPath('receptionistId', $id)->assertJsonPath('accountId', $owner->account_id)
            ->assertJsonStructure(['receptionistId', 'accountId', 'fullName', 'identityNum', 'gender', 'phone', 'address', 'dateOfBirth', 'hireDate', 'isActive', 'shift'])
            ->assertJsonMissingPath('email');
        $this->getJson('/api/receptionists/me', $self)->assertOk()->assertJsonPath('receptionistId', $id);
        $this->putJson('/api/receptionists/me', $body + ['accountId' => $other->account_id, 'address' => 'Updated'], $self)
            ->assertOk()->assertJsonPath('accountId', $owner->account_id)->assertJsonPath('address', 'Updated');
        $this->putJson('/api/receptionists/'.$id, ['fullName' => 'New name', 'phone' => null] + $body, $admin)
            ->assertOk()->assertJsonPath('fullName', 'New name')->assertJsonPath('phone', '001');
        $this->deleteJson('/api/receptionists/'.$id, [], $admin)->assertNoContent();
        $otherProfile = Receptionist::create([
            'account_id' => $other->account_id, 'full_name' => 'ZZZ Active', 'identity_num' => 'OTHER',
        ]);
        $list = '/api/receptionists?size=1&sort=fullName,desc&sort=receptionistId,asc';
        $this->getJson($list, $admin)->assertOk()
            ->assertJsonPath('content.0.receptionistId', $otherProfile->receptionist_id)
            ->assertJsonPath('totalElements', 2)->assertJsonPath('totalPages', 2);
        $this->getJson($list.'&page=1', $admin)->assertOk()
            ->assertJsonPath('content.0.receptionistId', $id)->assertJsonPath('content.0.isActive', 0);
        $this->getJson('/api/receptionists/me', $self)->assertOk()->assertJsonPath('isActive', 0);
    }

    public function test_guards_validation_and_duplicate_update_errors(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('RECEPTIONIST', 'owner');
        $other = $this->account('RECEPTIONIST', 'other');
        $self = $this->auth($owner);
        $profile = Receptionist::create(['account_id' => $owner->account_id, 'full_name' => 'Owner', 'identity_num' => 'SELF']);
        Receptionist::create(['account_id' => $other->account_id, 'full_name' => 'Other', 'identity_num' => 'OTHER']);
        $this->getJson('/api/receptionists')->assertUnauthorized();
        $this->getJson('/api/receptionists', $self)->assertForbidden();
        $this->getJson('/api/receptionists/me', $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Receptionist not found with email: admin@staff.test');
        $this->getJson('/api/receptionists/9999', $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Receptionist not found with id: 9999');
        $this->putJson('/api/receptionists/me', ['dateOfBirth' => today()->toDateString()], $self)->assertBadRequest()
            ->assertJsonPath('fullName', 'Họ tên không được để trống')->assertJsonPath('identityNum', 'Số CCCD không được để trống')
            ->assertJsonPath('dateOfBirth', 'Ngày sinh phải trong quá khứ');
        $this->putJson('/api/receptionists/me', ['accountId' => []], $self)->assertBadRequest()->assertContent(self::PARSE);
        $body = ['fullName' => 'Duplicate identity', 'identityNum' => 'OTHER'];
        $this->putJson('/api/receptionists/me', $body, $self)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Số CCCD đã tồn tại: OTHER');
        $this->putJson('/api/receptionists/'.$profile->receptionist_id, $body, $admin)->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->postJson('/api/receptionists', $body, $admin)->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->postJson('/api/receptionists', $body + ['accountId' => 9999], $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Account not found with id: 9999');
        $this->postJson('/api/receptionists', $body + ['accountId' => $other->account_id], $admin)
            ->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->assertDatabaseHas('receptionist', ['receptionist_id' => $profile->receptionist_id, 'identity_num' => 'SELF']);
    }
}

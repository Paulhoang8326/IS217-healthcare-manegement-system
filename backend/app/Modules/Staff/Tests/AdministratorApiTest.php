<?php

namespace App\Modules\Staff\Tests;

use App\Models\Administrator;

class AdministratorApiTest extends StaffTestCase
{
    public function test_crud_and_me_preserve_account_and_include_disabled_profiles(): void
    {
        $owner = $this->account('ADMIN', 'owner');
        $admin = $this->auth($owner);
        $other = $this->account('PATIENT', 'inactive', 0);
        $this->getJson('/api/administrators/me', $admin)->assertNotFound()
            ->assertContent('Tài khoản quản trị không tồn tại cho email: owner@staff.test');
        $id = $this->postJson('/api/administrators', ['accountId' => $owner->account_id, 'fullName' => 'Owner',
            'identityNum' => 'ADMIN-ID', 'gender' => 'other', 'phone' => '001'], $admin)->assertCreated()
            ->assertExactJson(['administratorId' => Administrator::max('administrator_id'), 'accountId' => $owner->account_id,
                'email' => $owner->email, 'fullName' => 'Owner', 'identityNum' => 'ADMIN-ID', 'gender' => 'OTHER',
                'phone' => '001', 'address' => null, 'dateOfBirth' => null, 'hireDate' => null, 'isActive' => 1])->json('administratorId');
        $this->postJson('/api/administrators', ['accountId' => $other->account_id, 'fullName' => 'Other', 'identityNum' => 'SECOND'], $admin)
            ->assertCreated();
        $this->putJson('/api/administrators/me', ['accountId' => $other->account_id, 'fullName' => 'Self',
            'phone' => null, 'identityNum' => null], $admin)->assertOk()
            ->assertJsonPath('phone', '001')->assertJsonPath('accountId', $owner->account_id)->assertJsonPath('identityNum', 'ADMIN-ID');
        $this->putJson("/api/administrators/$id", ['fullName' => 'Admin update'], $admin)->assertOk()
            ->assertJsonPath('fullName', 'Admin update');
        $this->getJson('/api/administrators/me', $admin)->assertOk()->assertJsonPath('administratorId', $id);
        $this->deleteJson("/api/administrators/$id", [], $admin)->assertNoContent();
        $this->getJson("/api/administrators/$id", $admin)->assertOk()->assertJsonPath('isActive', 0);
        $this->getJson('/api/administrators?size=1&sort=account.email,desc&sort=administratorId,asc', $admin)
            ->assertOk()->assertJsonPath('totalElements', 2)->assertJsonPath('content.0.isActive', 0);
    }

    public function test_errors_match_administrator_service(): void
    {
        $owner = $this->account('ADMIN', 'owner');
        $other = $this->account('ADMIN', 'other');
        $admin = $this->auth($owner);
        $this->getJson('/api/administrators')->assertUnauthorized();
        $this->getJson('/api/administrators', $this->auth($this->account('DOCTOR', 'doctor')))->assertForbidden();
        $this->postJson('/api/administrators', ['fullName' => 'Owner'], $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: The given id must not be null');
        $this->postJson('/api/administrators', ['fullName' => 'Owner', 'accountId' => 9999], $admin)->assertNotFound()
            ->assertContent('Không tìm thấy tài khoản với id: 9999');
        $this->postJson('/api/administrators', ['gender' => 'x', 'dateOfBirth' => '2999-01-01'], $admin)
            ->assertBadRequest()->assertExactJson(['fullName' => 'Họ tên không được để trống',
                'gender' => 'Giới tính chỉ được là MALE, FEMALE hoặc OTHER', 'dateOfBirth' => 'Ngày sinh không được lớn hơn hiện tại']);
        $this->postJson('/api/administrators', ['accountId' => []], $admin)->assertBadRequest()->assertContent(self::PARSE);
        $profile = Administrator::create(['account_id' => $owner->account_id, 'full_name' => 'Owner', 'identity_num' => 'OWNER']);
        $this->postJson('/api/administrators', ['fullName' => 'Duplicate', 'accountId' => $owner->account_id], $admin)
            ->assertConflict()->assertContent('Tài khoản này đã có hồ sơ quản trị viên');
        $this->postJson('/api/administrators', ['fullName' => 'Duplicate', 'accountId' => $other->account_id,
            'identityNum' => 'OWNER'], $admin)->assertConflict()->assertContent('Số CCCD đã tồn tại: OWNER');
        Administrator::create(['account_id' => $other->account_id, 'full_name' => 'Other', 'identity_num' => 'OTHER']);
        $body = ['fullName' => 'Owner', 'identityNum' => 'OTHER'];
        $this->putJson('/api/administrators/'.$profile->administrator_id, $body, $admin)
            ->assertConflict()->assertContent('Số CCCD đã tồn tại: OTHER');
        $this->putJson('/api/administrators/me', $body, $admin)->assertConflict()->assertContent('Số CCCD đã tồn tại: OTHER');
        $this->getJson('/api/administrators/9999', $admin)->assertNotFound()
            ->assertContent('Không tìm thấy quản trị viên với id: 9999');
    }
}

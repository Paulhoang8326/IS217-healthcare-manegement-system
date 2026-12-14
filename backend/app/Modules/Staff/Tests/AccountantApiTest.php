<?php

namespace App\Modules\Staff\Tests;

use App\Models\Accountant;

class AccountantApiTest extends StaffTestCase
{
    public function test_staff_profile_routes_and_partial_updates(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('ACCOUNTANT', 'owner');
        $self = $this->auth($owner);
        $other = $this->account('ACCOUNTANT', 'other');
        $body = ['fullName' => 'Profile', 'identityNum' => 'SELF', 'phone' => '001', 'qualification' => 'Diploma', 'experience' => 2];
        $profile = Accountant::create(['full_name' => 'Profile', 'identity_num' => 'SELF', 'phone' => '001',
            'account_id' => $owner->account_id, 'qualification' => 'Diploma', 'experience' => 2]);
        $id = $profile->accountant_id;
        $this->assertFalse(collect(app('router')->getRoutes())->contains(
            fn ($route) => $route->uri() === 'api/accountants' && in_array('POST', $route->methods(), true)
        ));

        $this->getJson('/api/accountants/'.$id, $admin)->assertOk()
            ->assertJsonPath('accountantId', $id)->assertJsonPath('accountId', $owner->account_id)
            ->assertJsonStructure(['accountantId', 'accountId', 'fullName', 'identityNum', 'gender', 'phone', 'address', 'dateOfBirth', 'hireDate', 'isActive', 'qualification', 'experience'])
            ->assertJsonMissingPath('email');
        $this->getJson('/api/accountants/me', $self)->assertOk()->assertJsonPath('accountantId', $id);
        $this->putJson('/api/accountants/me', $body + ['accountId' => $other->account_id, 'address' => 'Updated'], $self)
            ->assertOk()->assertJsonPath('accountId', $owner->account_id)->assertJsonPath('address', 'Updated');
        $this->putJson('/api/accountants/'.$id, ['fullName' => 'New name', 'phone' => null] + $body, $admin)
            ->assertOk()->assertJsonPath('fullName', 'New name')->assertJsonPath('phone', '001');
        $this->deleteJson('/api/accountants/'.$id, [], $admin)->assertNoContent();
        $otherProfile = Accountant::create([
            'account_id' => $other->account_id, 'full_name' => 'ZZZ Active', 'identity_num' => 'OTHER',
        ]);
        $list = '/api/accountants?size=1&sort=fullName,desc&sort=accountantId,asc';
        $this->getJson($list, $admin)->assertOk()
            ->assertJsonPath('content.0.accountantId', $otherProfile->accountant_id)
            ->assertJsonPath('totalElements', 2)->assertJsonPath('totalPages', 2);
        $this->getJson($list.'&page=1', $admin)->assertOk()
            ->assertJsonPath('content.0.accountantId', $id)->assertJsonPath('content.0.isActive', 0);
        $this->getJson('/api/accountants/me', $self)->assertOk()->assertJsonPath('isActive', 0);
    }

    public function test_guards_validation_and_duplicate_update_errors(): void
    {
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $owner = $this->account('ACCOUNTANT', 'owner');
        $other = $this->account('ACCOUNTANT', 'other');
        $self = $this->auth($owner);
        $profile = Accountant::create(['account_id' => $owner->account_id, 'full_name' => 'Owner', 'identity_num' => 'SELF']);
        Accountant::create(['account_id' => $other->account_id, 'full_name' => 'Other', 'identity_num' => 'OTHER']);
        $this->getJson('/api/accountants')->assertUnauthorized();
        $this->getJson('/api/accountants', $self)->assertForbidden();
        $this->getJson('/api/accountants/me', $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Accountant not found with email: admin@staff.test');
        $this->getJson('/api/accountants/9999', $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Accountant not found with id: 9999');
        $this->putJson('/api/accountants/me', ['experience' => -1], $self)->assertBadRequest()
            ->assertJsonPath('fullName', 'Họ tên không được để trống')->assertJsonPath('identityNum', 'Số CCCD không được để trống')
            ->assertJsonPath('experience', 'Kinh nghiệm không được âm');
        $this->putJson('/api/accountants/me', ['accountId' => []], $self)->assertBadRequest()->assertContent(self::PARSE);
        $body = ['fullName' => 'Duplicate identity', 'identityNum' => 'OTHER'];
        $this->putJson('/api/accountants/me', $body, $self)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Số CCCD đã tồn tại: OTHER');
        $this->putJson('/api/accountants/'.$profile->accountant_id, $body, $admin)->assertBadRequest()->assertContent(self::CONSTRAINT);
        $this->assertDatabaseHas('accountant', ['accountant_id' => $profile->accountant_id, 'identity_num' => 'SELF']);
    }
}

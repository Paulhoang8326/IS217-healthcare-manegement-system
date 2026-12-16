<?php

namespace App\Modules\Rbac\Tests;

use App\Models\Account;
use App\Models\AccountPermission;
use App\Models\Permission;
use App\Models\Role;
use App\Models\RolePermission;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Shared\PersonOneModuleTestCase;

class RbacTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const NOT_READABLE = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private function permission(string $name = 'VIEW_REPORT', ?string $detail = null): Permission
    {
        return Permission::create(['permission_name' => $name, 'detail' => $detail]);
    }

    public function test_every_endpoint_requires_a_token_and_role_admin_only(): void
    {
        $endpoints = [
            ['GET', '/api/roles'], ['GET', '/api/roles/1'], ['POST', '/api/roles'], ['PUT', '/api/roles/1'], ['DELETE', '/api/roles/1'],
            ['GET', '/api/permissions'], ['GET', '/api/permissions/1'], ['POST', '/api/permissions'], ['PUT', '/api/permissions/1'], ['DELETE', '/api/permissions/1'],
            ['POST', '/api/role-permissions'], ['DELETE', '/api/role-permissions'], ['GET', '/api/role-permissions/role/1'],
            ['POST', '/api/account-permissions'], ['DELETE', '/api/account-permissions'], ['GET', '/api/account-permissions/account/1'],
        ];
        foreach ($endpoints as [$method, $uri]) {
            $this->json($method, $uri)->assertUnauthorized();
            $body = $method === 'POST' && $uri === '/api/roles' ? ['roleName' => 'EXTRA'] : [];
            foreach (['RECEPTIONIST', 'DOCTOR', 'PATIENT', 'ACCOUNTANT', 'TECHNICIAN', 'PHARMACIST'] as $role) {
                $this->json($method, $uri, $body, $this->auth($role))->assertForbidden()
                    ->assertContent('You do not have permission to perform this action');
            }
        }
        $this->getJson('/api/roles', $this->auth())->assertOk();
    }

    public function test_create_role_binds_after_authentication_before_authorization(): void
    {
        $url = '/api/roles';
        $headers = $this->auth('TECHNICIAN');
        $this->call('POST', $url, [], [], [], ['CONTENT_TYPE' => 'application/json'], '{')->assertUnauthorized();
        $this->call('POST', $url, [], [], [], $this->transformHeadersToServerVars($headers + ['Content-Type' => 'application/json']), '{')
            ->assertBadRequest()->assertContent(self::NOT_READABLE);
        $this->postJson($url, ['roleName' => ''], $headers)->assertBadRequest()->assertExactJson(['roleName' => 'Role name is required']);
        $this->postJson($url, ['roleName' => 'EXTRA'], $headers)->assertForbidden();
        $this->assertDatabaseMissing('role', ['role_name' => 'EXTRA']);
    }

    public function test_role_crud_uppercases_name_and_keeps_null_fields(): void
    {
        $created = $this->postJson('/api/roles', ['roleName' => 'nurse', 'unknown' => 'ignored'], $this->auth())
            ->assertCreated()->assertExactJson(['roleId' => Role::where('role_name', 'NURSE')->value('role_id'), 'roleName' => 'NURSE', 'description' => null]);
        $id = $created->json('roleId');

        $this->getJson('/api/roles/'.$id, $this->auth())->assertOk()->assertJsonPath('roleName', 'NURSE');
        $this->assertContains('NURSE', array_column($this->getJson('/api/roles', $this->auth())->assertOk()->json(), 'roleName'));

        $this->putJson('/api/roles/'.$id, ['roleName' => 'head nurse', 'description' => 'Ward lead'], $this->auth())
            ->assertOk()->assertExactJson(['roleId' => $id, 'roleName' => 'HEAD NURSE', 'description' => 'Ward lead']);
        // A null description keeps the stored value, as in RoleMapper.updateEntityFromRequest.
        $this->putJson('/api/roles/'.$id, ['roleName' => 'HEAD NURSE'], $this->auth())
            ->assertOk()->assertJsonPath('description', 'Ward lead');

        $this->deleteJson('/api/roles/'.$id, [], $this->auth())->assertNoContent();
        $this->assertNull(Role::find($id));
    }

    public function test_role_duplicate_checks_match_java(): void
    {
        $this->account('DOCTOR');
        $this->postJson('/api/roles', ['roleName' => 'DOCTOR'], $this->auth())
            ->assertStatus(409)->assertContent('Role name already exists: DOCTOR');
        // QUIRK-NEW: the raw name passes the duplicate check, the uppercased name then violates the unique key.
        $this->postJson('/api/roles', ['roleName' => 'doctor'], $this->auth())
            ->assertStatus(400)->assertContent('Request violates database constraints. Please check unique fields, enum values and data types');

        $role = Role::create(['role_name' => 'EXTRA']);
        $this->putJson('/api/roles/'.$role->role_id, ['roleName' => 'EXTRA', 'description' => 'same id'], $this->auth())->assertOk();
        $this->putJson('/api/roles/'.$role->role_id, ['roleName' => 'DOCTOR'], $this->auth())
            ->assertStatus(409)->assertContent('Role name already exists: DOCTOR');
    }

    public function test_role_validation_and_body_parse_errors(): void
    {
        $this->postJson('/api/roles', [], $this->auth())->assertStatus(400)->assertContent(self::NOT_READABLE);
        $this->postJson('/api/roles', ['unknown' => 1], $this->auth())->assertStatus(400)->assertExactJson(['roleName' => 'Role name is required']);
        $this->postJson('/api/roles', ['roleName' => '   '], $this->auth())->assertStatus(400)->assertExactJson(['roleName' => 'Role name is required']);
        $this->postJson('/api/roles', ['roleName' => str_repeat('A', 101)], $this->auth())
            ->assertStatus(400)->assertExactJson(['roleName' => 'size must be between 0 and 100']);
        $this->postJson('/api/roles', ['roleName' => ['A']], $this->auth())->assertStatus(400)->assertContent(self::NOT_READABLE);
        $this->call('POST', '/api/roles', [], [], [], $this->transformHeadersToServerVars($this->auth() + ['Content-Type' => 'application/json']), '{"roleName":')
            ->assertStatus(400)->assertContent(self::NOT_READABLE);
    }

    public function test_role_not_found_and_delete_guards(): void
    {
        $this->getJson('/api/roles/999', $this->auth())->assertNotFound()->assertContent('Role not found: 999');
        $this->putJson('/api/roles/999', ['roleName' => 'X'], $this->auth())->assertNotFound()->assertContent('Role not found: 999');
        $this->deleteJson('/api/roles/999', [], $this->auth())->assertNotFound()->assertContent('Role not found: 999');

        $used = $this->account('DOCTOR')->role_id;
        $this->deleteJson('/api/roles/'.$used, [], $this->auth())
            ->assertStatus(400)->assertContent('Cannot delete role: it is assigned to one or more accounts');

        $role = Role::create(['role_name' => 'WITH_PERMISSION']);
        RolePermission::create(['role_id' => $role->role_id, 'permission_id' => $this->permission()->permission_id]);
        $this->deleteJson('/api/roles/'.$role->role_id, [], $this->auth())
            ->assertStatus(400)->assertContent('Request violates database constraints. Please check unique fields, enum values and data types');
        $this->assertNotNull(Role::find($role->role_id));
    }

    public function test_invalid_path_id_is_a_java_500_conversion_error(): void
    {
        $this->getJson('/api/roles/abc', $this->auth())->assertStatus(500)
            ->assertContent("An unexpected error occurred: Method parameter 'id': Failed to convert value of type 'java.lang.String' to required type 'java.lang.Long'; For input string: \"abc\"");
        $this->getJson('/api/role-permissions/role/abc', $this->auth())->assertStatus(500)
            ->assertContent("An unexpected error occurred: Method parameter 'roleId': Failed to convert value of type 'java.lang.String' to required type 'java.lang.Long'; For input string: \"abc\"");
    }

    public function test_permission_crud_keeps_name_case(): void
    {
        $created = $this->postJson('/api/permissions', ['permissionName' => 'view_report', 'detail' => 'Reports'], $this->auth())
            ->assertCreated()->assertJsonPath('permissionName', 'view_report')->assertJsonPath('detail', 'Reports');
        $id = $created->json('permissionId');
        $this->assertCount(3, $created->json());

        $this->postJson('/api/permissions', ['permissionName' => 'view_report'], $this->auth())
            ->assertStatus(409)->assertContent('Permission name already exists: view_report');
        $this->postJson('/api/permissions', ['permissionName' => 'VIEW_REPORT'], $this->auth())->assertCreated();

        $this->putJson('/api/permissions/'.$id, ['permissionName' => 'VIEW_REPORT'], $this->auth())
            ->assertStatus(409)->assertContent('Permission name already exists: VIEW_REPORT');
        $this->putJson('/api/permissions/'.$id, ['permissionName' => 'edit_report'], $this->auth())
            ->assertOk()->assertExactJson(['permissionId' => $id, 'permissionName' => 'edit_report', 'detail' => 'Reports']);

        $this->getJson('/api/permissions/'.$id, $this->auth())->assertOk()->assertJsonPath('permissionName', 'edit_report');
        $this->assertCount(2, $this->getJson('/api/permissions', $this->auth())->assertOk()->json());
        $this->getJson('/api/permissions/999', $this->auth())->assertNotFound()->assertContent('Permission not found: 999');
        $this->postJson('/api/permissions', ['permissionName' => ''], $this->auth())
            ->assertStatus(400)->assertExactJson(['permissionName' => 'Permission name is required']);

        $this->deleteJson('/api/permissions/'.$id, [], $this->auth())->assertNoContent();
        $this->deleteJson('/api/permissions/'.$id, [], $this->auth())->assertNotFound()->assertContent('Permission not found: '.$id);
    }

    public function test_permission_delete_is_blocked_by_role_then_account_assignments(): void
    {
        $permission = $this->permission();
        RolePermission::create(['role_id' => $this->account('DOCTOR')->role_id, 'permission_id' => $permission->permission_id]);
        AccountPermission::create(['account_id' => $this->account('PATIENT')->account_id, 'permission_id' => $permission->permission_id]);
        $this->deleteJson('/api/permissions/'.$permission->permission_id, [], $this->auth())
            ->assertStatus(400)->assertContent('Cannot delete permission: it is assigned to one or more roles');

        RolePermission::query()->delete();
        $this->deleteJson('/api/permissions/'.$permission->permission_id, [], $this->auth())
            ->assertStatus(400)->assertContent('Cannot delete permission: it is assigned to one or more accounts');
    }

    public function test_role_permission_assign_revoke_and_list(): void
    {
        $roleId = $this->account('DOCTOR')->role_id;
        $first = $this->permission('A');
        $second = $this->permission('B');
        $body = ['roleId' => $roleId, 'permissionId' => $first->permission_id];

        $this->postJson('/api/role-permissions', $body, $this->auth())->assertCreated()
            ->assertExactJson(['roleId' => $roleId, 'roleName' => 'DOCTOR', 'permissionId' => $first->permission_id, 'permissionName' => 'A']);
        $this->postJson('/api/role-permissions', $body, $this->auth())->assertStatus(409)->assertContent('Role already has this permission');
        $this->postJson('/api/role-permissions', ['roleId' => $roleId, 'permissionId' => $second->permission_id], $this->auth())->assertCreated();

        $this->getJson('/api/role-permissions/role/'.$roleId, $this->auth())->assertOk()->assertExactJson([
            ['roleId' => $roleId, 'roleName' => 'DOCTOR', 'permissionId' => $first->permission_id, 'permissionName' => 'A'],
            ['roleId' => $roleId, 'roleName' => 'DOCTOR', 'permissionId' => $second->permission_id, 'permissionName' => 'B'],
        ]);

        $this->deleteJson('/api/role-permissions', $body, $this->auth())->assertNoContent();
        $this->deleteJson('/api/role-permissions', $body, $this->auth())->assertNotFound()->assertContent('Role does not have this permission');
        $this->assertSame([$second->permission_id], RolePermission::where('role_id', $roleId)->pluck('permission_id')->all());
    }

    public function test_role_permission_errors(): void
    {
        $roleId = $this->account('DOCTOR')->role_id;
        $permission = $this->permission();
        $this->postJson('/api/role-permissions', ['roleId' => 999, 'permissionId' => 998], $this->auth())
            ->assertNotFound()->assertContent('Role not found: 999');
        $this->postJson('/api/role-permissions', ['roleId' => $roleId, 'permissionId' => 998], $this->auth())
            ->assertNotFound()->assertContent('Permission not found: 998');
        $this->postJson('/api/role-permissions', ['unknown' => 1], $this->auth())->assertStatus(400)
            ->assertExactJson(['roleId' => 'Role ID is required', 'permissionId' => 'Permission ID is required']);
        $this->postJson('/api/role-permissions', ['roleId' => 'abc', 'permissionId' => $permission->permission_id], $this->auth())
            ->assertStatus(400)->assertContent(self::NOT_READABLE);
        $this->deleteJson('/api/role-permissions', ['unknown' => 1], $this->auth())->assertStatus(400)
            ->assertExactJson(['roleId' => 'Role ID is required', 'permissionId' => 'Permission ID is required']);
        $this->getJson('/api/role-permissions/role/999', $this->auth())->assertNotFound()->assertContent('Role not found: 999');
        $this->getJson('/api/role-permissions/role/'.$roleId, $this->auth())->assertOk()->assertExactJson([]);
    }

    public function test_composite_keys_sharing_one_column_are_revoked_independently(): void
    {
        $doctorRole = $this->account('DOCTOR')->role_id;
        $patientRole = $this->account('PATIENT')->role_id;
        $first = $this->permission('A');
        $second = $this->permission('B');
        foreach ([[$doctorRole, $first], [$doctorRole, $second], [$patientRole, $first]] as [$role, $permission]) {
            RolePermission::create(['role_id' => $role, 'permission_id' => $permission->permission_id]);
        }
        $this->deleteJson('/api/role-permissions', ['roleId' => $doctorRole, 'permissionId' => $first->permission_id], $this->auth())->assertNoContent();
        $this->assertSame(2, RolePermission::count());
        $this->assertTrue(RolePermission::where(['role_id' => $doctorRole, 'permission_id' => $second->permission_id])->exists());
        $this->assertTrue(RolePermission::where(['role_id' => $patientRole, 'permission_id' => $first->permission_id])->exists());

        $doctor = $this->account('DOCTOR');
        $patient = $this->account('PATIENT');
        foreach ([[$doctor, $first], [$doctor, $second], [$patient, $second]] as [$account, $permission]) {
            AccountPermission::create(['account_id' => $account->account_id, 'permission_id' => $permission->permission_id]);
        }
        $this->deleteJson('/api/account-permissions', ['accountId' => $doctor->account_id, 'permissionId' => $second->permission_id], $this->auth())->assertNoContent();
        $this->assertSame(2, AccountPermission::count());
        $this->assertTrue(AccountPermission::where(['account_id' => $doctor->account_id, 'permission_id' => $first->permission_id])->exists());
        $this->assertTrue(AccountPermission::where(['account_id' => $patient->account_id, 'permission_id' => $second->permission_id])->exists());
    }

    public function test_account_permission_assign_revoke_and_list(): void
    {
        $account = $this->account('PATIENT');
        $permission = $this->permission('A', 'detail');
        $body = ['accountId' => $account->account_id, 'permissionId' => $permission->permission_id];

        $expected = ['accountId' => $account->account_id, 'email' => 'patient@person-one.test', 'permissionId' => $permission->permission_id, 'permissionName' => 'A'];
        $this->postJson('/api/account-permissions', $body, $this->auth())->assertCreated()->assertExactJson($expected);
        $this->postJson('/api/account-permissions', $body, $this->auth())
            ->assertStatus(409)->assertContent('This permission is already assigned to this account');
        $this->getJson('/api/account-permissions/account/'.$account->account_id, $this->auth())->assertOk()->assertExactJson([$expected]);

        $this->deleteJson('/api/account-permissions', $body, $this->auth())->assertNoContent();
        $this->deleteJson('/api/account-permissions', $body, $this->auth())
            ->assertNotFound()->assertContent('This permission is not assigned to this account');
    }

    public function test_account_permission_rejects_inherited_permission_and_listing_skips_it(): void
    {
        $account = $this->account('PATIENT');
        $permission = $this->permission();
        RolePermission::create(['role_id' => $account->role_id, 'permission_id' => $permission->permission_id]);
        $this->postJson('/api/account-permissions', ['accountId' => $account->account_id, 'permissionId' => $permission->permission_id], $this->auth())
            ->assertStatus(409)->assertContent("Account's role already has this permission");
        $this->getJson('/api/account-permissions/account/'.$account->account_id, $this->auth())->assertOk()->assertExactJson([]);
    }

    public function test_account_permission_requires_an_active_account(): void
    {
        $permission = $this->permission();
        $inactive = Account::create(['email' => 'inactive@rbac.test', 'role_id' => $this->account('PATIENT')->role_id, 'is_active' => 0]);
        $this->postJson('/api/account-permissions', ['accountId' => $inactive->account_id, 'permissionId' => $permission->permission_id], $this->auth())
            ->assertNotFound()->assertContent('Account not found: '.$inactive->account_id);
        $this->getJson('/api/account-permissions/account/'.$inactive->account_id, $this->auth())
            ->assertNotFound()->assertContent('Account not found: '.$inactive->account_id);
        $this->postJson('/api/account-permissions', ['accountId' => 999, 'permissionId' => 998], $this->auth())
            ->assertNotFound()->assertContent('Account not found: 999');
        $this->postJson('/api/account-permissions', ['accountId' => $this->account('PATIENT')->account_id, 'permissionId' => 998], $this->auth())
            ->assertNotFound()->assertContent('Permission not found: 998');
        $this->postJson('/api/account-permissions', ['permissionId' => 1], $this->auth())
            ->assertStatus(400)->assertExactJson(['accountId' => 'Account ID is required']);
    }
}

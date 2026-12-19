<?php

use App\Modules\Rbac\Controllers\AccountPermissionController;
use App\Modules\Rbac\Controllers\PermissionController;
use App\Modules\Rbac\Controllers\RoleController;
use App\Modules\Rbac\Controllers\RolePermissionController;
use Illuminate\Support\Facades\Route;

Route::post('roles', [RoleController::class, 'create']);
Route::prefix('roles')->controller(RoleController::class)->middleware('role:hasAuthority,ROLE_ADMIN')->group(function (): void {
    Route::get('/', 'getAll');
    Route::get('/{id}', 'getById');
    Route::put('/{id}', 'update');
    Route::delete('/{id}', 'delete');
});

Route::prefix('permissions')->controller(PermissionController::class)->middleware('role:hasAuthority,ROLE_ADMIN')->group(function (): void {
    Route::get('/', 'getAll');
    Route::get('/{id}', 'getById');
    Route::post('/', 'create');
    Route::put('/{id}', 'update');
    Route::delete('/{id}', 'delete');
});

Route::prefix('role-permissions')->controller(RolePermissionController::class)->middleware('role:hasAuthority,ROLE_ADMIN')->group(function (): void {
    Route::post('/', 'assign');
    Route::delete('/', 'revoke');
    Route::get('/role/{roleId}', 'getByRoleId');
});

Route::prefix('account-permissions')->controller(AccountPermissionController::class)->middleware('role:hasAuthority,ROLE_ADMIN')->group(function (): void {
    Route::post('/', 'assign');
    Route::delete('/', 'revoke');
    Route::get('/account/{accountId}', 'getByAccountId');
});

<?php

use App\Modules\Facility\Controllers\BedController;
use App\Modules\Facility\Controllers\BranchController;
use App\Modules\Facility\Controllers\RoomController;
use App\Modules\Facility\Controllers\RoomTypeController;
use Illuminate\Support\Facades\Route;

Route::prefix('branches')->controller(BranchController::class)->group(function (): void {
    Route::get('/', 'getAll')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST,ROLE_DOCTOR');
    Route::get('/{id}', 'getById')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST,ROLE_DOCTOR');
    Route::post('/', 'create')->middleware('role:hasAuthority,ROLE_ADMIN');
    Route::put('/{id}', 'update')->middleware('role:hasAuthority,ROLE_ADMIN');
    Route::delete('/{id}', 'delete')->middleware('role:hasAuthority,ROLE_ADMIN');
});

Route::prefix('room-types')->controller(RoomTypeController::class)->group(function (): void {
    Route::get('/', 'getAllRoomTypes')->middleware('role:isAuthenticated');
    Route::get('/{id}', 'getRoomTypeById')->middleware('role:isAuthenticated');
    Route::post('/', 'createRoomType')->middleware('role:hasAuthority,ROLE_ADMIN');
    Route::put('/{id}', 'updateRoomType')->middleware('role:hasAuthority,ROLE_ADMIN');
    Route::delete('/{id}', 'deleteRoomType')->middleware('role:hasAuthority,ROLE_ADMIN');
});

Route::prefix('rooms')->controller(RoomController::class)->group(function (): void {
    Route::get('/', 'getAllRooms')->middleware('role:isAuthenticated');
    Route::get('/{id}', 'getRoomById')->middleware('role:isAuthenticated');
    Route::post('/', 'createRoom')->middleware('role:hasAuthority,ROLE_ADMIN');
    Route::put('/{id}', 'updateRoom')->middleware('role:hasAuthority,ROLE_ADMIN');
    Route::delete('/{id}', 'deleteRoom')->middleware('role:hasAuthority,ROLE_ADMIN');
});

Route::controller(BedController::class)->group(function (): void {
    Route::get('/rooms/{roomId}/beds', 'getBedsByRoom')->middleware('role:isAuthenticated');
    Route::post('/rooms/{roomId}/beds', 'addBed')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST');
    Route::put('/beds/{id}', 'updateBed')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST');
    Route::delete('/beds/{id}', 'deleteBed')->middleware('role:hasAnyAuthority,ROLE_ADMIN,ROLE_RECEPTIONIST');
});

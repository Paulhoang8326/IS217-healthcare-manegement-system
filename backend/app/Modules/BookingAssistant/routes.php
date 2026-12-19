<?php

use App\Modules\BookingAssistant\Controllers\ConversationController;
use App\Modules\BookingAssistant\Controllers\ScheduleSearchController;
use Illuminate\Support\Facades\Route;

Route::prefix('booking-assistant')->middleware('role:PATIENT')->group(function (): void {
    Route::get('/context', [ScheduleSearchController::class, 'context']);
    Route::get('/specialties', [ScheduleSearchController::class, 'specialties']);
    Route::get('/schedules', [ScheduleSearchController::class, 'search']);
    Route::get('/sessions', [ConversationController::class, 'history']);
    Route::post('/sessions', [ConversationController::class, 'start']);
    Route::get('/sessions/active', [ConversationController::class, 'active']);
    Route::post('/sessions/{conversationId}/close', [ConversationController::class, 'close'])->whereUuid('conversationId');
    Route::get('/sessions/{conversationId}', [ConversationController::class, 'recent'])->whereUuid('conversationId');
    Route::post('/sessions/{conversationId}/booking', [ConversationController::class, 'booking'])->whereUuid('conversationId');
    Route::get('/turns/{messageId}', [ConversationController::class, 'find'])->whereUuid('messageId');
    Route::post('/turns', [ConversationController::class, 'append']);
});

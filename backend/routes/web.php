<?php

use Illuminate\Support\Facades\Route;

Route::get('/', function () {
    return view('welcome');
});

Route::redirect('/swagger-ui.html', '/swagger-ui/index.html');
Route::view('/swagger-ui/index.html', 'swagger');
Route::get('/v3/api-docs', function () {
    return response()->file(app_path('Modules/MedicalRecord/openapi.json'), ['Content-Type' => 'application/json']);
});

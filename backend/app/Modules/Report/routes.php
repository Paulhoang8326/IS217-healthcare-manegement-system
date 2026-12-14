<?php

use App\Modules\Report\Controllers\RevenueReportController;
use Illuminate\Support\Facades\Route;

Route::get('reports/revenue', [RevenueReportController::class, 'getRevenueReport']);

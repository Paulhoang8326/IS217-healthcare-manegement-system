<?php

namespace App\Modules\Report\Tests;

use App\Models\Appointment;
use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Models\PaymentRecord;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Shared\PersonOneModuleTestCase;

class RevenueReportApiTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const URL = '/api/reports/revenue';

    public function test_reports_successful_transactions_in_range_and_uses_current_lot_quantity(): void
    {
        $appointment = Appointment::create([
            'patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => $this->schedule()->doctor_schedule_id,
            'appointment_code' => 'APP-REPORT-TEST',
        ]);
        $invoice = PaymentRecord::create([
            'appointment_id' => $appointment->appointment_id,
            'request_code' => 'REPORT-TEST',
            'total_price' => '999.00',
        ]);
        $defaults = ['payment_record_id' => $invoice->payment_record_id, 'process_status' => 'SUCCESS'];
        DB::table('payment_transaction')->insert([
            ['transaction_date' => '2026-11-01 00:00:00.000000', 'gateway' => '123', 'transfer_amount' => '9.25'] + $defaults,
            ['transaction_date' => '2026-11-30 23:59:59.999999', 'gateway' => ' 123 ', 'transfer_amount' => '10.75'] + $defaults,
            ['transaction_date' => '2026-11-30 12:00:00.000000', 'gateway' => '123', 'transfer_amount' => '99.00', 'process_status' => 'FAILED'] + $defaults,
            ['transaction_date' => '2026-12-01 00:00:00.000000', 'gateway' => '123', 'transfer_amount' => '99.00'] + $defaults,
        ]);
        $lot = $this->lot(5, '2.50');

        $url = self::URL.'?toDate=2026-11-30';
        $this->getJson($url, $this->auth('ACCOUNTANT'))->assertOk()->assertExactJson([
            'fromDate' => '2026-11-01',
            'toDate' => '2026-11-30',
            'totalRevenue' => 20,
            'totalExpense' => 12.5,
            'netProfit' => 7.5,
            'transactionCount' => 2,
            'revenueByDate' => [
                ['key' => '2026-11-01', 'totalAmount' => 9.25, 'transactionCount' => 1],
                ['key' => '2026-11-30', 'totalAmount' => 10.75, 'transactionCount' => 1],
            ],
            'revenueByGateway' => [
                ['key' => '123', 'totalAmount' => 9.25, 'transactionCount' => 1],
                ['key' => ' 123 ', 'totalAmount' => 10.75, 'transactionCount' => 1],
            ],
            'revenueByOwnerType' => [['key' => 'APPOINTMENT', 'totalAmount' => 20, 'transactionCount' => 2]],
        ]);

        $lot->update(['quantity' => 3]);
        $this->getJson($url.'&gateway=%20123%20&ownerType=APPOINTMENT', $this->auth())
            ->assertOk()
            ->assertJsonPath('transactionCount', 1)
            ->assertJsonPath('totalRevenue', 9.25)
            ->assertJsonPath('totalExpense', 7.5)
            ->assertJsonPath('netProfit', 1.75);

        $this->getJson($url.'&ownerType=PRESCRIPTION', $this->auth())
            ->assertOk()
            ->assertJsonPath('transactionCount', 0)
            ->assertJsonPath('totalExpense', 7.5)
            ->assertJsonPath('revenueByOwnerType', []);

        $this->getJson($url.'&gateway%5B%5D=123', $this->auth())
            ->assertOk()->assertJsonPath('totalRevenue', 9.25);
        $this->getJson($url.'&gateway=123&gateway=other', $this->auth())
            ->assertOk()->assertJsonPath('totalRevenue', 0);
    }

    public function test_expense_and_profit_keep_the_exact_decimal_in_json(): void
    {
        $this->lot(10001, '9999999999999.99');

        $content = $this->getJson(self::URL, $this->auth())->assertOk()->getContent();

        $this->assertStringContainsString('"totalExpense":100009999999999899.99', $content);
        $this->assertStringContainsString('"netProfit":-100009999999999899.99', $content);
    }

    public function test_default_dates_and_empty_breakdowns(): void
    {
        $this->getJson(self::URL.'?fromDate=&toDate=', $this->auth())->assertOk()->assertExactJson([
            'fromDate' => '2026-11-01',
            'toDate' => '2026-11-17',
            'totalRevenue' => 0,
            'totalExpense' => 0,
            'netProfit' => 0,
            'transactionCount' => 0,
            'revenueByDate' => [],
            'revenueByGateway' => [],
            'revenueByOwnerType' => [],
        ]);
    }

    public function test_query_errors_and_authorization_keep_the_java_order(): void
    {
        $this->getJson(self::URL.'?fromDate=invalid')->assertUnauthorized()
            ->assertContent('Missing Authorization Bearer token');
        $this->getJson(self::URL, $this->auth('DOCTOR'))->assertForbidden()
            ->assertContent('You do not have permission to perform this action');
        $this->getJson(self::URL.'?fromDate=2026-02-29&fromDate=2026-02-28', $this->auth('DOCTOR'))->assertStatus(500)
            ->assertContent("An unexpected error occurred: Method parameter 'fromDate': Failed to convert value of type 'java.lang.String[]' to required type 'java.time.LocalDate'; "
                .'Failed to convert from type [java.lang.String] to type [@org.springframework.web.bind.annotation.RequestParam @org.springframework.format.annotation.DateTimeFormat java.time.LocalDate] for value [2026-02-29]');
        $this->getJson(self::URL.'?ownerType=appointment', $this->auth())->assertStatus(500)
            ->assertContent("An unexpected error occurred: Method parameter 'ownerType': Failed to convert value of type 'java.lang.String' to required type 'com.healthcare.backend.entity.enums.RevenueOwnerType'; "
                .'Failed to convert from type [java.lang.String] to type [@org.springframework.web.bind.annotation.RequestParam com.healthcare.backend.entity.enums.RevenueOwnerType] for value [appointment]');
        $this->getJson(self::URL.'?fromDate=2026-11-20&toDate=2026-11-17', $this->auth())
            ->assertBadRequest()->assertContent('fromDate must be before or equal to toDate');
    }

    private function lot(int $quantity, string $price): MedicineLot
    {
        $medicine = Medicine::create(['medicine_name' => 'Report test medicine', 'unit' => 'tablet']);

        return MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'REPORT-LOT',
            'expiry_date' => '2026-01-01',
            'quantity' => $quantity,
            'import_price' => $price,
            'import_date' => '2026-11-01',
            'is_active' => 0,
        ]);
    }
}

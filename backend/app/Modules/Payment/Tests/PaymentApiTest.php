<?php

namespace App\Modules\Payment\Tests;

use App\Models\Appointment;
use App\Models\LabTestRequest;
use App\Models\MedicalRecord;
use App\Models\MedicalServiceRequest;
use App\Models\PaymentRecord;
use App\Models\PaymentTransaction;
use App\Models\Prescription;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Shared\PersonOneModuleTestCase;

class PaymentApiTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private int $sequence = 0;

    private function invoice(string $owner = 'mr', array $attributes = []): PaymentRecord
    {
        $number = ++$this->sequence;
        $appointment = Appointment::create(['patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => $this->schedule(['schedule_date' => '2026-11-'.(17 + $number)])->doctor_schedule_id,
            'appointment_code' => 'APT-PAYMENT'.$number, 'status' => 'IN_PROGRESS']);
        $record = MedicalRecord::create(['appointment_id' => $appointment->appointment_id,
            'patient_id' => $this->patient->patient_id, 'doctor_id' => $this->doctor->doctor_id,
            'initial_diagnosis' => 'Payment test', 'status' => 'DRAFT', 'total_price' => '50.00']);
        if ($owner === 'mr') {
            LabTestRequest::create(['med_record_id' => $record->med_record_id, 'request_code' => 'P44-LAB-'.$number, 'total_price' => '30.00']);
            MedicalServiceRequest::create(['med_record_id' => $record->med_record_id, 'request_code' => 'P44-SVC-'.$number, 'total_price' => '20.00']);
            $foreignKey = ['med_record_id' => $record->med_record_id];
            $code = 'MR-'.$record->med_record_id;
        } else {
            $prescription = Prescription::create(['med_record_id' => $record->med_record_id]);
            $foreignKey = ['prescription_id' => $prescription->prescription_id];
            $code = 'PR-'.$prescription->prescription_id;
        }

        return PaymentRecord::create($attributes + $foreignKey + ['request_code' => $code, 'total_price' => '50.00']);
    }

    private function cashUrl(PaymentRecord $invoice, string $owner = 'mr'): string
    {
        return '/api/payment-records/'.($owner === 'mr' ? 'medical-records/'.$invoice->med_record_id : 'prescriptions/'.$invoice->prescription_id).'/cash';
    }

    private function webhookUrl(string $owner): string
    {
        return '/api/payment-records/'.($owner === 'mr' ? 'medical-records' : 'prescriptions').'/sepay/webhook';
    }

    private function payload(PaymentRecord $invoice, array $extra = []): array
    {
        return $extra + ['id' => 44001, 'transferType' => 'in', 'transferAmount' => 50,
            'accountNumber' => '123456', 'content' => $invoice->request_code];
    }

    #[DataProvider('roles')]
    public function test_authorization_matrix(string $role, int $readStatus, int $mrStatus, int $prStatus): void
    {
        $invoice = $this->invoice();
        $this->patient->update(['account_id' => $this->account('PATIENT')->account_id]);
        $headers = $this->auth($role);
        $this->getJson('/api/payment-records', $headers)->assertStatus($readStatus);
        $this->getJson('/api/payment-records/'.$invoice->payment_record_id, $headers)->assertStatus($readStatus);
        $this->postJson($this->cashUrl($invoice), ['receivedAmount' => 50], $headers)->assertStatus($mrStatus);
        $prescription = $this->invoice('pr');
        $this->postJson($this->cashUrl($prescription, 'pr'), [], $headers)->assertStatus($prStatus);
    }

    public static function roles(): iterable
    {
        yield ['ADMIN', 404, 200, 200];
        yield ['ACCOUNTANT', 200, 200, 200];
        yield ['RECEPTIONIST', 200, 200, 403];
        yield ['PATIENT', 200, 403, 403];
        yield ['DOCTOR', 403, 403, 403];
        yield ['TECHNICIAN', 403, 403, 403];
        yield ['PHARMACIST', 403, 403, 200];
    }

    public function test_cash_syncs_billing_and_pays_all_requests_atomically(): void
    {
        $invoice = $this->invoice('mr', ['total_price' => '1.00']);
        $invoice->medicalRecord->update(['total_price' => '1.00']);
        $this->postJson($this->cashUrl($invoice), ['receivedAmount' => '50.000', 'receiptNumber' => ' receipt ', 'note' => ' note '], $this->auth('ACCOUNTANT'))
            ->assertOk()->assertJsonPath('paymentStatus', 'PAID')->assertJsonPath('totalPrice', 50)
            ->assertJsonPath('transactions.0.gateway', 'CASH')->assertJsonPath('transactions.0.transferType', 'cash')
            ->assertJsonPath('transactions.0.content', ' note ')->assertJsonPath('transactions.0.receiptNumber', ' receipt ');
        $this->assertSame('IN_PROGRESS', $invoice->medicalRecord->fresh()->getAttribute('status')->value);
        $this->assertSame(2, $invoice->medicalRecord->fresh()->version_number);
        $this->assertSame('PAID', LabTestRequest::firstOrFail()->getAttribute('payment_status')->value);
        $this->assertSame('PAID', MedicalServiceRequest::firstOrFail()->getAttribute('payment_status')->value);
        $this->assertNotNull(LabTestRequest::firstOrFail()->getAttribute('paid_at'));
    }

    public function test_amount_failure_rolls_back_billing_and_created_invoice(): void
    {
        $invoice = $this->invoice();
        $record = $invoice->medicalRecord;
        $record->update(['total_price' => '7.00']);
        $invoice->delete();
        $this->postJson($this->cashUrl($invoice), ['receivedAmount' => 49], $this->auth('ACCOUNTANT'))
            ->assertStatus(400)->assertContent('Received amount must match medical record total price');
        $this->assertSame(0, PaymentRecord::count());
        $this->assertSame(0, PaymentTransaction::count());
        $this->assertSame('7.00', $record->fresh()->total_price);
        $this->assertSame('DRAFT', $record->fresh()->getAttribute('status')->value);
        $this->assertSame('UNPAID', LabTestRequest::firstOrFail()->getAttribute('payment_status')->value);
    }

    #[DataProvider('invalidCash')]
    public function test_cash_request_constraints(array $body, array $errors): void
    {
        $invoice = $this->invoice();
        $this->postJson($this->cashUrl($invoice), $body === [] ? ['ignored' => true] : $body, $this->auth('RECEPTIONIST'))->assertStatus(400)->assertExactJson($errors);
        $this->assertSame(0, PaymentTransaction::count());
    }

    public static function invalidCash(): iterable
    {
        yield [[], ['receivedAmount' => 'Received amount is required']];
        yield [['receivedAmount' => null], ['receivedAmount' => 'Received amount is required']];
        yield [['receivedAmount' => 0], ['receivedAmount' => 'Received amount must be greater than 0']];
        yield [['receivedAmount' => '0.009'], ['receivedAmount' => 'Received amount must be greater than 0']];
        yield [['receivedAmount' => 50, 'receiptNumber' => str_repeat('x', 101)], ['receiptNumber' => 'Receipt number must not exceed 100 characters']];
        yield [['receivedAmount' => 50, 'note' => str_repeat('x', 501)], ['note' => 'Note must not exceed 500 characters']];
    }

    public function test_prescription_cash_ignores_body_and_is_idempotent(): void
    {
        $invoice = $this->invoice('pr');
        $headers = $this->auth('PHARMACIST');
        $this->call('POST', $this->cashUrl($invoice, 'pr'), [], [], [], ['HTTP_AUTHORIZATION' => $headers['Authorization'], 'CONTENT_TYPE' => 'application/json'], '{')->assertOk();
        $this->postJson($this->cashUrl($invoice, 'pr'), ['receivedAmount' => 1], $headers)->assertOk();
        $this->assertSame(1, PaymentTransaction::count());
        $this->assertSame('50.00', $invoice->fresh()->received_amount);
        $this->assertSame('DRAFT', $invoice->prescription->medicalRecord->getAttribute('status')->value);
    }

    public function test_webhooks_keep_duplicate_transaction_cross_owner_behavior(): void
    {
        $mr = $this->invoice();
        $pr = $this->invoice('pr');
        $headers = ['X-Secret-Key' => 'webhook-test-secret'];
        $this->postJson($this->webhookUrl('mr'), $this->payload($mr), $headers)->assertOk()->assertJsonPath('medicalRecordId', $mr->med_record_id);
        $this->postJson($this->webhookUrl('pr'), $this->payload($pr, ['content' => 'invalid code']), $headers)->assertOk()->assertExactJson(['success' => true, 'prescriptionId' => 0, 'requestCode' => $mr->request_code]);
        $this->postJson($this->webhookUrl('mr'), $this->payload($mr, ['id' => 44002]), $headers)->assertOk();
        $this->assertSame(1, PaymentTransaction::count());
        $this->assertSame('UNPAID', $pr->fresh()->getAttribute('payment_status')->value);
    }

    public function test_live_webhooks_dispatch_once_and_keep_the_original_invoice_on_replay(): void
    {
        config(['sepay.mode' => 'live', 'sepay.bank' => 'BIDV', 'sepay.account-number' => '123456',
            'sepay.virtual-account' => '96247EXAMPLE', 'sepay.live-webhook-secret' => 'live-test-only']);
        $mr = $this->invoice();
        $pr = $this->invoice('pr');
        $live = ['gateway' => 'BIDV', 'subAccount' => '96247EXAMPLE'];
        $headers = ['Authorization' => 'Apikey live-test-only'];
        $dispatch = '/api/appointments/sepay/webhook';

        $this->postJson($dispatch, $this->payload($mr, $live + ['description' => $pr->request_code]), $headers)
            ->assertBadRequest();
        $this->postJson($this->webhookUrl('mr'), $this->payload($mr, $live + ['transferAmount' => 50.9]), $headers)
            ->assertBadRequest();
        $this->postJson($this->webhookUrl('pr'), $this->payload($mr, $live), $headers)->assertBadRequest();
        $this->assertDatabaseCount('payment_transaction', 0);

        $this->postJson($dispatch, $this->payload($mr, $live + ['code' => $mr->request_code]), $headers)
            ->assertOk()->assertJsonPath('medicalRecordId', $mr->med_record_id);
        $this->postJson($this->webhookUrl('mr'), $this->payload($mr, $live + ['transferAmount' => 1]), $headers)
            ->assertOk()->assertJsonPath('medicalRecordId', $mr->med_record_id);
        $this->postJson($dispatch, $this->payload($pr, $live), $headers)->assertBadRequest();
        $this->postJson($dispatch, $this->payload($mr, $live + ['id' => 44002]), $headers)->assertBadRequest();
        $this->assertDatabaseCount('payment_transaction', 1);
        $this->assertSame('UNPAID', $pr->refresh()->getAttribute('payment_status')->value);
        $this->postJson($dispatch, $this->payload($pr, $live + ['id' => 44003]), $headers)
            ->assertOk()->assertJsonPath('prescriptionId', $pr->prescription_id);
        $this->assertDatabaseCount('payment_transaction', 2);
    }

    #[DataProvider('liveCompactOwners')]
    public function test_live_compact_reference_confirms_once_with_canonical_replay(string $owner): void
    {
        config(['sepay.mode' => 'live', 'sepay.bank' => 'BIDV', 'sepay.account-number' => '123456',
            'sepay.virtual-account' => '96247EXAMPLE', 'sepay.live-webhook-secret' => 'live-test-only']);
        $invoice = $this->invoice($owner);
        $other = $this->invoice($owner);
        $compact = str_replace('-', '', $invoice->request_code);
        $headers = ['Authorization' => 'Apikey live-test-only'];
        $live = ['gateway' => 'BIDV', 'subAccount' => '96247EXAMPLE'];
        $dispatch = '/api/appointments/sepay/webhook';
        $ownerKey = $owner === 'mr' ? 'medicalRecordId' : 'prescriptionId';
        $ownerId = $owner === 'mr' ? $invoice->med_record_id : $invoice->prescription_id;

        $this->postJson($dispatch, $this->payload($invoice, $live + ['content' => $compact.'X']), $headers)->assertBadRequest();
        $this->postJson($dispatch, $this->payload($invoice, $live + ['content' => $compact, 'code' => $other->request_code]), $headers)->assertBadRequest();
        $this->postJson($dispatch, $this->payload($invoice, $live + ['content' => $compact, 'transferAmount' => 49]), $headers)->assertBadRequest();
        $this->assertDatabaseCount('payment_transaction', 0);
        $this->postJson($dispatch, $this->payload($invoice, $live + ['content' => $compact]), $headers)
            ->assertOk()->assertJsonPath($ownerKey, $ownerId);
        $this->postJson($this->webhookUrl($owner), $this->payload($invoice, $live + ['description' => $compact]), $headers)
            ->assertOk()->assertJsonPath($ownerKey, $ownerId);
        $this->postJson($dispatch, $this->payload($other, $live), $headers)->assertBadRequest();
        $this->postJson($dispatch, $this->payload($invoice, $live + ['id' => 44002, 'content' => $compact]), $headers)->assertBadRequest();
        $this->assertDatabaseCount('payment_transaction', 1);
        $this->assertSame('PAID', $invoice->refresh()->getAttribute('payment_status')->value);
        $this->assertSame('UNPAID', $other->refresh()->getAttribute('payment_status')->value);
        if ($owner === 'mr') {
            $this->assertSame('IN_PROGRESS', MedicalRecord::findOrFail($ownerId)->getAttribute('status')->value);
            $this->assertDatabaseHas('lab_test_request', ['med_record_id' => $ownerId, 'payment_status' => 'PAID']);
            $this->assertDatabaseHas('medical_service_request', ['med_record_id' => $ownerId, 'payment_status' => 'PAID']);
        }
    }

    public static function liveCompactOwners(): iterable
    {
        yield 'medical record' => ['mr'];
        yield 'prescription' => ['pr'];
    }

    #[DataProvider('owners')]
    public function test_real_database_constraint_rolls_back_webhook(string $owner): void
    {
        $invoice = $this->invoice($owner);
        $this->postJson($this->webhookUrl($owner), $this->payload($invoice, ['content' => $invoice->request_code.' '.str_repeat('x', 501)]), ['X-Secret-Key' => 'webhook-test-secret'])
            ->assertStatus(500)->assertSeeText('An unexpected error occurred: Data too long for column');
        $this->assertSame(0, PaymentTransaction::count());
        $this->assertSame('UNPAID', $invoice->fresh()->getAttribute('payment_status')->value);
        $this->assertNull($invoice->fresh()->getAttribute('paid_at'));
        $record = $owner === 'mr' ? $invoice->medicalRecord : $invoice->prescription->medicalRecord;
        $this->assertSame('DRAFT', $record->getAttribute('status')->value);
        if ($owner === 'mr') {
            $this->assertSame('UNPAID', LabTestRequest::firstOrFail()->getAttribute('payment_status')->value);
        }
    }

    public static function owners(): iterable
    {
        yield ['mr'];
        yield ['pr'];
    }

    public function test_webhook_does_not_sync_billing_and_keeps_server_transaction_date(): void
    {
        $invoice = $this->invoice();
        $invoice->medicalRecord->update(['total_price' => '999.00']);
        $this->postJson($this->webhookUrl('mr'), $this->payload($invoice, ['transactionDate' => 'bad date']), ['Authorization' => 'Apikey webhook-test-secret'])->assertOk();
        $this->assertSame('999.00', $invoice->medicalRecord->fresh()->total_price);
        $transaction = PaymentTransaction::firstOrFail();
        $this->assertSame('2026-11-17T09:00:00', $transaction->getAttribute('transaction_date')->format('Y-m-d\TH:i:s'));
        $this->assertSame($invoice->request_code, $transaction->raw_data);
    }

    public function test_unconfigured_secret_and_invalid_body_use_exact_messages(): void
    {
        config(['sepay.webhook-secret' => null]);
        $this->postJson($this->webhookUrl('mr'), ['ignored' => true])->assertStatus(400)->assertContent('SePay webhook secret is not configured');
        $this->postJson($this->webhookUrl('pr'), ['transferAmount' => []])->assertStatus(400)
            ->assertContent('Invalid request body. Please check JSON syntax and date format yyyy-MM-dd');
    }

    public function test_response_and_payment_storage_preserve_microseconds(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-17 09:00:00.123456'));
        $invoice = $this->invoice();
        DB::table('payment_record')->where('payment_record_id', $invoice->payment_record_id)
            ->update(['created_at' => '2026-11-16 10:20:30.987654']);
        $this->getJson('/api/payment-records/'.$invoice->payment_record_id, $this->auth('ACCOUNTANT'))
            ->assertOk()->assertJsonPath('createdAt', '2026-11-16T10:20:30.987654');
        $this->postJson($this->cashUrl($invoice), ['receivedAmount' => 50], $this->auth('ACCOUNTANT'))
            ->assertOk()->assertJsonPath('paidAt', '2026-11-17T09:00:00.123456')
            ->assertJsonPath('updatedAt', '2026-11-17T09:00:00.123456')
            ->assertJsonPath('transactions.0.transactionDate', '2026-11-17T09:00:00.123456');
        $this->assertSame('123456', $invoice->fresh()->getAttribute('paid_at')->format('u'));
        $this->assertSame('123456', PaymentTransaction::firstOrFail()->getAttribute('transaction_date')->format('u'));
    }

    #[DataProvider('medicalRecordPaymentMethods')]
    public function test_medical_record_and_internal_request_payments_preserve_microseconds(string $method): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-17 09:00:00.123456'));
        $invoice = $this->invoice();
        if ($method === 'cash') {
            $this->postJson($this->cashUrl($invoice), ['receivedAmount' => 50], $this->auth('ACCOUNTANT'))->assertOk();
        } else {
            $this->postJson($this->webhookUrl('mr'), $this->payload($invoice), ['X-Secret-Key' => 'webhook-test-secret'])->assertOk();
        }

        $record = $invoice->medicalRecord->fresh();
        $this->assertSame('123456', $record->getAttribute('updated_at')->format('u'));
        $this->assertSame(1, $record->version_number);
        foreach ([LabTestRequest::firstOrFail(), MedicalServiceRequest::firstOrFail()] as $request) {
            $this->assertSame('PAID', $request->getAttribute('payment_status')->value);
            $this->assertSame('123456', $request->getAttribute('paid_at')->format('u'));
            $this->assertSame('123456', $request->getAttribute('updated_at')->format('u'));
        }
    }

    public static function medicalRecordPaymentMethods(): iterable
    {
        yield 'cash' => ['cash'];
        yield 'webhook' => ['webhook'];
    }
}

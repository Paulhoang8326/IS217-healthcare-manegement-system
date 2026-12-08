<?php

namespace App\Modules\MedicalServiceRequest\Tests;

use App\Enums\AppointmentStatus;
use App\Enums\MedicalRecordStatus;
use App\Enums\MedicalServiceRequestStatus;
use App\Models\Appointment;
use App\Models\DoctorSchedule;
use App\Models\LabTestRequest;
use App\Models\MedicalRecord;
use App\Models\MedicalService;
use App\Models\MedicalServiceRequest;
use App\Models\MedicalServiceRequestItem;
use App\Models\MedicalServiceResult;
use App\Models\Patient;
use App\Models\PaymentRecord;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Tests\Shared\PersonOneModuleTestCase;

class MedicalServiceRequestApiTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const REQUESTS = '/api/medical-service-requests';

    private const RESULTS = '/api/medical-service-results';

    private int $sequence = 0;

    private ?DoctorSchedule $serviceSchedule = null;

    private function record(string $status = 'DRAFT'): MedicalRecord
    {
        $appointment = Appointment::create([
            'patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => ($this->serviceSchedule ??= $this->schedule())->doctor_schedule_id,
            'appointment_code' => 'APT-SERVICE-'.(++$this->sequence),
            'status' => 'IN_PROGRESS',
        ]);

        return MedicalRecord::create([
            'appointment_id' => $appointment->appointment_id, 'doctor_id' => $this->doctor->doctor_id,
            'patient_id' => $this->patient->patient_id, 'initial_diagnosis' => 'Synthetic',
            'status' => $status,
        ]);
    }

    private function serviceRequest(MedicalRecord $record, string $status = 'NOT_COLLECTED', string $payment = 'PAID'): MedicalServiceRequest
    {
        return MedicalServiceRequest::create([
            'med_record_id' => $record->med_record_id, 'request_code' => 'SERVICE-'.(++$this->sequence),
            'status' => $status, 'payment_status' => $payment, 'total_price' => '12.50',
        ]);
    }

    private function pay(MedicalRecord $record, string $status = 'PAID'): PaymentRecord
    {
        return PaymentRecord::create([
            'med_record_id' => $record->med_record_id, 'request_code' => 'MR-'.$record->med_record_id,
            'total_price' => '12.50', 'received_amount' => $status === 'PAID' ? '12.50' : '0.00',
            'payment_status' => $status,
        ]);
    }

    public function test_create_snapshots_prices_and_updates_real_billing_after_the_initial_insert(): void
    {
        $record = $this->record();
        $priced = MedicalService::create(['medical_service_name' => 'Fractional', 'price' => '12.50']);
        $zero = MedicalService::create(['medical_service_name' => 'Zero', 'price' => '0.00']);
        $created = $this->postJson(self::REQUESTS, [
            'medRecordId' => $record->med_record_id, 'medServiceIds' => [$zero->med_service_id, $priced->med_service_id],
            'unknown' => true,
        ], $this->auth('DOCTOR'))->assertOk()
            ->assertJsonPath('success', true)->assertJsonPath('message', 'Success')
            ->assertJsonPath('data.status', 'NOT_COLLECTED')->assertJsonPath('data.paymentStatus', 'UNPAID')
            ->assertJsonPath('data.currency', 'VND')->assertJsonPath('data.totalPrice', 12.5)
            ->assertJsonPath('data.note', null)->assertJsonPath('data.confirmedAt', null)->assertJsonPath('data.cancelledAt', null)
            ->assertJsonPath('data.createdAt', '2026-11-17T09:00:00')->assertJsonPath('data.updatedAt', '2026-11-17T09:00:00')
            ->assertJsonPath('data.items.0.medServiceId', $zero->med_service_id)
            ->assertJsonPath('data.items.1.snapshotPrice', 12.5);

        $this->assertMatchesRegularExpression('/^[0-9A-F]{8}-[0-9A-F]$/D', $created->json('data.requestCode'));
        $this->assertSame('12.50', $record->fresh()->total_price);
        $this->assertSame(1, $record->fresh()->version_number);
        $this->assertDatabaseHas('payment_record', [
            'med_record_id' => $record->med_record_id, 'total_price' => '12.50', 'payment_status' => 'UNPAID',
        ]);

        $priced->update(['price' => '99.99']);
        $this->getJson(self::REQUESTS.'/'.$created->json('data.medServiceRequestId'), $this->auth('PATIENT'))
            ->assertOk()->assertJsonPath('data.totalPrice', 12.5)
            ->assertJsonFragment(['medServiceId' => $priced->med_service_id, 'snapshotPrice' => 12.5]);
    }

    public function test_rejected_create_rolls_back_request_items_and_billing(): void
    {
        $record = $this->record();
        $catalog = MedicalService::create(['medical_service_name' => 'Active', 'price' => '12.50']);
        $inactive = MedicalService::create(['medical_service_name' => 'Inactive', 'price' => '6.00', 'is_active' => 0]);
        $baseBody = ['medRecordId' => $record->med_record_id];
        $auth = $this->auth('DOCTOR');
        $this->postJson(self::REQUESTS, $baseBody + ['medServiceIds' => [$catalog->med_service_id, 99999]], $auth)
            ->assertNotFound()->assertContent('Medical Service not found with id: 99999');
        $this->postJson(self::REQUESTS, $baseBody + ['medServiceIds' => [$catalog->med_service_id, $inactive->med_service_id]], $auth)
            ->assertStatus(400)->assertContent('Medical service Inactive is not active');
        $this->postJson(self::REQUESTS, $baseBody + ['medServiceIds' => [$catalog->med_service_id, $catalog->med_service_id]], $auth)
            ->assertStatus(500)->assertContent('An unexpected error occurred: Duplicate medical service request item');
        $this->postJson(self::REQUESTS, $baseBody + ['medServiceIds' => [null]], $auth)
            ->assertStatus(500)->assertContent('An unexpected error occurred: The given id must not be null');
        $this->postJson(self::REQUESTS, $baseBody + ['medServiceIds' => [$catalog->med_service_id], 'note' => str_repeat('x', 501)], $auth)
            ->assertStatus(500);
        $this->assertSame(0, MedicalServiceRequest::count());
        $this->assertSame(0, MedicalServiceRequestItem::count());
        $this->assertSame(0, PaymentRecord::count());
        $this->assertSame(0, $record->fresh()->version_number);
    }

    public function test_global_list_filters_paid_but_patient_can_see_unpaid_in_record_scope(): void
    {
        $record = $this->record();
        $paid = $this->serviceRequest($record, 'SAMPLE_COLLECTED');
        $unpaid = $this->serviceRequest($record, 'SAMPLE_COLLECTED', 'UNPAID');
        $other = $this->serviceRequest($this->record());
        $auth = $this->auth('PATIENT');
        $this->getJson(self::REQUESTS.'?sort=createdAt,desc&sort=medServiceRequestId,asc&size=1&page=1', $auth)
            ->assertOk()->assertJsonPath('data.content.0.medServiceRequestId', $other->med_ser_req_id)
            ->assertJsonPath('data.totalElements', 2)->assertJsonPath('data.pageable.offset', 1)->assertJsonPath('data.last', true);
        $this->getJson(self::REQUESTS.'?status=SAMPLE_COLLECTED', $auth)->assertOk()
            ->assertJsonPath('data.totalElements', 1)->assertJsonPath('data.content.0.medServiceRequestId', $paid->med_ser_req_id);
        $scope = self::REQUESTS.'?medRecordId='.$record->med_record_id;
        $this->getJson($scope, $auth)->assertOk()->assertJsonPath('data.totalElements', 2);
        $this->getJson($scope.'&status=SAMPLE_COLLECTED&sort=medServiceRequestId,desc', $auth)
            ->assertOk()->assertJsonPath('data.totalElements', 2)->assertJsonPath('data.content.0.medServiceRequestId', $unpaid->med_ser_req_id);
        $this->getJson(self::REQUESTS.'/'.$unpaid->med_ser_req_id, $auth)->assertOk()->assertJsonPath('data.paymentStatus', 'UNPAID');
    }

    public function test_list_sorts_by_medical_record_and_patient_properties(): void
    {
        $inProgress = $this->record('IN_PROGRESS');
        $draft = $this->record();
        $this->patient->update(['full_name' => 'Zulu']);
        $draftPatient = Patient::create(['full_name' => 'alpha']);
        $draft->update(['patient_id' => $draftPatient->patient_id, 'created_at' => '2026-11-16 09:00:00']);
        $first = $this->serviceRequest($inProgress, 'NOT_COLLECTED');
        $second = $this->serviceRequest($draft, 'SAMPLE_COLLECTED');
        $unpaid = $this->serviceRequest($draft, 'SAMPLE_COLLECTED', 'UNPAID');
        $auth = $this->auth('PATIENT');

        $this->getJson(self::REQUESTS.'?sort=medRecord.status,asc', $auth)->assertOk()
            ->assertJsonPath('data.content.0.medServiceRequestId', $second->med_ser_req_id)
            ->assertJsonPath('data.content.1.medServiceRequestId', $first->med_ser_req_id)
            ->assertJsonPath('data.totalElements', 2);
        $this->getJson(self::REQUESTS.'?sort=medRecord.createdAt,asc&size=1&page=1', $auth)->assertOk()
            ->assertJsonPath('data.content.0.medServiceRequestId', $first->med_ser_req_id)
            ->assertJsonPath('data.totalElements', 2);
        $this->getJson(self::REQUESTS.'?sort=medRecord.patient.fullName,asc,ignorecase', $auth)->assertOk()
            ->assertJsonPath('data.content.0.patientName', 'alpha')
            ->assertJsonPath('data.content.1.patientName', 'Zulu');
        $this->getJson(self::REQUESTS.'?medRecordId='.$draft->med_record_id.'&status=SAMPLE_COLLECTED'
            .'&sort=medRecord.status,asc&sort=medRecord.patient.fullName,asc&sort=medServiceRequestId,desc', $auth)
            ->assertOk()
            ->assertJsonPath('data.totalElements', 2)
            ->assertJsonPath('data.content.0.medServiceRequestId', $unpaid->med_ser_req_id)
            ->assertJsonPath('data.content.1.medServiceRequestId', $second->med_ser_req_id);
    }

    public function test_paid_lifecycle_allows_admin_write_and_automatically_completes_record(): void
    {
        $record = $this->record('IN_PROGRESS');
        $request = $this->serviceRequest($record);
        $this->pay($record);
        $url = self::REQUESTS.'/'.$request->med_ser_req_id;
        $admin = $this->auth();
        $tech = $this->auth('TECHNICIAN');
        $this->postJson($url.'/results', ['resultData' => 'Result'], $admin)->assertStatus(400)
            ->assertContent('Request must be marked SAMPLE_COLLECTED before adding result');
        $this->putJson($url.'/status', ['status' => 'RESULT_AVAILABLE'], $tech)->assertStatus(400)
            ->assertContent('Medical service request status can only be updated to SAMPLE_COLLECTED manually');
        $this->putJson($url.'/status', ['status' => 'SAMPLE_COLLECTED'], $admin)->assertOk()
            ->assertJsonPath('data.updatedAt', '2026-11-17T09:00:00');
        $version = $record->fresh()->version_number;
        Carbon::setTestNow('2026-11-17 10:00:00');
        $this->putJson($url.'/status', ['status' => 'SAMPLE_COLLECTED'], $tech)->assertOk()
            ->assertJsonPath('data.updatedAt', '2026-11-17T09:00:00');
        $this->assertSame($version, $record->fresh()->version_number);

        $response = $this->postJson($url.'/results', ['resultData' => 'Result'], $admin)->assertOk()
            ->assertJsonPath('data.createdAt', '2026-11-17T10:00:00');
        $this->assertSame(MedicalRecordStatus::COMPLETED, $record->fresh()->getAttribute('status'));
        $this->assertSame(AppointmentStatus::COMPLETED, $record->appointment()->firstOrFail()->getAttribute('status'));
        $this->assertSame(MedicalServiceRequestStatus::RESULT_AVAILABLE, $request->fresh()->getAttribute('status'));
        $this->getJson($url.'/results', $tech)->assertForbidden();
        $this->getJson($url.'/results', $this->auth('PATIENT'))->assertOk()->assertExactJson($response->json());
        $this->putJson(self::RESULTS.'/'.$response->json('data.medServiceResultId'), ['resultData' => 'Changed'], $admin)
            ->assertStatus(400)->assertContent('Requests can only be updated after medical record payment is recorded');
    }

    public function test_pending_lab_keeps_record_open_and_duplicate_result_is_business_error(): void
    {
        $record = $this->record('IN_PROGRESS');
        $request = $this->serviceRequest($record, 'SAMPLE_COLLECTED');
        $this->pay($record);
        LabTestRequest::create(['med_record_id' => $record->med_record_id, 'request_code' => 'LAB-PENDING']);
        $url = self::REQUESTS.'/'.$request->med_ser_req_id;
        $tech = $this->auth('TECHNICIAN');

        $result = $this->postJson($url.'/results', ['resultData' => 'First'], $tech)->assertOk();
        $this->postJson($url.'/results', ['resultData' => 'Duplicate'], $tech)->assertStatus(400)
            ->assertContent('Result already exists for this request');
        $this->putJson($url.'/status', ['status' => 'SAMPLE_COLLECTED'], $tech)->assertStatus(400)
            ->assertContent('Cannot update status from RESULT_AVAILABLE');
        $this->assertSame(MedicalRecordStatus::IN_PROGRESS, $record->fresh()->getAttribute('status'));
        Carbon::setTestNow('2026-11-17 10:00:00');
        $this->putJson(self::RESULTS.'/'.$result->json('data.medServiceResultId'), ['resultData' => str_repeat('x', 1100)], $this->auth())
            ->assertOk()->assertJsonPath('data.createdAt', '2026-11-17T09:00:00')->assertJsonPath('data.resultData', str_repeat('x', 1100));
        $this->assertSame(1, MedicalServiceResult::count());
    }

    public function test_missing_and_unpaid_invoices_prevent_writes(): void
    {
        $record = $this->record('IN_PROGRESS');
        $request = $this->serviceRequest($record, 'SAMPLE_COLLECTED', 'UNPAID');
        $url = self::REQUESTS.'/'.$request->med_ser_req_id.'/results';
        $tech = $this->auth('TECHNICIAN');

        $this->postJson($url, ['resultData' => 'Result'], $tech)->assertNotFound()
            ->assertContent('Medical record payment record not found for id: '.$record->med_record_id);
        $this->pay($record, 'UNPAID');
        $this->postJson($url, ['resultData' => 'Result'], $tech)->assertStatus(400)
            ->assertContent('Medical record must be fully paid before updating requests');
        $this->assertSame(0, MedicalServiceResult::count());
    }

    public function test_argument_validation_runs_after_jwt_and_before_method_roles(): void
    {
        $patient = $this->auth('PATIENT');
        $receptionist = $this->auth('RECEPTIONIST');
        $this->postJson(self::REQUESTS, ['ignored' => true])->assertUnauthorized();
        $this->postJson(self::REQUESTS, ['ignored' => true], $patient)->assertStatus(400)->assertExactJson([
            'medRecordId' => 'Medical Record ID is required', 'medServiceIds' => 'At least one medical service must be selected',
        ]);
        $this->call('POST', self::REQUESTS, [], [], [], [
            'HTTP_AUTHORIZATION' => $patient['Authorization'], 'CONTENT_TYPE' => 'application/json',
        ], '{')->assertStatus(400)->assertContent('Invalid request body. Please check JSON syntax and date format yyyy-MM-dd');
        $this->postJson(self::REQUESTS, ['medRecordId' => 1, 'medServiceIds' => [1]], $patient)->assertForbidden();

        foreach ([
            ['GET', self::REQUESTS.'/no-id', []],
            ['GET', self::REQUESTS.'?status=wrong', []],
            ['GET', self::REQUESTS.'/no-id/results', []],
            ['GET', self::REQUESTS.'/no-id/download-pdf', []],
            ['PUT', self::REQUESTS.'/no-id/status', ['ignored' => true]],
            ['POST', self::REQUESTS.'/no-id/results', ['ignored' => true]],
            ['PUT', self::RESULTS.'/no-id', ['ignored' => true]],
            ['POST', self::REQUESTS.'/no-id/upload-pdf', []],
        ] as [$method, $url, $body]) {
            $response = $this->json($method, $url, $body, $receptionist)->assertStatus(500);
            $this->assertStringStartsWith('An unexpected error occurred: Method parameter', $response->getContent());
        }
        $this->getJson(self::REQUESTS.'/no-id')->assertUnauthorized();
        $this->getJson(self::REQUESTS.'/1', $receptionist)->assertForbidden();
        $this->putJson(self::REQUESTS.'/1/status', ['ignored' => true], $patient)->assertStatus(400)
            ->assertExactJson(['status' => 'Status is required']);
        $this->postJson(self::REQUESTS.'/1/results', ['ignored' => true], $patient)->assertStatus(400)
            ->assertExactJson(['resultData' => 'Result data cannot be blank']);
        $this->putJson(self::RESULTS.'/1', ['ignored' => true], $patient)->assertStatus(400)
            ->assertExactJson(['resultData' => 'Result data cannot be blank']);
    }

    public function test_pdf_overwrite_preserves_bytes_and_denied_attempt_cannot_write(): void
    {
        Storage::fake('local');
        $url = self::REQUESTS.'/99999';
        $tech = $this->auth('TECHNICIAN');
        $patient = $this->auth('PATIENT');
        $first = "%PDF-1.4\nsynthetic";
        $second = "\x00\xffnew bytes";
        $this->get($url.'/download-pdf', $tech)->assertNotFound()->assertContent('')->assertHeaderMissing('Content-Type');
        $this->post($url.'/upload-pdf', ['file' => UploadedFile::fake()->createWithContent('first.pdf', $first)], $tech)
            ->assertOk()->assertExactJson(['success' => true, 'message' => 'Success', 'data' => 'Upload PDF thành công']);
        $this->post($url.'/upload-pdf', ['file' => UploadedFile::fake()->createWithContent('other.bin', $second)], $patient)
            ->assertForbidden();
        $this->assertSame($first, Storage::disk('local')->get('service/service_99999.pdf'));
        $this->post($url.'/upload-pdf', ['file' => UploadedFile::fake()->createWithContent('other.bin', $second)], $tech)
            ->assertOk();
        $download = $this->get($url.'/download-pdf', $patient)->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')->assertHeader('Content-Disposition', 'attachment; filename="service_99999.pdf"')
            ->assertHeader('Content-Length', (string) strlen($second));
        $this->assertSame($second, $download->streamedContent());
        $this->post($url.'/upload-pdf', ['file' => UploadedFile::fake()->createWithContent('empty.pdf', '')], $tech)->assertOk();
        $this->get($url.'/download-pdf', $tech)->assertOk()->assertHeader('Content-Length', '0');
        $this->post($url.'/upload-pdf', [], $patient + ['Content-Type' => 'multipart/form-data; boundary=demo'])
            ->assertStatus(500)->assertContent("An unexpected error occurred: Required part 'file' is not present.");
    }
}

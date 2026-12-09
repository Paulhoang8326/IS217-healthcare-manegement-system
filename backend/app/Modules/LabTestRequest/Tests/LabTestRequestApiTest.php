<?php

namespace App\Modules\LabTestRequest\Tests;

use App\Enums\AppointmentStatus;
use App\Enums\LabTestRequestStatus;
use App\Enums\MedicalRecordStatus;
use App\Models\Appointment;
use App\Models\DoctorSchedule;
use App\Models\LabTest;
use App\Models\LabTestRequest;
use App\Models\LabTestRequestItem;
use App\Models\LabTestResult;
use App\Models\MedicalRecord;
use App\Models\MedicalServiceRequest;
use App\Models\PaymentRecord;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Storage;
use Tests\Shared\PersonOneModuleTestCase;

class LabTestRequestApiTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private int $sequence = 0;

    private ?DoctorSchedule $labSchedule = null;

    private function record(string $status = 'DRAFT'): MedicalRecord
    {
        $appointment = Appointment::create([
            'patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => ($this->labSchedule ??= $this->schedule())->doctor_schedule_id,
            'appointment_code' => 'APT-LAB-'.(++$this->sequence),
            'status' => 'IN_PROGRESS',
        ]);

        return MedicalRecord::create([
            'appointment_id' => $appointment->appointment_id, 'doctor_id' => $this->doctor->doctor_id,
            'patient_id' => $this->patient->patient_id, 'initial_diagnosis' => 'Synthetic',
            'status' => $status,
        ]);
    }

    private function labRequest(MedicalRecord $record, string $status = 'NOT_COLLECTED', string $payment = 'PAID'): LabTestRequest
    {
        return LabTestRequest::create([
            'med_record_id' => $record->med_record_id, 'request_code' => 'LTR-'.(++$this->sequence),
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

    public function test_create_snapshots_money_and_updates_real_billing(): void
    {
        $record = $this->record();
        $first = LabTest::create(['lab_test_name' => 'Inactive', 'price' => '12.50', 'is_active' => 0]);
        $second = LabTest::create(['lab_test_name' => 'Zero', 'price' => '0.00']);
        $response = $this->postJson('/api/lab-test-requests', [
            'medRecordId' => $record->med_record_id, 'labTestIds' => [$second->lab_test_id, $first->lab_test_id],
            'note' => '  untrimmed  ', 'unknown' => true,
        ], $this->auth('DOCTOR'))->assertOk()
            ->assertJsonPath('message', 'Success')->assertJsonPath('success', true)
            ->assertJsonPath('data.totalPrice', 12.5)->assertJsonPath('data.patientName', 'Patient One')
            ->assertJsonPath('data.note', '  untrimmed  ')->assertJsonPath('data.updatedAt', null)
            ->assertJsonPath('data.createdAt', '2026-11-17T09:00:00')
            ->assertJsonPath('data.status', 'NOT_COLLECTED')->assertJsonPath('data.paymentStatus', 'UNPAID')
            ->assertJsonPath('data.items.0.labTestId', $second->lab_test_id)
            ->assertJsonPath('data.items.1.snapshotPrice', 12.5);
        $this->assertMatchesRegularExpression('/^LTR-[0-9A-F]{8}$/D', $response->json('data.requestCode'));
        $this->assertSame('12.50', $record->fresh()->total_price);
        $this->assertSame(1, $record->fresh()->version_number);
        $this->assertDatabaseHas('payment_record', ['med_record_id' => $record->med_record_id, 'total_price' => '12.50',
            'payment_status' => 'UNPAID']);
    }

    public function test_create_rolls_back_on_missing_duplicate_and_null_items_and_preserves_note_db_error(): void
    {
        $record = $this->record();
        $lab = LabTest::create(['lab_test_name' => 'Catalog entry', 'price' => '12.50']);
        $url = '/api/lab-test-requests';
        $body = ['medRecordId' => $record->med_record_id];
        $auth = $this->auth('DOCTOR');

        $this->postJson($url, $body + ['labTestIds' => [$lab->lab_test_id, 99999]], $auth)->assertNotFound()
            ->assertContent('Lab Test not found with id: 99999');
        $this->postJson($url, $body + ['labTestIds' => [$lab->lab_test_id, $lab->lab_test_id]], $auth)->assertStatus(400)
            ->assertContent('Request violates database constraints. Please check unique fields, enum values and data types');
        $this->postJson($url, $body + ['labTestIds' => [null]], $auth)->assertStatus(500)
            ->assertContent('An unexpected error occurred: The given id must not be null');
        $this->postJson($url, $body + ['labTestIds' => [$lab->lab_test_id], 'note' => str_repeat('x', 501)], $auth)->assertStatus(500);
        $this->assertSame(0, LabTestRequest::count());
        $this->assertSame(0, LabTestRequestItem::count());
        $this->assertSame(0, PaymentRecord::count());
        $this->assertSame(0, $record->fresh()->version_number);
    }

    public function test_filter_scoping_pagination_and_patient_reads_follow_java(): void
    {
        $record = $this->record();
        $paid = $this->labRequest($record, 'SAMPLE_COLLECTED');
        $unpaid = $this->labRequest($record, 'SAMPLE_COLLECTED', 'UNPAID');
        $other = $this->labRequest($this->record());
        $url = '/api/lab-test-requests';
        $auth = $this->auth('TECHNICIAN');
        $this->getJson($url.'?sort=createdAt,desc&sort=labTestRequestId,asc&size=1&page=1', $auth)
            ->assertOk()->assertJsonPath('data.content.0.labTestRequestId', $other->lab_test_request_id)
            ->assertJsonPath('data.totalElements', 2)->assertJsonPath('data.pageable.offset', 1)->assertJsonPath('data.last', true);
        $this->getJson($url.'?status=SAMPLE_COLLECTED', $auth)->assertOk()
            ->assertJsonPath('data.totalElements', 1)->assertJsonPath('data.content.0.labTestRequestId', $paid->lab_test_request_id);
        $scope = $url.'?medRecordId='.$record->med_record_id;
        $this->getJson($scope, $auth)->assertOk()->assertJsonPath('data.totalElements', 2);
        $this->getJson($scope.'&status=SAMPLE_COLLECTED&sort=labTestRequestId,desc', $auth)->assertOk()
            ->assertJsonPath('data.totalElements', 2)->assertJsonPath('data.content.0.labTestRequestId', $unpaid->lab_test_request_id);
        $this->getJson($url.'/'.$unpaid->lab_test_request_id, $this->auth('PATIENT'))->assertOk()
            ->assertJsonPath('data.paymentStatus', 'UNPAID');
        $this->getJson($url.'/medical-record/'.$record->med_record_id, $this->auth('PATIENT'))->assertOk()
            ->assertJsonCount(2, 'data');
        $this->getJson($url.'/medical-record/99999', $auth)->assertOk()->assertExactJson(['success' => true, 'message' => 'Success', 'data' => []]);
    }

    public function test_paid_lifecycle_keeps_noop_timestamp_and_auto_completes_medical_record(): void
    {
        $record = $this->record('IN_PROGRESS');
        $request = $this->labRequest($record);
        $this->pay($record);
        $url = '/api/lab-test-requests/'.$request->lab_test_request_id;
        $tech = $this->auth('TECHNICIAN');

        $this->postJson($url.'/results', ['resultData' => 'Result'], $tech)->assertStatus(400)
            ->assertContent('Sample must be collected before adding lab test result');
        $this->putJson($url.'/status', ['status' => 'RESULT_AVAILABLE'], $tech)->assertStatus(400)
            ->assertContent('Lab test request status can only be updated to SAMPLE_COLLECTED manually');
        $this->putJson($url.'/status', ['status' => 'SAMPLE_COLLECTED'], $tech)->assertOk()
            ->assertJsonPath('data.updatedAt', '2026-11-17T09:00:00');
        $version = $record->fresh()->version_number;
        Carbon::setTestNow('2026-11-17 10:00:00');
        $this->putJson($url.'/status', ['status' => 'SAMPLE_COLLECTED'], $tech)->assertOk()
            ->assertJsonPath('data.updatedAt', '2026-11-17T09:00:00');
        $this->assertSame($version, $record->fresh()->version_number);

        $response = $this->postJson($url.'/results', ['resultData' => 'Result'], $tech)->assertOk()
            ->assertJsonPath('data.resultDate', '2026-11-17T10:00:00');
        $this->assertSame(MedicalRecordStatus::COMPLETED, $record->fresh()->getAttribute('status'));
        $this->assertSame(AppointmentStatus::COMPLETED, $record->appointment()->firstOrFail()->getAttribute('status'));
        $this->assertSame(LabTestRequestStatus::RESULT_AVAILABLE, $request->fresh()->getAttribute('status'));
        $this->getJson($url.'/results', $this->auth('DOCTOR'))->assertOk()->assertExactJson($response->json());
        $this->putJson('/api/lab-test-results/'.$response->json('data.labTestResultId'), ['resultData' => 'Changed'], $tech)
            ->assertStatus(400)->assertContent('Requests can only be updated after medical record payment is recorded');
    }

    public function test_result_updates_preserve_result_date_and_duplicate_is_409_before_completion(): void
    {
        $record = $this->record('IN_PROGRESS');
        $request = $this->labRequest($record, 'SAMPLE_COLLECTED');
        $this->pay($record);
        MedicalServiceRequest::create(['med_record_id' => $record->med_record_id, 'request_code' => 'MSR-PENDING']);
        $tech = $this->auth('TECHNICIAN');
        $url = '/api/lab-test-requests/'.$request->lab_test_request_id.'/results';
        $result = $this->postJson($url, ['resultData' => 'First'], $tech)->assertOk();
        $this->postJson($url, ['resultData' => 'Duplicate'], $tech)->assertStatus(409)->assertContent('Result already exists for this request');
        $this->assertSame(MedicalRecordStatus::IN_PROGRESS, $record->fresh()->getAttribute('status'));
        Carbon::setTestNow('2026-11-17 10:00:00');
        $this->putJson('/api/lab-test-results/'.$result->json('data.labTestResultId'), ['resultData' => str_repeat('x', 1100)], $tech)
            ->assertOk()->assertJsonPath('data.resultDate', '2026-11-17T09:00:00')->assertJsonPath('data.resultData', str_repeat('x', 1100));
        $this->assertSame(1, LabTestResult::count());
    }

    public function test_unpaid_workflow_and_role_guards(): void
    {
        $record = $this->record('IN_PROGRESS');
        $request = $this->labRequest($record, 'SAMPLE_COLLECTED', 'UNPAID');
        $url = '/api/lab-test-requests/'.$request->lab_test_request_id.'/results';
        $this->postJson($url, ['resultData' => 'Test'])->assertUnauthorized();
        $this->postJson($url, ['resultData' => 'Test'], $this->auth())->assertForbidden();
        $tech = $this->auth('TECHNICIAN');
        $this->postJson($url, ['resultData' => 'Test'], $tech)->assertNotFound()
            ->assertContent('Medical record payment record not found for id: '.$record->med_record_id);
        $this->pay($record, 'UNPAID');
        $this->postJson($url, ['resultData' => 'Test'], $tech)->assertStatus(400)
            ->assertContent('Medical record must be fully paid before updating requests');
        $this->assertSame(0, LabTestResult::count());
    }

    public function test_validation_and_conversion_errors_follow_java(): void
    {
        $auth = $this->auth('DOCTOR');
        $this->postJson('/api/lab-test-requests', ['labTestIds' => []], $auth)->assertStatus(400)->assertExactJson([
            'medRecordId' => 'Medical Record ID is required', 'labTestIds' => 'At least one Lab Test must be selected',
        ]);
        $this->postJson('/api/lab-test-requests', ['medRecordId' => 1, 'labTestIds' => ['invalid']], $auth)->assertStatus(400)
            ->assertContent('Invalid request body. Please check JSON syntax and date format yyyy-MM-dd');
        $this->getJson('/api/lab-test-requests?status=INVALID', $auth)->assertStatus(500)
            ->assertContent("An unexpected error occurred: Method parameter 'status': Failed to convert value of type 'java.lang.String' to required type 'com.healthcare.backend.entity.enums.LabTestRequestStatus'; Failed to convert from type [java.lang.String] to type [@org.springframework.web.bind.annotation.RequestParam com.healthcare.backend.entity.enums.LabTestRequestStatus] for value [INVALID]");
        $this->getJson('/api/lab-test-requests/invalid', $auth)->assertStatus(500);
    }

    public function test_argument_validation_runs_after_jwt_and_before_method_role_checks(): void
    {
        $patient = $this->auth('PATIENT');
        $receptionist = $this->auth('RECEPTIONIST');
        $url = '/api/lab-test-requests';
        $this->postJson($url, ['ignored' => true])->assertUnauthorized();
        $this->postJson($url, ['ignored' => true], $patient)->assertStatus(400)->assertExactJson([
            'medRecordId' => 'Medical Record ID is required', 'labTestIds' => 'At least one Lab Test must be selected',
        ]);
        $this->call('POST', $url, [], [], [], [
            'HTTP_AUTHORIZATION' => $patient['Authorization'], 'CONTENT_TYPE' => 'application/json',
        ], '{')->assertStatus(400)->assertContent('Invalid request body. Please check JSON syntax and date format yyyy-MM-dd');
        $this->postJson($url, ['medRecordId' => 1, 'labTestIds' => [1]], $patient)->assertForbidden();

        $pathError = 'An unexpected error occurred: Method parameter';
        foreach ([
            ['GET', $url.'/no-id', [], $receptionist],
            ['GET', $url.'/medical-record/no-id', [], $receptionist],
            ['GET', $url.'/no-id/results', [], $receptionist],
            ['GET', $url.'/no-id/download-pdf', [], $receptionist],
            ['GET', $url.'?status=wrong', [], $patient],
            ['PUT', $url.'/no-id/status', ['ignored' => true], $patient],
            ['POST', $url.'/no-id/results', ['ignored' => true], $patient],
            ['PUT', '/api/lab-test-results/no-id', ['ignored' => true], $patient],
            ['POST', $url.'/no-id/upload-pdf', [], $patient],
        ] as [$method, $path, $body, $auth]) {
            $response = $this->json($method, $path, $body, $auth)->assertStatus(500);
            $this->assertStringStartsWith($pathError, $response->getContent());
        }
        $this->getJson($url.'/no-id')->assertUnauthorized();
        $this->getJson($url.'/1', $receptionist)->assertForbidden();
        $this->putJson($url.'/1/status', ['ignored' => true], $patient)->assertStatus(400)
            ->assertExactJson(['status' => 'Status is required']);
        $this->postJson($url.'/1/results', ['ignored' => true], $patient)->assertStatus(400)
            ->assertExactJson(['resultData' => 'Result data is required']);
        $this->putJson('/api/lab-test-results/1', ['ignored' => true], $patient)->assertStatus(400)
            ->assertExactJson(['resultData' => 'Result data is required']);
        $this->post($url.'/1/upload-pdf', [], $patient + ['Content-Type' => 'multipart/form-data; boundary=demo'])
            ->assertStatus(500)->assertContent("An unexpected error occurred: Required part 'file' is not present.");
        $this->assertSame(0, LabTestRequest::count());
        $this->assertSame(0, LabTestResult::count());
    }

    public function test_pdf_overwrite_preserves_bytes_for_unregistered_id_and_download_headers(): void
    {
        Storage::fake('local');
        $url = '/api/lab-test-requests/99999';
        $tech = $this->auth('TECHNICIAN');
        $first = "%PDF-1.4\nsynthetic";
        $second = "\x00\xffnew bytes";
        $this->get($url.'/download-pdf', $tech)->assertNotFound()->assertContent('')->assertHeaderMissing('Content-Type');
        $this->post($url.'/upload-pdf', ['file' => UploadedFile::fake()->createWithContent('first.pdf', $first)], $tech)
            ->assertOk()->assertExactJson(['success' => true, 'message' => 'Success', 'data' => 'Upload PDF thành công']);
        $this->post($url.'/upload-pdf', ['file' => UploadedFile::fake()->createWithContent('other.bin', $second)], $this->auth('PATIENT'))
            ->assertForbidden();
        $this->assertSame($first, Storage::disk('local')->get('lab/lab_99999.pdf'));
        $this->post($url.'/upload-pdf', ['file' => UploadedFile::fake()->createWithContent('other.bin', $second)], $tech)
            ->assertOk();
        $download = $this->get($url.'/download-pdf', $this->auth('PATIENT'))->assertOk()
            ->assertHeader('Content-Type', 'application/pdf')->assertHeader('Content-Disposition', 'attachment; filename="lab_99999.pdf"')
            ->assertHeader('Content-Length', (string) strlen($second));
        $this->assertSame($second, $download->streamedContent());
        $this->post($url.'/upload-pdf', ['file' => UploadedFile::fake()->createWithContent('empty.pdf', '')], $tech)->assertOk();
        $this->get($url.'/download-pdf', $tech)->assertOk()->assertHeader('Content-Length', '0');
        $this->post($url.'/upload-pdf', [], $tech + ['Content-Type' => 'multipart/form-data; boundary=demo'])
            ->assertStatus(500)->assertContent("An unexpected error occurred: Required part 'file' is not present.");
    }
}

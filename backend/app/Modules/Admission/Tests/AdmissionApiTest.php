<?php

namespace App\Modules\Admission\Tests;

use App\Enums\AdmissionStatus;
use App\Enums\BedStatus;
use App\Models\AdmissionRecord;
use App\Models\AdmissionRequest;
use App\Models\Appointment;
use App\Models\Bed;
use App\Models\MedicalRecord;
use App\Models\Patient;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\Shared\PersonOneModuleTestCase;

class AdmissionApiTest extends PersonOneModuleTestCase
{
    use RefreshDatabase;

    private const REQUESTS = '/api/admission-requests';

    private const INVALID_BODY = 'Invalid request body. Please check JSON syntax and date format yyyy-MM-dd';

    private function medicalRecord(): MedicalRecord
    {
        $appointment = Appointment::create([
            'patient_id' => $this->patient->patient_id,
            'doctor_schedule_id' => $this->schedule()->doctor_schedule_id,
            'appointment_code' => 'APT-ADMISSION-TEST',
            'status' => 'COMPLETED',
        ]);

        return MedicalRecord::create([
            'appointment_id' => $appointment->appointment_id,
            'doctor_id' => $this->doctor->doctor_id,
            'patient_id' => $this->patient->patient_id,
            'initial_diagnosis' => 'Synthetic admission fixture',
            'status' => 'COMPLETED',
        ]);
    }

    private function bed(): Bed
    {
        return Bed::create(['room_id' => $this->room->room_id, 'price' => '1250.50']);
    }

    private function admission(Bed $bed, AdmissionStatus $status): AdmissionRequest
    {
        return AdmissionRequest::create([
            'patient_id' => $this->patient->patient_id,
            'med_record_id' => $this->medicalRecord()->med_record_id,
            'bed_id' => $bed->bed_id,
            'admission_date' => '2028-02-28',
            'status' => $status,
        ]);
    }

    public function test_bed_occupancy_and_discharge_use_the_current_price(): void
    {
        $bed = $this->bed();
        $record = $this->medicalRecord();
        $other = Patient::create(['full_name' => 'Other test patient']);
        $body = [
            'patientId' => $other->patient_id,
            'medRecordId' => $record->med_record_id,
            'bedId' => $bed->bed_id,
            'admissionDate' => '2028-02-28',
            'dischargeDate' => '2028-03-02',
        ];

        $created = $this->postJson(self::REQUESTS, $body, $this->auth('DOCTOR'))->assertCreated()
            ->assertJsonPath('status', 'PENDING')
            ->assertJsonPath('totalPrice', null)
            ->assertJsonPath('bedRoomCode', $this->room->room_code)
            ->assertJsonPath('bedRoomPosition', null)
            ->assertJsonPath('patientFullName', $other->full_name)
            ->assertJsonPath('dischargeDate', '2028-03-02');

        $id = $created->json('admissionId');
        $admissions = '/api/patients/'.$other->patient_id.'/admissions';
        $this->getJson($admissions, $this->auth('PATIENT'))->assertOk()
            ->assertJsonPath('0.admissionId', $id);
        $this->postJson(self::REQUESTS, $body, $this->auth('DOCTOR'))->assertConflict()
            ->assertContent('This medical record already has an admission request');
        $this->assertDatabaseHas('bed', ['bed_id' => $bed->bed_id, 'status' => 'AVAILABLE']);

        $status = self::REQUESTS.'/'.$id.'/status';
        $this->putJson($status, ['status' => 'ADMITTED', 'dischargeDate' => '2028-03-10'], $this->auth('RECEPTIONIST'))
            ->assertOk()->assertJsonPath('status', 'ADMITTED')->assertJsonPath('dischargeDate', '2028-03-02');
        $this->assertDatabaseHas('bed', ['bed_id' => $bed->bed_id, 'status' => 'OCCUPIED']);

        $this->putJson($status, ['status' => 'DISCHARGED', 'dischargeDate' => '2028-02-28'], $this->auth('DOCTOR'))
            ->assertBadRequest()->assertContent('Discharge date must be after admission date');
        $this->assertDatabaseHas('bed', ['bed_id' => $bed->bed_id, 'status' => 'OCCUPIED']);
        $this->assertDatabaseHas('admission_request', ['admission_id' => $id, 'status' => 'ADMITTED', 'total_price' => null]);

        $bed->update(['price' => '2000.25']);
        $this->putJson($status, ['status' => 'DISCHARGED', 'dischargeDate' => '2028-03-01'], $this->auth('DOCTOR'))
            ->assertOk()->assertJsonPath('status', 'DISCHARGED')->assertJsonPath('totalPrice', 4000.5);
        $this->assertDatabaseHas('bed', ['bed_id' => $bed->bed_id, 'status' => 'AVAILABLE']);
        $this->assertDatabaseHas('admission_request', ['admission_id' => $id, 'total_price' => '4000.50']);
        $this->assertSame(0, $record->fresh()->version_number);
    }

    public function test_admit_rechecks_the_bed_and_cancel_releases_an_occupied_bed(): void
    {
        $bed = $this->bed();
        $admission = $this->admission($bed, AdmissionStatus::PENDING);
        $bed->update(['status' => BedStatus::OCCUPIED]);

        $status = self::REQUESTS.'/'.$admission->admission_id.'/status';
        $this->putJson($status, ['status' => 'ADMITTED'], $this->auth('DOCTOR'))
            ->assertBadRequest()->assertContent('Bed is no longer available, status: OCCUPIED');
        $this->assertSame(AdmissionStatus::PENDING, $admission->fresh()->getAttribute('status'));

        $this->putJson($status, ['status' => 'CANCELLED'], $this->auth('DOCTOR'))
            ->assertOk()->assertJsonPath('status', 'CANCELLED');
        $this->assertDatabaseHas('bed', ['bed_id' => $bed->bed_id, 'status' => 'AVAILABLE']);
    }

    public function test_vitals_keep_the_java_state_guards_and_original_record_date(): void
    {
        $admission = $this->admission($this->bed(), AdmissionStatus::ADMITTED);
        $vitals = self::REQUESTS.'/'.$admission->admission_id.'/records';
        $payload = ['bloodPressure' => ' 120/80 ', 'heartRate' => 0, 'temperature' => -1.25];

        $created = $this->postJson($vitals, $payload, $this->auth('NURSE'))->assertCreated()
            ->assertJsonPath('bloodPressure', ' 120/80 ')
            ->assertJsonPath('heartRate', 0)
            ->assertJsonPath('temperature', -1.25)
            ->assertJsonPath('recordDate', '2026-11-17T09:00:00');
        $recordId = $created->json('admissionRecordId');
        $edit = '/api/admission-records/'.$recordId;

        Carbon::setTestNow(Carbon::parse('2026-11-18 11:00:00'));
        $admission->update(['status' => AdmissionStatus::CANCELLED]);
        $this->postJson($vitals, $payload, $this->auth('NURSE'))->assertBadRequest()
            ->assertContent('Vital signs can only be recorded when the patient is admitted. Current status: CANCELLED');
        $this->putJson($edit, ['heartRate' => 70] + $payload, $this->auth('NURSE'))->assertOk()
            ->assertJsonPath('heartRate', 70)->assertJsonPath('recordDate', '2026-11-17T09:00:00');

        $admission->update(['status' => AdmissionStatus::DISCHARGED]);
        $this->putJson($edit, $payload, $this->auth('DOCTOR'))->assertBadRequest()
            ->assertContent('Cannot edit records of a closed admission');
        $this->getJson($vitals, $this->auth('ADMIN'))->assertOk()
            ->assertJsonPath('0.admissionRecordId', $recordId)->assertJsonPath('0.heartRate', 70);
    }

    public function test_oversized_blood_pressure_keeps_the_database_error_and_rolls_back(): void
    {
        $admission = $this->admission($this->bed(), AdmissionStatus::ADMITTED);
        $vitals = self::REQUESTS.'/'.$admission->admission_id.'/records';
        $known = ['bloodPressure' => '120/80', 'heartRate' => 70, 'temperature' => 36.5];
        $bad = ['bloodPressure' => str_repeat('a', 21)] + $known;

        $this->postJson($vitals, $bad, $this->auth('DOCTOR'))->assertStatus(500);
        $this->assertDatabaseCount('admission_record', 0);
        $recordId = $this->postJson($vitals, $known, $this->auth('DOCTOR'))->assertCreated()->json('admissionRecordId');

        $this->putJson('/api/admission-records/'.$recordId, $bad, $this->auth('DOCTOR'))->assertStatus(500);
        $this->assertSame('120/80', AdmissionRecord::findOrFail($recordId)->blood_pressure);
    }

    public function test_argument_validation_runs_before_method_authorization(): void
    {
        $this->getJson(self::REQUESTS)->assertUnauthorized()->assertContent('Missing Authorization Bearer token');
        $this->postJson(self::REQUESTS, ['bedId' => 'bad'], $this->auth('PATIENT'))
            ->assertBadRequest()->assertContent(self::INVALID_BODY);
        $this->postJson(self::REQUESTS, ['bedId' => 1], $this->auth('PATIENT'))->assertBadRequest()->assertExactJson([
            'admissionDate' => 'Ngày nhập viện không được để trống',
            'medRecordId' => 'MedRecordId không được để trống',
            'patientId' => 'PatientId không được để trống',
        ]);
        $this->postJson(self::REQUESTS, ['patientId' => 1, 'medRecordId' => 1, 'bedId' => 1, 'admissionDate' => '2028-02-28'], $this->auth('PATIENT'))
            ->assertForbidden()->assertContent('You do not have permission to perform this action');
    }
}

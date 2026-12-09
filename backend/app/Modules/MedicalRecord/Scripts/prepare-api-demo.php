<?php

use App\Models\Account;
use App\Models\Appointment;
use App\Models\Branch;
use App\Models\Doctor;
use App\Models\DoctorSchedule;
use App\Models\Patient;
use App\Models\Role;
use App\Models\Room;
use App\Models\RoomType;
use App\Models\Specialty;
use App\Shared\Auth\JwtServiceImpl;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

require dirname(__DIR__, 4).'/vendor/autoload.php';
$app = require dirname(__DIR__, 4).'/bootstrap/app.php';
$app->make(Kernel::class)->bootstrap();
set_exception_handler(function (Throwable $exception): never {
    fwrite(STDERR, $exception->getMessage().PHP_EOL);
    exit(1);
});
if (PHP_SAPI !== 'cli' || ! $app->environment('local')
    || DB::connection()->getDriverName() !== 'mysql' || DB::connection()->getDatabaseName() !== 'healthcare') {
    throw new RuntimeException('This demo requires CLI, APP_ENV=local and the healthcare development database.');
}

$fixture = DB::transaction(function (): array {
    $role = Role::firstOrCreate(['role_name' => 'DOCTOR']);
    $account = Account::firstOrCreate(['email' => 'medical-record.swagger@healthcare.test'], ['role_id' => $role->role_id]);
    if ($account->role_id !== $role->role_id || $account->is_active !== 1) {
        throw new RuntimeException('The local demo account must be an active doctor.');
    }
    $specialty = Specialty::firstOrCreate(['specialty_code' => 'MR-SWAGGER'], ['specialty_name' => 'MedicalRecord demo']);
    $doctor = Doctor::firstOrCreate(['account_id' => $account->account_id], ['full_name' => 'MedicalRecord Demo Doctor',
        'specialty_id' => $specialty->specialty_id, 'license_num' => 'MR-SWAGGER-DOC']);
    if (! $doctor->isActive()) {
        throw new RuntimeException('The local demo doctor must be active.');
    }
    $patient = Patient::firstOrCreate(['identity_num' => 'MR-SWAGGER-PAT'], ['full_name' => 'MedicalRecord Demo Patient']);
    $branch = Branch::firstOrCreate(['branch_name' => 'MedicalRecord Swagger Demo'], ['branch_address' => 'Local development']);
    $type = RoomType::firstOrCreate(['room_type_name' => 'MedicalRecord Swagger Demo']);
    $room = Room::firstOrCreate(['room_code' => 'MR-SWAGGER'], ['room_type_id' => $type->room_type_id, 'branch_id' => $branch->branch_id]);
    $schedule = DoctorSchedule::firstOrCreate(['doctor_id' => $doctor->doctor_id, 'room_id' => $room->room_id,
        'schedule_date' => today()->toDateString(), 'shift' => 'MORNING'], ['max_capacity' => 100]);
    $appointment = Appointment::create(['patient_id' => $patient->patient_id, 'doctor_schedule_id' => $schedule->doctor_schedule_id,
        'appointment_code' => 'MR-'.Str::upper(Str::random(12)), 'status' => 'IN_PROGRESS']);
    config(['jwt.access-token-expiration-ms' => 3600000]);

    return ['token' => app(JwtServiceImpl::class)->generateToken($account->account_id, $account->email, 'DOCTOR'),
        'expiresInSeconds' => 3600, 'appointmentId' => $appointment->appointment_id, 'patientId' => $patient->patient_id,
        'doctorId' => $doctor->doctor_id];
});
echo json_encode($fixture, JSON_PRETTY_PRINT | JSON_THROW_ON_ERROR).PHP_EOL;

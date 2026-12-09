<?php

namespace App\Modules\Auth\Repositories;

use App\Models\Patient;
use App\Modules\Auth\Services\OracleStorage;

class PatientRepository
{
    public function save(Patient $patient): Patient
    {
        // QUIRK-NEW: V1__create_tables.sql:123 uses VARCHAR2(200 BYTE); Hibernate exposes
        // Oracle's DataException through the generic 500 handler, not the constraint handler.
        // Apply the storage failure inside the existing service transaction, never DTO validation.
        if (! $patient->exists) {
            OracleStorage::assertByteLengths('PATIENT', $patient->getAttributes(), ['full_name' => 200],
                'insert into patient (account_id,address,allergy,date_of_birth,full_name,gender,identity_num,is_active,phone,patient_id,medical_history) values (?,?,?,?,?,?,?,?,?,default,?)');
        }
        $patient->save();

        return $patient;
    }
}

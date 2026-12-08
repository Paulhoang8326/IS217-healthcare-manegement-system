<?php

namespace App\Modules\MedicalServiceRequest\Repositories;

use App\Models\MedicalServiceResult;

class MedicalServiceResultRepository
{
    public function findById(int $id): ?MedicalServiceResult
    {
        return MedicalServiceResult::find($id);
    }

    public function findByMedicalServiceRequest_MedServiceRequestId(int $id): ?MedicalServiceResult
    {
        return MedicalServiceResult::where('med_ser_req_id', $id)->first();
    }

    public function save(MedicalServiceResult $result): MedicalServiceResult
    {
        $result->save();

        return $result;
    }
}

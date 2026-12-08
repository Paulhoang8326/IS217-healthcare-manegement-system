<?php

namespace App\Modules\LabTestRequest\Repositories;

use App\Models\LabTestResult;

class LabTestResultRepository
{
    public function findById(int $id): ?LabTestResult
    {
        return LabTestResult::find($id);
    }

    public function findByLabTestRequest_LabTestRequestId(int $id): ?LabTestResult
    {
        return LabTestResult::where('lab_test_request_id', $id)->first();
    }

    public function save(LabTestResult $result): LabTestResult
    {
        $result->save();

        return $result;
    }
}

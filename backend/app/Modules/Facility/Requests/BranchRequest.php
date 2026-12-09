<?php

namespace App\Modules\Facility\Requests;

use App\Shared\Http\Requests\BaseRequest;

class BranchRequest extends BaseRequest
{
    protected function validatesBody(): bool
    {
        return true;
    }

    protected function bodyFields(): array
    {
        return [
            'branchName' => ['type' => 'String', 'constraints' => [['name' => 'NotBlank', 'message' => 'Tên chi nhánh không được để trống']]],
            'branchAddress' => ['type' => 'String', 'constraints' => [['name' => 'NotBlank', 'message' => 'Địa chỉ chi nhánh không được để trống']]],
            'branchHotline' => 'String',
        ];
    }
}

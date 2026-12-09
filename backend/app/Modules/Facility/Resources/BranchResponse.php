<?php

namespace App\Modules\Facility\Resources;

use App\Models\Branch;

final class BranchResponse
{
    public static function toResponse(Branch $entity): array
    {
        return [
            'branchId' => $entity->branch_id,
            'branchName' => $entity->branch_name,
            'branchAddress' => $entity->branch_address,
            'branchHotline' => $entity->branch_hotline,
        ];
    }

    public static function toEntity(array $request): Branch
    {
        $entity = new Branch;
        $entity->branch_name = $request['branchName'];
        $entity->branch_address = $request['branchAddress'];
        $entity->branch_hotline = $request['branchHotline'];

        return $entity;
    }

    public static function updateEntityFromRequest(array $request, Branch $entity): void
    {
        // QUIRK-NEW: PUT keeps the old value of any null field, so branchHotline cannot be cleared.
        if ($request['branchName'] !== null) {
            $entity->branch_name = $request['branchName'];
        }
        if ($request['branchAddress'] !== null) {
            $entity->branch_address = $request['branchAddress'];
        }
        if ($request['branchHotline'] !== null) {
            $entity->branch_hotline = $request['branchHotline'];
        }
    }
}

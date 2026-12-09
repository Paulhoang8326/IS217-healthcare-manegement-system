<?php

namespace App\Modules\Facility\Services;

use App\Models\Branch;
use App\Modules\Facility\Repositories\BranchRepository;
use App\Modules\Facility\Resources\BranchResponse;
use App\Shared\Exceptions\DuplicateResourceException;
use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Support\Facades\DB;

class BranchService
{
    public function __construct(private BranchRepository $branchRepository) {}

    public function getAll(): array
    {
        return $this->branchRepository->findAll()
            ->map(fn (Branch $branch) => BranchResponse::toResponse($branch))
            ->values()->all();
    }

    public function getById(int $id): array
    {
        return BranchResponse::toResponse($this->findOrThrow($id));
    }

    public function create(array $request): array
    {
        return DB::transaction(function () use ($request): array {
            if ($this->branchRepository->existsByBranchName($request['branchName'])) {
                throw new DuplicateResourceException('Tên chi nhánh đã tồn tại: '.$request['branchName']);
            }
            $branch = BranchResponse::toEntity($request);

            return BranchResponse::toResponse($this->branchRepository->save($branch));
        });
    }

    public function update(int $id, array $request): array
    {
        return DB::transaction(function () use ($id, $request): array {
            $branch = $this->findOrThrow($id);
            if ($request['branchName'] !== null
                && $this->branchRepository->existsByBranchNameAndBranchIdNot($request['branchName'], $id)) {
                throw new DuplicateResourceException('Tên chi nhánh đã tồn tại: '.$request['branchName']);
            }
            BranchResponse::updateEntityFromRequest($request, $branch);

            return BranchResponse::toResponse($this->branchRepository->save($branch));
        });
    }

    public function delete(int $id): void
    {
        DB::transaction(function () use ($id): void {
            $this->findOrThrow($id);
            $this->branchRepository->deleteById($id);
        });
    }

    private function findOrThrow(int $id): Branch
    {
        return $this->branchRepository->findById($id)
            ?? throw new ResourceNotFoundException('Không tìm thấy chi nhánh với id: '.$id);
    }
}

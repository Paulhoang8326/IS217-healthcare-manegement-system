<?php

namespace App\Modules\Account\Repositories;

use App\Models\Account;
use App\Shared\Support\SpringPage as Pagination;
use Illuminate\Database\Eloquent\Collection;
use InvalidArgumentException;

class AccountRepository
{
    /** @return array{0: Collection<int, Account>, 1: int} */
    public function findAllByIsActive(int $active, Pagination $pageable): array
    {
        // Limit pagination offsets to a signed 32-bit integer.
        if ($pageable->getOffset() > 2147483647) {
            throw new InvalidArgumentException('Page offset cannot exceed 2147483647');
        }
        $query = Account::where('account.is_active', $active);
        $total = (clone $query)->count();
        $properties = [
            'accountId' => 'account.account_id', 'email' => 'account.email',
            'passwordHash' => 'account.password_hash', 'googleId' => 'account.google_id',
            'isActive' => 'account.is_active', 'role' => 'account.role_id',
            'role.roleId' => 'role.role_id', 'role.roleName' => 'role.role_name',
            'role.description' => 'role.description',
            'roleRoleId' => 'role.role_id', 'role_roleId' => 'role.role_id',
            'roleRoleName' => 'role.role_name', 'role_roleName' => 'role.role_name',
            'roleDescription' => 'role.description', 'role_description' => 'role.description',
        ];
        $joined = false;
        foreach ($pageable->getSort() as $order) {
            $property = $order['property'];
            if (! isset($properties[$property])) {
                throw new InvalidArgumentException("No property '$property' found for type 'Account'");
            }
            if (str_starts_with($properties[$property], 'role.') && ! $joined) {
                $query->leftJoin('role', 'role.role_id', '=', 'account.role_id');
                $joined = true;
            }
            $column = $properties[$property];
            // Place null values last in ascending order and first in descending order.
            $query->orderByRaw($column.' IS NULL '.($order['direction'] === 'ASC' ? 'ASC' : 'DESC'));
            if ($order['ignoreCase'] && in_array($column, ['account.email', 'account.password_hash', 'account.google_id', 'role.role_name', 'role.description'], true)) {
                $query->orderByRaw('lower('.$column.') '.$order['direction']);
            } else {
                $query->orderBy($column, $order['direction']);
            }
        }

        return [$query->select('account.*')->offset($pageable->getOffset())->limit($pageable->getPageSize())->get(), $total];
    }

    public function existsByEmail(string $email): bool
    {
        return Account::where('email', $email)->exists();
    }

    public function findById(int $id): ?Account
    {
        return Account::find($id);
    }

    public function findByEmailAndIsActive(?string $email, int $active): ?Account
    {
        return Account::where('email', $email)->where('is_active', $active)->first();
    }

    public function save(Account $entity): Account
    {
        $entity->save();

        return $entity;
    }
}

<?php

namespace App\Modules\Staff\Repositories;

use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;
use InvalidArgumentException;

final class StaffPage
{
    /**
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $query
     * @param  array<string, string>  $columns
     * @param  list<string>  $textColumns
     * @return array{Collection<int, TModel>, int}
     */
    public static function select(Builder $query, SpringPage $page, array $columns, array $textColumns): array
    {
        if ($page->getOffset() > 2147483647) {
            throw new InvalidArgumentException('Page offset cannot exceed 2147483647');
        }

        $table = $query->getModel()->getTable();
        $profile = class_basename($query->getModel());
        $total = (clone $query)->count();
        $columns += [
            'account' => $table.'.account_id',
            'account.accountId' => 'account.account_id',
            'account.email' => 'account.email',
            'account.passwordHash' => 'account.password_hash',
            'account.googleId' => 'account.google_id',
            'account.isActive' => 'account.is_active',
            'account.role' => 'account.role_id',
            'account.role.roleId' => 'role.role_id',
            'account.role.roleName' => 'role.role_name',
            'account.role.description' => 'role.description',
        ];
        $textColumns = [...$textColumns, 'account.email', 'account.password_hash', 'account.google_id', 'role.role_name', 'role.description'];

        if ($table === 'doctor') {
            $columns += [
                'specialty' => 'doctor.specialty_id',
                'specialty.specialtyId' => 'specialty.specialty_id',
                'specialty.specialtyCode' => 'specialty.specialty_code',
                'specialty.specialtyName' => 'specialty.specialty_name',
                'specialty.isActive' => 'specialty.is_active',
                'specialty.createdAt' => 'specialty.created_at',
                'specialty.updatedAt' => 'specialty.updated_at',
            ];
            $textColumns = [...$textColumns, 'specialty.specialty_code', 'specialty.specialty_name'];
        }

        $aliases = $columns;
        foreach ($columns as $property => $column) {
            if (str_contains($property, '.')) {
                $aliases[Str::camel(str_replace('.', '_', $property))] = $column;
                $aliases[str_replace('.', '_', $property)] = $column;
            }
        }

        $joined = [];
        foreach ($page->getSort() as $order) {
            $property = $order['property'];
            $column = $aliases[$property] ?? throw new InvalidArgumentException("No property '$property' found for type '$profile'");
            $relation = explode('.', $column)[0];
            if (in_array($relation, ['account', 'role'], true) && ! isset($joined['account'])) {
                $query->leftJoin('account', 'account.account_id', '=', $table.'.account_id');
                $joined['account'] = true;
            }
            if ($relation === 'role' && ! isset($joined['role'])) {
                $query->leftJoin('role', 'role.role_id', '=', 'account.role_id');
                $joined['role'] = true;
            }
            if ($relation === 'specialty' && ! isset($joined['specialty'])) {
                $query->leftJoin('specialty', 'specialty.specialty_id', '=', 'doctor.specialty_id');
                $joined['specialty'] = true;
            }

            $direction = $order['direction'];
            $query->orderByRaw($column.' IS NULL '.($direction === 'ASC' ? 'ASC' : 'DESC'));
            if ($order['ignoreCase'] && in_array($column, $textColumns, true)) {
                $query->orderByRaw('lower('.$column.') '.$direction);
            } else {
                $query->orderBy($column, $direction);
            }
        }

        return [$query->select($table.'.*')->offset($page->getOffset())->limit($page->getPageSize())->get(), $total];
    }
}

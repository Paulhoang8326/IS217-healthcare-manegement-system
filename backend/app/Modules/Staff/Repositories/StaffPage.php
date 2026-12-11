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
        $table = $query->getModel()->getTable();
        if ($page->getOffset() > 2147483647) {
            throw new InvalidArgumentException($table === 'doctor'
                ? 'Page offset exceeds Integer.MAX_VALUE (2147483647)'
                : 'Page offset cannot exceed 2147483647');
        }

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

        // Keep the existing aliases for other Staff endpoints; issue #31 only changes Doctor sorting.
        $aliases = $columns;
        if ($table !== 'doctor') {
            foreach ($columns as $property => $column) {
                if (str_contains($property, '.')) {
                    $aliases[Str::camel(str_replace('.', '_', $property))] = $column;
                    $aliases[str_replace('.', '_', $property)] = $column;
                }
            }
        }

        $joined = [];
        foreach ($page->getSort() as $order) {
            $property = $table === 'doctor'
                ? self::propertyPath($order['property'], $columns, $profile)
                : $order['property'];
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

    /** @param array<string, string> $columns */
    private static function propertyPath(string $property, array $columns, string $profile, string $path = ''): string
    {
        $parts = explode('.', str_replace('_', '.', $property), 2);
        $name = lcfirst($parts[0]);
        $tail = $parts[1] ?? null;
        $prefix = $path === '' ? '' : $path.'.';
        $children = [];
        foreach (array_keys($columns) as $candidate) {
            if (str_starts_with($candidate, $prefix)) {
                $children[] = explode('.', substr($candidate, strlen($prefix)))[0];
            }
        }
        $children = array_values(array_unique($children));

        if (in_array($name, $children, true)) {
            return $tail === null ? $prefix.$name : self::propertyPath($tail, $columns, $profile, $prefix.$name);
        }

        // Spring PropertyPath tries the longest matching camelCase prefix before traversing a relation.
        usort($children, fn (string $a, string $b) => strlen($b) <=> strlen($a));
        foreach ($children as $child) {
            $suffix = substr($name, strlen($child));
            if (str_starts_with($name, $child) && $suffix !== '' && ctype_upper($suffix[0])) {
                return self::propertyPath($suffix.($tail === null ? '' : '.'.$tail), $columns, $profile, $prefix.$child);
            }
        }

        // QUIRK-NEW: Doctor.isActive() exposes a bean property named active, but JPA cannot sort by it.
        if ($profile === 'Doctor' && $name === 'active' && in_array($path, ['', 'specialty'], true)) {
            throw new InvalidArgumentException("Could not resolve attribute 'active' of 'com.healthcare.backend.entity.Doctor'");
        }

        $segments = explode('.', $path);
        $leaf = $segments[array_key_last($segments)];
        $type = match (true) {
            $path === '' => $profile,
            in_array($leaf, ['account', 'role', 'specialty'], true) => ucfirst($leaf),
            str_ends_with($leaf, 'Id') => 'Long',
            $leaf === 'isActive' => 'Integer',
            in_array($leaf, ['dateOfBirth', 'hireDate'], true) => 'LocalDate',
            in_array($leaf, ['createdAt', 'updatedAt'], true) => 'LocalDateTime',
            default => 'String',
        };
        $suggestions = array_values(array_filter($children, fn (string $child) => levenshtein($name, $child) <= 2));
        sort($suggestions);
        $message = "No property '$name' found for type '$type'";
        if ($suggestions !== []) {
            $message .= "; Did you mean '".implode("', '", $suggestions)."'";
        }
        if ($path !== '') {
            $message .= '; Traversed path: '.$profile.'.'.$path;
        }

        throw new InvalidArgumentException($message);
    }
}

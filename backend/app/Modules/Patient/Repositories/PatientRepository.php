<?php

namespace App\Modules\Patient\Repositories;

use App\Models\Patient;
use App\Shared\Support\SpringPage;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\QueryException;
use InvalidArgumentException;
use RuntimeException;

class PatientRepository
{
    private const COLUMNS = [
        'patientId' => 'patient.patient_id',
        'fullName' => 'patient.full_name',
        'gender' => 'patient.gender',
        'dateOfBirth' => 'patient.date_of_birth',
        'phone' => 'patient.phone',
        'address' => 'patient.address',
        'identityNum' => 'patient.identity_num',
        'medicalHistory' => 'patient.medical_history',
        'allergy' => 'patient.allergy',
        'isActive' => 'patient.is_active',
        'account' => 'patient.account_id',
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

    private const TEXT_COLUMNS = [
        'patient.full_name', 'patient.gender', 'patient.phone', 'patient.address',
        'patient.identity_num', 'patient.medical_history', 'patient.allergy',
        'account.email', 'account.password_hash', 'account.google_id',
        'role.role_name', 'role.description',
    ];

    /** @return array{0: Collection<int, Patient>, 1: int} */
    public function findAllByIsActive(int $isActive, SpringPage $page): array
    {
        $query = Patient::with('account')->where('patient.is_active', $isActive);
        $joinedAccount = false;
        $joinedRole = false;
        $sortsMedicalHistory = false;

        foreach ($page->getSort() as $order) {
            $property = $this->propertyPath($order['property']);
            $column = self::COLUMNS[$property];
            $sortsMedicalHistory = $sortsMedicalHistory || $property === 'medicalHistory';
            $relation = explode('.', $column)[0];

            // Keep walk-in patients when sorting through the optional account relation.
            if (in_array($relation, ['account', 'role'], true) && ! $joinedAccount) {
                $query->leftJoin('account', 'account.account_id', '=', 'patient.account_id');
                $joinedAccount = true;
            }
            if ($relation === 'role' && ! $joinedRole) {
                $query->leftJoin('role', 'role.role_id', '=', 'account.role_id');
                $joinedRole = true;
            }

            $direction = $order['direction'];
            // Match Oracle: nulls last for ASC and first for DESC.
            $query->orderByRaw($column.' IS NULL '.$direction);
            if ($order['ignoreCase'] && in_array($column, self::TEXT_COLUMNS, true)) {
                $query->orderByRaw('lower('.$column.') '.$direction);
            } else {
                $query->orderBy($column, $direction);
            }
        }

        if ($page->getOffset() > 2147483647) {
            throw new InvalidArgumentException('Page offset exceeds Integer.MAX_VALUE (2147483647)');
        }

        // QUIRK-NEW: Patient.java maps medicalHistory to CLOB; Oracle cannot ORDER BY a LOB.
        // Resolve all properties and the offset first, as Java does before executing its SQL.
        // Use an explicit compatibility diagnostic rather than fabricating an Oracle driver message.
        if ($sortsMedicalHistory) {
            throw new RuntimeException('Cannot sort Patient.medicalHistory: ORDER BY on CLOB is not supported by the Java Oracle baseline');
        }

        $patients = $query->select('patient.*')->offset($page->getOffset())->limit($page->getPageSize())->get();
        // Match PageableExecutionUtils: infer partial pages, otherwise count after fetching content.
        $count = $patients->count();
        $total = $count < $page->getPageSize() && ($page->getOffset() === 0 || $count > 0)
            ? $page->getOffset() + $count
            : Patient::where('is_active', $isActive)->count();

        return [$patients, $total];
    }

    public function findById(int $id): ?Patient
    {
        return Patient::with('account')->find($id);
    }

    public function existsById(int $patientId): bool
    {
        return Patient::query()->whereKey($patientId)->exists();
    }

    public function findByAccount_Email(?string $email): ?Patient
    {
        // QUIRK-NEW: Spring's optional account LEFT JOIN also matches walk-ins for a null email.
        $patients = Patient::with('account')
            ->leftJoin('account', 'account.account_id', '=', 'patient.account_id')
            ->where('account.email', $email)
            ->select('patient.*')->get();

        return $this->singleResult($patients);
    }

    public function existsByIdentityNumAndPatientIdNot(string $identityNum, int $id): bool
    {
        return Patient::where('identity_num', $identityNum)->where('patient_id', '<>', $id)->exists();
    }

    public function existsByAccount_AccountId(int $accountId): bool
    {
        return Patient::where('account_id', $accountId)->exists();
    }

    public function existsByIdentityNum(string $identityNum): bool
    {
        return Patient::where('identity_num', $identityNum)->exists();
    }

    public function save(Patient $patient): Patient
    {
        try {
            $patient->save();
        } catch (QueryException $exception) {
            // QUIRK-NEW: Oracle ORA-12899 uses the generic 500 handler, unlike constraint failures.
            if ((int) ($exception->errorInfo[1] ?? 0) === 1406) {
                // Preserve the native PDO diagnostic (including SQLSTATE), without inventing Oracle SQL/schema.
                $diagnostic = $exception->getPrevious()?->getMessage()
                    ?? (string) ($exception->errorInfo[2] ?? $exception->getMessage());
                throw new RuntimeException($diagnostic, previous: $exception);
            }
            throw $exception;
        }

        return $patient;
    }

    public function findByIdentityNumOrPhone(string $query): ?Patient
    {
        // PatientRepository.java:29-34 uses SQL TRIM (spaces only), not Java String.trim().
        // NULLIF preserves Oracle's empty-string semantics; binary comparison keeps exact matching.
        $patients = Patient::with('account')->where('patient.is_active', 1)
            ->whereRaw("(NULLIF(CAST(TRIM(patient.identity_num) AS BINARY), '') = NULLIF(CAST(TRIM(?) AS BINARY), '')"
                ." OR NULLIF(CAST(TRIM(patient.phone) AS BINARY), '') = NULLIF(CAST(TRIM(?) AS BINARY), ''))", [$query, $query])
            ->get();

        return $this->singleResult($patients);
    }

    /** @param Collection<int, Patient> $patients */
    private function singleResult(Collection $patients): ?Patient
    {
        // Java's Optional queries raise NonUniqueResultException instead of choosing one match.
        if ($patients->count() > 1) {
            throw new RuntimeException('Query did not return a unique result: '.$patients->count().' results were returned');
        }

        return $patients->first();
    }

    private function propertyPath(string $property, string $path = ''): string
    {
        $parts = explode('.', str_replace('_', '.', $property), 2);
        $name = lcfirst($parts[0]);
        $tail = $parts[1] ?? null;
        $prefix = $path === '' ? '' : $path.'.';
        $children = [];
        foreach (array_keys(self::COLUMNS) as $candidate) {
            if (str_starts_with($candidate, $prefix)) {
                $children[] = explode('.', substr($candidate, strlen($prefix)))[0];
            }
        }
        $children = array_values(array_unique($children));

        if (in_array($name, $children, true)) {
            return $tail === null ? $prefix.$name : $this->propertyPath($tail, $prefix.$name);
        }

        // Spring PropertyPath resolves camelCase relation paths as well as dots and underscores.
        usort($children, fn (string $a, string $b) => strlen($b) <=> strlen($a));
        foreach ($children as $child) {
            $suffix = substr($name, strlen($child));
            if (str_starts_with($name, $child) && $suffix !== '' && ctype_upper($suffix[0])) {
                return $this->propertyPath($suffix.($tail === null ? '' : '.'.$tail), $prefix.$child);
            }
        }

        $segments = explode('.', $path);
        $leaf = $segments[array_key_last($segments)];
        $type = match (true) {
            $path === '' => 'Patient',
            in_array($leaf, ['account', 'role'], true) => ucfirst($leaf),
            in_array($leaf, ['patientId', 'accountId', 'roleId'], true) => 'Long',
            $leaf === 'isActive' => 'Integer',
            $leaf === 'dateOfBirth' => 'LocalDate',
            default => 'String',
        };
        $suggestions = array_values(array_filter($children, fn (string $child) => levenshtein($name, $child) <= 2));
        sort($suggestions);
        $message = "No property '$name' found for type '$type'";
        if ($suggestions !== []) {
            $message .= "; Did you mean '".implode("', '", $suggestions)."'";
        }
        if ($path !== '') {
            $message .= '; Traversed path: Patient.'.$path;
        }

        throw new InvalidArgumentException($message);
    }
}

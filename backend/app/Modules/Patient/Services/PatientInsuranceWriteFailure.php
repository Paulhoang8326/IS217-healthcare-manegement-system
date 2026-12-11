<?php

namespace App\Modules\Patient\Services;

use App\Models\PatientInsurance;
use Illuminate\Database\QueryException;
use RuntimeException;

final class PatientInsuranceWriteFailure extends RuntimeException
{
    public static function checkColumnWidths(PatientInsurance $insurance, bool $creating): void
    {
        // Baseline V1 uses VARCHAR2 BYTE semantics; MySQL VARCHAR counts characters instead.
        foreach (['insurance_num' => 100, 'status' => 20] as $column => $maximum) {
            if (strlen((string) $insurance->getAttribute($column)) > $maximum) {
                throw self::forColumn($column, $insurance, $creating);
            }
        }
    }

    public static function fromDatabase(QueryException $exception, PatientInsurance $insurance, bool $creating): ?self
    {
        if ((int) ($exception->errorInfo[1] ?? 0) !== 1406
            || ! preg_match("/Data too long for column '(insurance_num|status)'/", $exception->getMessage(), $match)) {
            return null;
        }

        return self::forColumn($match[1], $insurance, $creating, $exception);
    }

    private static function forColumn(string $column, PatientInsurance $insurance, bool $creating, ?QueryException $exception = null): self
    {
        // A deployment-level source-owner mapping remains available even with Laravel config cached.
        $owner = (string) (getenv('PATIENT_INSURANCE_ORACLE_OWNER') ?: '');
        // Without a source-owner mapping, report the actual column failure without inventing an Oracle schema.
        if ($owner === '' || ! preg_match('/^[A-Za-z][A-Za-z0-9_$#]*$/D', $owner)) {
            return new self($exception?->getMessage() ?? "Data too long for column '$column'", previous: $exception);
        }

        $maximum = $column === 'insurance_num' ? 100 : 20;
        $actual = strlen((string) $insurance->getAttribute($column));
        $sql = $creating
            ? 'insert into patient_insurance (coverage_percent,expiry_date,insurance_num,patient_id,status,patient_insurance_id) values (?,?,?,?,?,default)'
            : 'update patient_insurance set coverage_percent=?,expiry_date=?,insurance_num=?,patient_id=?,status=? where patient_insurance_id=?';

        // QUIRK-NEW: Oracle ORA-12899 reaches Java's general handler (500), unlike CHECK/unique violations (400).
        return new self('could not execute statement [ORA-12899: value too large for column "'.$owner.'"."PATIENT_INSURANCE"."'.strtoupper($column).'" (actual: '.$actual.', maximum: '.$maximum.")\n\r\n"
            .'https://docs.oracle.com/error-help/db/ora-12899/] ['.$sql.']', previous: $exception);
    }
}

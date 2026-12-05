<?php

namespace App\Modules\Auth\Services;

use RuntimeException;

/** Storage compatibility for the pinned Oracle/Hibernate baseline, not DTO validation. */
final class OracleStorage
{
    public static function assertByteLengths(string $table, array $attributes, array $limits, string $sql): void
    {
        foreach ($limits as $column => $limit) {
            $value = $attributes[$column] ?? null;
            if (is_string($value) && strlen($value) > $limit) {
                // QUIRK-NEW: GlobalExceptionHandler.java:71-75 exposes Hibernate's
                // ORA-12899 DataException as generic 500 (confirmed on pinned Oracle).
                $schema = strtoupper((string) config('auth.java_oracle_schema', 'SYSTEM'));
                throw new RuntimeException('could not execute statement [ORA-12899: value too large for column "'.$schema
                    .'"."'.strtoupper($table).'"."'.strtoupper($column).'" (actual: '.strlen($value).', maximum: '.$limit.")\n\r\n"
                    .'https://docs.oracle.com/error-help/db/ora-12899/] ['.$sql.']');
            }
        }
    }
}

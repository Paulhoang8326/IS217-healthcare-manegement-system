<?php

namespace App\Modules\MedicalRecord\Tests;

use Closure;
use Illuminate\Database\ConnectionInterface;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use PDOException;
use RuntimeException;
use Throwable;

final class WorkflowLockObserver
{
    private const ER_DBACCESS_DENIED_ERROR = 1044;

    private const ER_TABLEACCESS_DENIED_ERROR = 1142;

    private const ER_LOCK_NOWAIT = 3572;

    private ConnectionInterface $connection;

    public function __construct(?ConnectionInterface $connection = null)
    {
        $this->connection = $connection ?? DB::connection();
    }

    public function isRowLockedNowait(string $table, string $keyColumn, int $rowId): bool
    {
        $this->assertValidIdentifier($table);
        $this->assertValidIdentifier($keyColumn);

        $this->connection->beginTransaction();
        try {
            $this->connection->select(
                'SELECT 1 FROM `'.$table.'` WHERE `'.$keyColumn.'` = ? FOR UPDATE NOWAIT',
                [$rowId],
            );

            return false;
        } catch (QueryException|PDOException $e) {
            if ((string) ($e->errorInfo[0] ?? '') === 'HY000' && (int) ($e->errorInfo[1] ?? 0) === self::ER_LOCK_NOWAIT) {
                return true;
            }

            throw $e;
        } finally {
            if ($this->connection->transactionLevel() > 0) {
                $this->connection->rollBack();
            }
        }
    }

    public function assertRowLockedNowait(string $table, string $keyColumn, int $rowId): void
    {
        if (! $this->isRowLockedNowait($table, $keyColumn, $rowId)) {
            throw new RuntimeException("Expected {$table}.{$keyColumn}={$rowId} to hold an active MySQL row lock.");
        }
    }

    /**
     * @param  list<string>  $sqlNeedles
     * @param  Closure(): bool  $isContenderRunning
     * @param  null|Closure(): string  $diagnosticsProvider
     * @return array{strategy: string, details: string}
     */
    public function waitForLockBarrier(
        int $blockedConnId,
        int $holderConnId,
        string $lockedTable,
        string $lockedKeyColumn,
        int $lockedRowId,
        array $sqlNeedles,
        Closure $isContenderRunning,
        ?Closure $diagnosticsProvider = null,
        float $timeoutSeconds = 8.0,
    ): array {
        $this->assertValidIdentifier($lockedTable);
        $this->assertValidIdentifier($lockedKeyColumn);

        $deadline = microtime(true) + $timeoutSeconds;
        $fallbackReason = null;
        $firstFallbackMatchAt = null;
        $lastObservation = 'no polls recorded';

        while (true) {
            if (! $isContenderRunning()) {
                throw new RuntimeException($this->formatFailure(
                    "Contender {$blockedConnId} exited before lock barrier behind holder {$holderConnId} was confirmed.",
                    $lastObservation,
                    $diagnosticsProvider,
                ));
            }

            if ($fallbackReason === null) {
                try {
                    $waitCount = $this->queryPerformanceSchemaLockWaits($blockedConnId, $holderConnId);
                    if ($waitCount > 0) {
                        return [
                            'strategy' => 'performance_schema.data_lock_waits',
                            'details' => "requesting={$blockedConnId},blocking={$holderConnId},count={$waitCount}",
                        ];
                    }

                    $lastObservation = "performance_schema.data_lock_waits returned count=0 for requesting={$blockedConnId}, blocking={$holderConnId}";
                } catch (Throwable $e) {
                    if (! $this->isPerformanceSchemaAccessDenied($e)) {
                        throw $e;
                    }

                    $fallbackReason = sprintf(
                        'SQLSTATE=%s;code=%d;msg=%s',
                        (string) ($e instanceof PDOException ? ($e->errorInfo[0] ?? '') : ''),
                        $e instanceof PDOException ? (int) ($e->errorInfo[1] ?? 0) : 0,
                        $e->getMessage(),
                    );
                }
            }

            if ($fallbackReason !== null) {
                $nowaitLocked = $this->isRowLockedNowait($lockedTable, $lockedKeyColumn, $lockedRowId);
                $processList = $this->queryShowFullProcesslist();
                $holderRow = $this->findConnectionRow($processList, $holderConnId);
                $blockedRow = $this->findConnectionRow($processList, $blockedConnId);
                $blockedMatches = $nowaitLocked
                    && $holderRow !== null
                    && $this->rowMatchesBlockedQuery($blockedRow, $sqlNeedles);

                $lastObservation = sprintf(
                    'fallback_reason=[%s]; nowait_locked=%s; holder_present=%s; blocked_row=%s',
                    $fallbackReason,
                    $nowaitLocked ? 'true' : 'false',
                    $holderRow !== null ? 'true' : 'false',
                    $blockedRow === null ? 'missing' : sprintf(
                        'id=%d,cmd=%s,state=%s,info=%s',
                        (int) ($blockedRow['Id'] ?? 0),
                        (string) ($blockedRow['Command'] ?? ''),
                        (string) ($blockedRow['State'] ?? ''),
                        (string) ($blockedRow['Info'] ?? 'null'),
                    ),
                );

                if ($blockedMatches) {
                    $now = microtime(true);
                    if ($firstFallbackMatchAt === null) {
                        $firstFallbackMatchAt = $now;
                    } elseif (($now - $firstFallbackMatchAt) >= 0.15 && $isContenderRunning()) {
                        return [
                            'strategy' => 'nowait+show_full_processlist_fallback',
                            'details' => $lastObservation,
                        ];
                    }
                } else {
                    $firstFallbackMatchAt = null;
                }
            }

            if (microtime(true) >= $deadline) {
                throw new RuntimeException($this->formatFailure(
                    "Timed out after {$timeoutSeconds}s waiting for lock barrier blocked={$blockedConnId}, holder={$holderConnId}.",
                    $lastObservation,
                    $diagnosticsProvider,
                ));
            }

            usleep(20000);
        }
    }

    private function isPerformanceSchemaAccessDenied(Throwable $e): bool
    {
        if (! ($e instanceof QueryException || $e instanceof PDOException)) {
            return false;
        }

        if ((string) ($e->errorInfo[0] ?? '') !== '42000') {
            return false;
        }

        $vendorCode = (int) ($e->errorInfo[1] ?? 0);
        $message = strtolower($e->getMessage());

        if ($vendorCode === self::ER_TABLEACCESS_DENIED_ERROR) {
            return str_contains($message, 'data_lock_waits')
                || str_contains($message, 'threads')
                || str_contains($message, 'performance_schema');
        }

        if ($vendorCode === self::ER_DBACCESS_DENIED_ERROR) {
            return str_contains($message, 'performance_schema');
        }

        return false;
    }

    private function queryPerformanceSchemaLockWaits(int $blockedConnId, int $holderConnId): int
    {
        $row = $this->connection->selectOne(
            'SELECT COUNT(*) AS cnt
             FROM performance_schema.data_lock_waits w
             JOIN performance_schema.threads req ON req.THREAD_ID = w.REQUESTING_THREAD_ID
             JOIN performance_schema.threads blk ON blk.THREAD_ID = w.BLOCKING_THREAD_ID
             WHERE req.PROCESSLIST_ID = ? AND blk.PROCESSLIST_ID = ?',
            [$blockedConnId, $holderConnId],
        );

        return (int) ($row->cnt ?? 0);
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function queryShowFullProcesslist(): array
    {
        $rows = [];
        foreach ($this->connection->select('SHOW FULL PROCESSLIST') as $process) {
            $rows[] = (array) $process;
        }

        return $rows;
    }

    /**
     * @param  list<array<string, mixed>>  $processList
     * @return null|array<string, mixed>
     */
    private function findConnectionRow(array $processList, int $connectionId): ?array
    {
        foreach ($processList as $row) {
            if ((int) ($row['Id'] ?? 0) === $connectionId && (string) ($row['db'] ?? '') === 'healthcare_test') {
                return $row;
            }
        }

        return null;
    }

    /**
     * @param  null|array<string, mixed>  $row
     * @param  list<string>  $sqlNeedles
     */
    private function rowMatchesBlockedQuery(?array $row, array $sqlNeedles): bool
    {
        if ($row === null) {
            return false;
        }

        if (! in_array(strtolower((string) ($row['Command'] ?? '')), ['query', 'execute'], true)) {
            return false;
        }

        $sql = strtolower((string) ($row['Info'] ?? ''));
        if ($sql === '') {
            return false;
        }

        foreach ($sqlNeedles as $needle) {
            if (! str_contains($sql, strtolower($needle))) {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  null|Closure(): string  $diagnosticsProvider
     */
    private function formatFailure(string $summary, string $lastObservation, ?Closure $diagnosticsProvider): string
    {
        $extra = $diagnosticsProvider !== null ? $diagnosticsProvider() : '';

        return $summary.' Last observation: '.$lastObservation.($extra !== '' ? ' Workers: '.$extra : '');
    }

    private function assertValidIdentifier(string $identifier): void
    {
        if (preg_match('/^[a-z_][a-z0-9_]*$/i', $identifier) !== 1) {
            throw new InvalidArgumentException('Invalid SQL identifier: '.$identifier);
        }
    }
}

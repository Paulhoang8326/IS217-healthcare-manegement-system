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

final class MysqlLockBarrierVerifier
{
    private const ER_DBACCESS_DENIED_ERROR = 1044;

    private const ER_TABLEACCESS_DENIED_ERROR = 1142;

    private const ER_LOCK_NOWAIT = 3572;

    private ConnectionInterface $connection;

    /** @var Closure(int, int): int */
    private Closure $dataLockWaitsProbe;

    /** @var Closure(): list<array<string, mixed>> */
    private Closure $processListProbe;

    /** @var Closure(string, string, int): bool */
    private Closure $rowLockNowaitProbe;

    /**
     * @param  null|Closure(int, int): int  $dataLockWaitsProbe
     * @param  null|Closure(): list<array<string, mixed>>  $processListProbe
     * @param  null|Closure(string, string, int): bool  $rowLockNowaitProbe
     */
    public function __construct(
        ?ConnectionInterface $connection = null,
        ?Closure $dataLockWaitsProbe = null,
        ?Closure $processListProbe = null,
        ?Closure $rowLockNowaitProbe = null,
        private float $pollIntervalSeconds = 0.02,
        private float $sustainSeconds = 0.15,
    ) {
        $this->connection = $connection ?? DB::connection();
        $this->dataLockWaitsProbe = $dataLockWaitsProbe ?? fn (int $blockedConnId, int $holderConnId): int => $this->queryPerformanceSchemaLockWaits($blockedConnId, $holderConnId);
        $this->processListProbe = $processListProbe ?? fn (): array => $this->queryShowFullProcesslist();
        $this->rowLockNowaitProbe = $rowLockNowaitProbe ?? fn (string $table, string $keyColumn, int $rowId): bool => $this->probeRowLockedNowait($table, $keyColumn, $rowId);
    }

    public function assertRowLockedNowait(string $table, string $keyColumn, int $rowId): void
    {
        $this->assertValidIdentifier($table);
        $this->assertValidIdentifier($keyColumn);

        if (! ($this->rowLockNowaitProbe)($table, $keyColumn, $rowId)) {
            throw new RuntimeException("Expected row {$table}.{$keyColumn}={$rowId} to hold an active MySQL row lock before starting contender.");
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
                    "Contender connection {$blockedConnId} exited before lock barrier against holder {$holderConnId} could be confirmed.",
                    $lastObservation,
                    $diagnosticsProvider,
                ));
            }

            if ($fallbackReason === null) {
                try {
                    $waitCount = ($this->dataLockWaitsProbe)($blockedConnId, $holderConnId);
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

                    $fallbackReason = $this->summarizeException($e);
                }
            }

            if ($fallbackReason !== null) {
                $nowaitLocked = ($this->rowLockNowaitProbe)($lockedTable, $lockedKeyColumn, $lockedRowId);
                $processList = ($this->processListProbe)();
                $holderRow = $this->findConnectionRow($processList, $holderConnId);
                $blockedRow = $this->findConnectionRow($processList, $blockedConnId);
                $blockedMatches = $nowaitLocked
                    && $holderRow !== null
                    && $this->rowMatchesBlockedQuery($blockedRow, $sqlNeedles);

                $lastObservation = sprintf(
                    'fallback_reason=[%s]; nowait_locked=%s; holder_present=%s; blocked_row=%s; processlist=%s',
                    $fallbackReason,
                    $nowaitLocked ? 'true' : 'false',
                    $holderRow !== null ? 'true' : 'false',
                    $this->formatProcessRow($blockedRow),
                    $this->formatProcessListSummary($processList),
                );

                if ($blockedMatches) {
                    $now = microtime(true);
                    if ($firstFallbackMatchAt === null) {
                        $firstFallbackMatchAt = $now;
                    } elseif (($now - $firstFallbackMatchAt) >= $this->sustainSeconds && $isContenderRunning()) {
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
                    "Timed out after {$timeoutSeconds}s confirming MySQL lock wait for blocked={$blockedConnId} behind holder={$holderConnId} on {$lockedTable}.{$lockedKeyColumn}={$lockedRowId}.",
                    $lastObservation,
                    $diagnosticsProvider,
                ));
            }

            usleep((int) max(1000, round($this->pollIntervalSeconds * 1_000_000)));
        }
    }

    public function isPerformanceSchemaAccessDenied(Throwable $e): bool
    {
        if (! ($e instanceof QueryException || $e instanceof PDOException)) {
            return false;
        }

        $sqlState = (string) ($e->errorInfo[0] ?? '');
        $vendorCode = (int) ($e->errorInfo[1] ?? 0);
        if ($sqlState !== '42000') {
            return false;
        }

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

    private function probeRowLockedNowait(string $table, string $keyColumn, int $rowId): bool
    {
        $this->connection->beginTransaction();
        try {
            $this->connection->select(
                'SELECT 1 FROM `'.$table.'` WHERE `'.$keyColumn.'` = ? FOR UPDATE NOWAIT',
                [$rowId],
            );

            return false;
        } catch (QueryException|PDOException $e) {
            if ($this->isLockNowaitException($e)) {
                return true;
            }

            throw $e;
        } finally {
            if ($this->connection->transactionLevel() > 0) {
                $this->connection->rollBack();
            }
        }
    }

    private function isLockNowaitException(QueryException|PDOException $e): bool
    {
        $sqlState = (string) ($e->errorInfo[0] ?? '');
        $vendorCode = (int) ($e->errorInfo[1] ?? 0);

        return $sqlState === 'HY000' && $vendorCode === self::ER_LOCK_NOWAIT;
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
     * @param  null|array<string, mixed>  $row
     */
    private function formatProcessRow(?array $row): string
    {
        if ($row === null) {
            return 'missing';
        }

        return sprintf(
            'id=%d,cmd=%s,state=%s,info=%s',
            (int) ($row['Id'] ?? 0),
            (string) ($row['Command'] ?? ''),
            (string) ($row['State'] ?? ''),
            (string) ($row['Info'] ?? 'null'),
        );
    }

    /**
     * @param  list<array<string, mixed>>  $processList
     */
    private function formatProcessListSummary(array $processList): string
    {
        $parts = [];
        foreach ($processList as $row) {
            $parts[] = sprintf(
                '%d:%s:%s:%s',
                (int) ($row['Id'] ?? 0),
                (string) ($row['db'] ?? ''),
                (string) ($row['Command'] ?? ''),
                (string) ($row['Info'] ?? ''),
            );
        }

        return implode(' | ', $parts);
    }

    private function summarizeException(Throwable $e): string
    {
        $sqlState = $e instanceof PDOException ? (string) ($e->errorInfo[0] ?? '') : '';
        $vendorCode = $e instanceof PDOException ? (int) ($e->errorInfo[1] ?? 0) : 0;

        return "SQLSTATE={$sqlState};code={$vendorCode};msg={$e->getMessage()}";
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

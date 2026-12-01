<?php

namespace App\Modules\MedicalRecord\Tests;

use Illuminate\Database\ConnectionInterface;
use Illuminate\Database\QueryException;
use PDOException;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;
use Throwable;

class MysqlLockBarrierVerifierTest extends TestCase
{
    public function test_succeeds_when_performance_schema_observes_exact_requesting_and_blocking_pair(): void
    {
        $calls = [];
        $fallbackCalled = false;

        $verifier = new MysqlLockBarrierVerifier(
            $this->createMock(ConnectionInterface::class),
            dataLockWaitsProbe: function (int $blockedConnId, int $holderConnId) use (&$calls): int {
                $calls[] = [$blockedConnId, $holderConnId];

                return count($calls) >= 2 ? 1 : 0;
            },
            processListProbe: function () use (&$fallbackCalled): array {
                $fallbackCalled = true;

                return [];
            },
            rowLockNowaitProbe: function () use (&$fallbackCalled): bool {
                $fallbackCalled = true;

                return false;
            },
            pollIntervalSeconds: 0.005,
            sustainSeconds: 0.02,
        );

        $result = $verifier->waitForLockBarrier(
            blockedConnId: 202,
            holderConnId: 101,
            lockedTable: 'medical_record',
            lockedKeyColumn: 'med_record_id',
            lockedRowId: 1,
            sqlNeedles: ['`medical_record`', 'for update'],
            isContenderRunning: static fn (): bool => true,
            timeoutSeconds: 0.2,
        );

        $this->assertSame('performance_schema.data_lock_waits', $result['strategy']);
        $this->assertSame([[202, 101], [202, 101]], $calls);
        $this->assertFalse($fallbackCalled);
    }

    public function test_times_out_when_performance_schema_returns_zero_lock_waits(): void
    {
        $fallbackCalled = false;

        $verifier = new MysqlLockBarrierVerifier(
            $this->createMock(ConnectionInterface::class),
            dataLockWaitsProbe: static fn (int $blockedConnId, int $holderConnId): int => 0,
            processListProbe: function () use (&$fallbackCalled): array {
                $fallbackCalled = true;

                return [];
            },
            rowLockNowaitProbe: function () use (&$fallbackCalled): bool {
                $fallbackCalled = true;

                return true;
            },
            pollIntervalSeconds: 0.005,
            sustainSeconds: 0.02,
        );

        try {
            $verifier->waitForLockBarrier(
                blockedConnId: 202,
                holderConnId: 101,
                lockedTable: 'medical_record',
                lockedKeyColumn: 'med_record_id',
                lockedRowId: 1,
                sqlNeedles: ['`medical_record`', 'for update'],
                isContenderRunning: static fn (): bool => true,
                timeoutSeconds: 0.05,
            );
            $this->fail('Expected RuntimeException on count=0 timeout');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('count=0', $e->getMessage());
            $this->assertStringContainsString('blocked=202', $e->getMessage());
            $this->assertStringContainsString('holder=101', $e->getMessage());
            $this->assertFalse($fallbackCalled);
        }
    }

    #[DataProvider('performanceSchemaAccessDeniedCases')]
    public function test_falls_back_on_performance_schema_access_denied_and_requires_sustained_lock_evidence(
        string $sqlState,
        int $vendorCode,
        string $message,
    ): void {
        $exception = $this->makeQueryException($sqlState, $vendorCode, $message);
        $nowaitCalls = 0;
        $processListCalls = 0;

        $verifier = new MysqlLockBarrierVerifier(
            $this->createMock(ConnectionInterface::class),
            dataLockWaitsProbe: static function () use ($exception): int {
                throw $exception;
            },
            processListProbe: static function () use (&$processListCalls): array {
                $processListCalls++;

                return [
                    ['Id' => 101, 'db' => 'healthcare_test', 'Command' => 'Sleep', 'State' => '', 'Info' => null],
                    ['Id' => 202, 'db' => 'healthcare_test', 'Command' => 'Execute', 'State' => 'statistics', 'Info' => 'select * from `medical_record` where `med_record_id` = 1 for update'],
                ];
            },
            rowLockNowaitProbe: static function () use (&$nowaitCalls): bool {
                $nowaitCalls++;

                return true;
            },
            pollIntervalSeconds: 0.005,
            sustainSeconds: 0.02,
        );

        $result = $verifier->waitForLockBarrier(
            blockedConnId: 202,
            holderConnId: 101,
            lockedTable: 'medical_record',
            lockedKeyColumn: 'med_record_id',
            lockedRowId: 1,
            sqlNeedles: ['`medical_record`', 'for update'],
            isContenderRunning: static fn (): bool => true,
            timeoutSeconds: 0.3,
        );

        $this->assertSame('nowait+show_full_processlist_fallback', $result['strategy']);
        $this->assertGreaterThanOrEqual(2, $nowaitCalls);
        $this->assertGreaterThanOrEqual(2, $processListCalls);
    }

    /** @return iterable<string, array{0: string, 1: int, 2: string}> */
    public static function performanceSchemaAccessDeniedCases(): iterable
    {
        yield 'table access denied on data_lock_waits (1142)' => [
            '42000',
            1142,
            "SELECT command denied to user 'healthcare'@'172.22.0.3' for table 'data_lock_waits'",
        ];
        yield 'table access denied on threads (1142)' => [
            '42000',
            1142,
            "SELECT command denied to user 'healthcare'@'172.22.0.3' for table 'threads'",
        ];
        yield 'database access denied on performance_schema (1044)' => [
            '42000',
            1044,
            "Access denied for user 'healthcare'@'%' to database 'performance_schema'",
        ];
    }

    #[DataProvider('nonFallbackErrorCases')]
    public function test_rethrows_sql_connection_and_non_permission_errors_without_fallback(Throwable $error): void
    {
        $fallbackCalled = false;

        $verifier = new MysqlLockBarrierVerifier(
            $this->createMock(ConnectionInterface::class),
            dataLockWaitsProbe: static function () use ($error): int {
                throw $error;
            },
            processListProbe: function () use (&$fallbackCalled): array {
                $fallbackCalled = true;

                return [];
            },
            rowLockNowaitProbe: function () use (&$fallbackCalled): bool {
                $fallbackCalled = true;

                return true;
            },
            pollIntervalSeconds: 0.005,
            sustainSeconds: 0.02,
        );

        try {
            $verifier->waitForLockBarrier(
                blockedConnId: 202,
                holderConnId: 101,
                lockedTable: 'medical_record',
                lockedKeyColumn: 'med_record_id',
                lockedRowId: 1,
                sqlNeedles: ['`medical_record`', 'for update'],
                isContenderRunning: static fn (): bool => true,
                timeoutSeconds: 0.2,
            );
            $this->fail('Expected error to be rethrown without fallback');
        } catch (Throwable $caught) {
            $this->assertSame($error, $caught);
            $this->assertFalse($fallbackCalled);
        }
    }

    /** @return iterable<string, array{0: Throwable}> */
    public static function nonFallbackErrorCases(): iterable
    {
        yield 'sql syntax error (42000/1064)' => [self::makeQueryException('42000', 1064, 'You have an error in your SQL syntax')];
        yield 'missing table (42S02/1146)' => [self::makeQueryException('42S02', 1146, "Table 'performance_schema.wrong_table' doesn't exist")];
        yield 'unknown column (42S22/1054)' => [self::makeQueryException('42S22', 1054, "Unknown column 'bad_col' in 'field list'")];
        yield 'lost connection (HY000/2006)' => [self::makeQueryException('HY000', 2006, 'MySQL server has gone away')];
        yield 'unrelated table denied (42000/1142 on medical_record)' => [self::makeQueryException('42000', 1142, "SELECT command denied to user 'healthcare'@'%' for table 'medical_record'")];
        yield 'programming runtime exception' => [new RuntimeException('Unexpected bug in probe')];
    }

    #[DataProvider('insufficientFallbackEvidenceCases')]
    public function test_fallback_fails_when_lock_evidence_is_missing(
        bool $nowaitLocked,
        array $processList,
        string $expectedDiagnostic,
    ): void {
        $denied = $this->makeQueryException(
            '42000',
            1142,
            "SELECT command denied to user 'healthcare'@'172.22.0.3' for table 'data_lock_waits'",
        );

        $verifier = new MysqlLockBarrierVerifier(
            $this->createMock(ConnectionInterface::class),
            dataLockWaitsProbe: static function () use ($denied): int {
                throw $denied;
            },
            processListProbe: static fn (): array => $processList,
            rowLockNowaitProbe: static fn (): bool => $nowaitLocked,
            pollIntervalSeconds: 0.005,
            sustainSeconds: 0.02,
        );

        try {
            $verifier->waitForLockBarrier(
                blockedConnId: 202,
                holderConnId: 101,
                lockedTable: 'medical_record',
                lockedKeyColumn: 'med_record_id',
                lockedRowId: 1,
                sqlNeedles: ['`medical_record`', 'for update'],
                isContenderRunning: static fn (): bool => true,
                timeoutSeconds: 0.05,
            );
            $this->fail('Expected fallback to fail without lock evidence');
        } catch (RuntimeException $e) {
            $this->assertStringContainsString('Timed out', $e->getMessage());
            $this->assertStringContainsString($expectedDiagnostic, $e->getMessage());
        }
    }

    /** @return iterable<string, array{0: bool, 1: list<array<string, mixed>>, 2: string}> */
    public static function insufficientFallbackEvidenceCases(): iterable
    {
        yield 'sql visible in processlist but row is not locked by nowait' => [
            false,
            [
                ['Id' => 101, 'db' => 'healthcare_test', 'Command' => 'Sleep', 'State' => '', 'Info' => null],
                ['Id' => 202, 'db' => 'healthcare_test', 'Command' => 'Query', 'State' => 'statistics', 'Info' => 'select * from `medical_record` where `med_record_id` = 1 for update'],
            ],
            'nowait_locked=false',
        ];

        yield 'row locked by nowait but contender is sleeping not running contested query' => [
            true,
            [
                ['Id' => 101, 'db' => 'healthcare_test', 'Command' => 'Sleep', 'State' => '', 'Info' => null],
                ['Id' => 202, 'db' => 'healthcare_test', 'Command' => 'Sleep', 'State' => '', 'Info' => null],
            ],
            'cmd=Sleep',
        ];

        yield 'row locked and contender active but holder connection missing' => [
            true,
            [
                ['Id' => 202, 'db' => 'healthcare_test', 'Command' => 'Query', 'State' => 'statistics', 'Info' => 'select * from `medical_record` where `med_record_id` = 1 for update'],
            ],
            'holder_present=false',
        ];
    }

    public function test_fails_fast_when_contender_exits_before_barrier_is_confirmed(): void
    {
        $denied = $this->makeQueryException(
            '42000',
            1142,
            "SELECT command denied to user 'healthcare'@'172.22.0.3' for table 'data_lock_waits'",
        );

        $verifier = new MysqlLockBarrierVerifier(
            $this->createMock(ConnectionInterface::class),
            dataLockWaitsProbe: static function () use ($denied): int {
                throw $denied;
            },
            processListProbe: static fn (): array => [],
            rowLockNowaitProbe: static fn (): bool => true,
            pollIntervalSeconds: 0.005,
            sustainSeconds: 0.02,
        );

        $this->expectException(RuntimeException::class);
        $this->expectExceptionMessage('exited before lock barrier');

        $verifier->waitForLockBarrier(
            blockedConnId: 202,
            holderConnId: 101,
            lockedTable: 'medical_record',
            lockedKeyColumn: 'med_record_id',
            lockedRowId: 1,
            sqlNeedles: ['`medical_record`', 'for update'],
            isContenderRunning: static fn (): bool => false,
            diagnosticsProvider: static fn (): string => 'exit=1',
            timeoutSeconds: 0.2,
        );
    }

    private static function makeQueryException(string $sqlState, int $vendorCode, string $driverMessage): QueryException
    {
        $pdo = new PDOException($driverMessage);
        $pdo->errorInfo = [$sqlState, $vendorCode, $driverMessage];

        return new QueryException('mysql', 'SELECT 1', [], $pdo);
    }
}

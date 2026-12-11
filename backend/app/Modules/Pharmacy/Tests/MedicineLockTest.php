<?php

namespace App\Modules\Pharmacy\Tests;

use App\Models\Medicine;
use App\Models\MedicineLot;
use App\Modules\Pharmacy\Services\MedicineService;
use App\Shared\Exceptions\BusinessException;
use Illuminate\Database\MySqlConnection;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use PDO;
use PDOException;
use RuntimeException;
use Tests\TestCase;

class MedicineLockTest extends TestCase
{
    private static ?PDO $fixturePdo = null;

    protected function setUp(): void
    {
        if (getenv('DB_CONNECTION') !== 'mysql' || getenv('DB_DATABASE') !== 'healthcare_test') {
            throw new RuntimeException('MedicineLockTest requires the dedicated healthcare_test MySQL database');
        }
        parent::setUp();
        if (! Schema::hasTable('medicine')) {
            $this->artisan('migrate');
        }
        self::$fixturePdo = DB::connection()->getPdo();
    }

    public static function tearDownAfterClass(): void
    {
        if (self::$fixturePdo !== null) {
            $connection = new MySqlConnection(self::$fixturePdo, 'healthcare_test');
            $connection->getSchemaBuilder()->dropAllTables();
            $connection->disconnect();
            self::$fixturePdo = null;
            RefreshDatabaseState::$migrated = false;
        }
        parent::tearDownAfterClass();
    }

    private function secondConnection(): PDO
    {
        $cfg = config('database.connections.mysql');
        $dsn = sprintf('mysql:host=%s;port=%s;dbname=%s;charset=utf8mb4', $cfg['host'], $cfg['port'], $cfg['database']);
        $pdo = new PDO($dsn, $cfg['username'], $cfg['password'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        ]);
        $pdo->exec('SET SESSION TRANSACTION ISOLATION LEVEL READ COMMITTED');

        return $pdo;
    }

    private function tryLockNoWait(PDO $pdo, int $lotId): ?int
    {
        $pdo->beginTransaction();
        try {
            $stmt = $pdo->prepare('SELECT medicine_lot_id FROM medicine_lot WHERE medicine_lot_id = ? FOR UPDATE NOWAIT');
            $stmt->execute([$lotId]);
            $stmt->fetchAll();

            return null;
        } catch (PDOException $exception) {
            return (int) ($exception->errorInfo[1] ?? 0);
        } finally {
            if ($pdo->inTransaction()) {
                $pdo->rollBack();
            }
        }
    }

    public function test_deactivate_medicine_acquires_innodb_for_update_locks_and_respects_contention_and_rollback(): void
    {
        $medicine = Medicine::create([
            'medicine_name' => 'Lock Test Medicine '.uniqid(),
            'unit' => 'Viên',
            'is_active' => 1,
            'selling_price' => '1000.00',
        ]);
        $validActiveLot = MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'LOCK-ACTIVE-4',
            'expiry_date' => '2027-06-01',
            'quantity' => 4,
            'is_active' => 1,
        ]);
        $expiredActiveLot = MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'LOCK-EXPIRED-4',
            'expiry_date' => '2025-01-01',
            'quantity' => 4,
            'is_active' => 1,
        ]);
        $inactiveLot = MedicineLot::create([
            'medicine_id' => $medicine->medicine_id,
            'lot_number' => 'LOCK-INACTIVE-50',
            'expiry_date' => '2027-06-01',
            'quantity' => 50,
            'is_active' => 0,
        ]);

        $other = $this->secondConnection();

        try {
            // 1. Inside an open transaction calling deactivateMedicine, active lots (valid + expired) are locked FOR UPDATE; inactive lot is not.
            DB::beginTransaction();
            try {
                app(MedicineService::class)->deactivateMedicine($medicine->medicine_id);

                // MySQL 8 ER_LOCK_NOWAIT = 3572 on locked rows.
                $this->assertSame(3572, $this->tryLockNoWait($other, $validActiveLot->medicine_lot_id));
                $this->assertSame(3572, $this->tryLockNoWait($other, $expiredActiveLot->medicine_lot_id));
                $this->assertNull($this->tryLockNoWait($other, $inactiveLot->medicine_lot_id));

                // Uncommitted change is not visible to other READ COMMITTED connection.
                $stmt = $other->prepare('SELECT is_active FROM medicine WHERE medicine_id = ?');
                $stmt->execute([$medicine->medicine_id]);
                $this->assertSame(1, (int) $stmt->fetchColumn());
            } finally {
                DB::rollBack();
            }

            // After rollback, locks are released and medicine remains active.
            $this->assertNull($this->tryLockNoWait($other, $validActiveLot->medicine_lot_id));
            $this->assertNull($this->tryLockNoWait($other, $expiredActiveLot->medicine_lot_id));
            $this->assertSame(1, $medicine->fresh()->is_active);

            // 2. When another transaction holds FOR UPDATE on an active lot, deactivateMedicine blocks until lock wait timeout.
            DB::statement('SET SESSION innodb_lock_wait_timeout = 1');
            $other->beginTransaction();
            try {
                $stmt = $other->prepare('SELECT quantity FROM medicine_lot WHERE medicine_lot_id = ? FOR UPDATE');
                $stmt->execute([$validActiveLot->medicine_lot_id]);
                $stmt->fetchColumn();

                $update = $other->prepare('UPDATE medicine_lot SET quantity = 15 WHERE medicine_lot_id = ?');
                $update->execute([$validActiveLot->medicine_lot_id]);

                $timedOut = false;
                try {
                    app(MedicineService::class)->deactivateMedicine($medicine->medicine_id);
                } catch (QueryException $exception) {
                    // MySQL ER_LOCK_WAIT_TIMEOUT = 1205.
                    $this->assertSame(1205, (int) ($exception->errorInfo[1] ?? 0));
                    $timedOut = true;
                }
                $this->assertTrue($timedOut, 'Expected deactivateMedicine to block on InnoDB FOR UPDATE lock');
                $this->assertSame(1, $medicine->fresh()->is_active);

                $other->commit();
            } catch (\Throwable $e) {
                if ($other->inTransaction()) {
                    $other->rollBack();
                }
                throw $e;
            }

            // 3. Once the other transaction commits (15 + 4 = 19 > 10), deactivateMedicine sees 19 and throws BusinessException.
            $this->expectException(BusinessException::class);
            $this->expectExceptionMessage(
                'Không thể ngừng kinh doanh thuốc này vì số lượng tồn kho (19 đơn vị) lớn hơn mức cho phép (<= 10 đơn vị)'
            );
            app(MedicineService::class)->deactivateMedicine($medicine->medicine_id);
        } finally {
            DB::statement('SET SESSION innodb_lock_wait_timeout = 50');
            if ($other->inTransaction()) {
                $other->rollBack();
            }
            MedicineLot::where('medicine_id', $medicine->medicine_id)->delete();
            Medicine::whereKey($medicine->medicine_id)->delete();
        }
    }
}

<?php

namespace Tests\Shared;

use Illuminate\Database\Connection;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Symfony\Component\Process\Process;
use Tests\TestCase;

class MySqlTransactionTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();

        $connection = DB::connection();
        $this->assertSame('mysql', $connection->getDriverName());
        $this->assertSame('healthcare_test', $connection->getDatabaseName());
        $this->assertSame('READ-COMMITTED', $connection->selectOne('SELECT @@transaction_isolation AS isolation_level')->isolation_level);

        $connection->statement('CREATE TABLE shared_lock_probe (id INT PRIMARY KEY, writer INT NOT NULL) ENGINE=InnoDB');
        $this->beforeApplicationDestroyed(fn () => $connection->statement('DROP TABLE shared_lock_probe'));
        $connection->table('shared_lock_probe')->insert([['id' => 1, 'writer' => 0], ['id' => 2, 'writer' => 0]]);
    }

    public function test_lock_wait_timeout_rolls_back_earlier_writes(): void
    {
        $holder = DB::connection();
        config(['database.connections.lock_wait_probe' => $holder->getConfig()]);
        $contender = DB::connection('lock_wait_probe');
        $contender->statement('SET SESSION innodb_lock_wait_timeout = 1');
        $holder->beginTransaction();
        $attempts = 0;
        try {
            $holder->table('shared_lock_probe')->where('id', 1)->lockForUpdate()->first();
            $contender->transaction(function (Connection $connection) use (&$attempts): void {
                $attempts++;
                $connection->table('shared_lock_probe')->where('id', 2)->update(['writer' => 2]);
                $connection->table('shared_lock_probe')->where('id', 1)->update(['writer' => 2]);
            });
            $this->fail('The locked row must time out');
        } catch (QueryException $error) {
            $this->assertSame(1205, (int) $error->errorInfo[1]);
        } finally {
            $holder->rollBack();
            DB::purge('lock_wait_probe');
        }

        $this->assertSame(1, $attempts);
        $this->assertSame([0, 0], $this->writers());
    }

    public function test_deadlock_only_commits_the_surviving_transaction(): void
    {
        $worker = new Process([PHP_BINARY, '-r', <<<'PHP'
            require 'vendor/autoload.php';
            (require 'bootstrap/app.php')->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
            $db = Illuminate\Support\Facades\DB::connection();
            if ($db->getDriverName() !== 'mysql' || $db->getDatabaseName() !== 'healthcare_test') {
                exit(2);
            }
            $db->statement('SET SESSION innodb_lock_wait_timeout = 10');
            try {
                $db->transaction(function ($connection) {
                    $connection->table('shared_lock_probe')->where('id', 2)->update(['writer' => 2]);
                    echo "locked\n";
                    $connection->table('shared_lock_probe')->where('id', 1)->update(['writer' => 2]);
                });
                echo "committed\n";
            } catch (Illuminate\Database\QueryException $error) {
                echo (int) $error->errorInfo[1], "\n";
            }
            PHP], base_path(), timeout: 15);

        $connection = DB::connection();
        $connection->statement('SET SESSION innodb_lock_wait_timeout = 10');
        $attempts = 0;
        $parentDeadlocked = false;
        try {
            try {
                $connection->transaction(function (Connection $transaction) use ($worker, &$attempts): void {
                    $attempts++;
                    $transaction->table('shared_lock_probe')->where('id', 1)->update(['writer' => 1]);
                    $worker->start();
                    $this->assertTrue($worker->waitUntil(fn ($type, $output) => $type === Process::OUT && str_contains($output, 'locked')));
                    $transaction->table('shared_lock_probe')->where('id', 2)->update(['writer' => 1]);
                });
            } catch (QueryException $error) {
                $this->assertSame(1213, (int) $error->errorInfo[1]);
                $parentDeadlocked = true;
            }

            $this->assertSame(0, $worker->wait());
            $this->assertSame($parentDeadlocked ? "locked\ncommitted" : "locked\n1213", trim($worker->getOutput()));
            $this->assertSame(1, $attempts);
            $winner = $parentDeadlocked ? 2 : 1;
            $this->assertSame([$winner, $winner], $this->writers());
        } finally {
            $worker->stop(0);
        }
    }

    private function writers(): array
    {
        return DB::table('shared_lock_probe')->orderBy('id')->pluck('writer')->all();
    }
}

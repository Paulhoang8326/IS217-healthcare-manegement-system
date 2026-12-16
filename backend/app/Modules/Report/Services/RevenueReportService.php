<?php

namespace App\Modules\Report\Services;

use App\Enums\PaymentTransactionStatus;
use App\Enums\RevenueOwnerType;
use App\Models\PaymentTransaction;
use App\Modules\Report\Repositories\MedicineLotRepository;
use App\Modules\Report\Repositories\PaymentTransactionRepository;
use App\Shared\Exceptions\BusinessException;
use Brick\Math\BigDecimal;
use DateTimeImmutable;

class RevenueReportService
{
    public function __construct(
        private PaymentTransactionRepository $paymentTransactionRepository,
        private MedicineLotRepository $medicineLotRepository,
    ) {}

    public function getRevenueReport(
        ?string $fromDate,
        ?string $toDate,
        ?string $gateway,
        ?RevenueOwnerType $ownerType,
    ): array {
        $end = new DateTimeImmutable($toDate ?? today()->toDateString());
        $start = $fromDate === null ? $end->modify('first day of this month') : new DateTimeImmutable($fromDate);
        if ($start > $end) {
            throw new BusinessException('fromDate must be before or equal to toDate');
        }

        $transactions = $this->paymentTransactionRepository->findSuccessfulRevenueTransactions(
            PaymentTransactionStatus::SUCCESS,
            $start->format('x-m-d H:i:s'),
            $end->modify('+1 day')->format('x-m-d H:i:s'),
            $this->isBlank($gateway) ? null : trim((string) $gateway, "\x00..\x20"),
        );

        $totalRevenue = BigDecimal::zero();
        $transactionCount = 0;
        $revenueByDate = [];
        $revenueByGateway = [];
        $revenueByOwnerType = [];

        foreach ($transactions as $transaction) {
            $transactionOwner = $this->resolveOwnerType($transaction);
            if ($ownerType !== null && $transactionOwner !== $ownerType) {
                continue;
            }

            $amount = BigDecimal::of($transaction->getAttribute('transfer_amount') ?? '0');
            $totalRevenue = $totalRevenue->plus($amount);
            $transactionCount++;

            $date = $transaction->getAttribute('transaction_date')->format('Y-m-d');
            $transactionGateway = $transaction->gateway;
            // QUIRK-NEW: Nonblank stored gateway names retain their spaces when grouped.
            $gatewayKey = $this->isBlank($transactionGateway) ? 'UNKNOWN' : mb_strtoupper($transactionGateway);

            $this->addToGroup($revenueByDate, $date, $amount);
            $this->addToGroup($revenueByGateway, $gatewayKey, $amount);
            $this->addToGroup($revenueByOwnerType, $transactionOwner->value, $amount);
        }

        $fromDate = $start->format('x-m-d');
        $toDate = $end->format('x-m-d');
        $totalExpense = BigDecimal::zero();

        // QUIRK-NEW: Expenses use current lot quantity and are independent of revenue filters.
        foreach ($this->medicineLotRepository->findAllByImportDateBetween($fromDate, $toDate) as $lot) {
            $quantity = $lot->getAttribute('quantity');
            $price = $lot->getAttribute('import_price');
            if ($quantity !== null && $price !== null) {
                $totalExpense = $totalExpense->plus(BigDecimal::of($price)->multipliedBy($quantity));
            }
        }

        return [
            'fromDate' => $fromDate,
            'toDate' => $toDate,
            'totalRevenue' => $totalRevenue,
            'totalExpense' => $totalExpense,
            'netProfit' => $totalRevenue->minus($totalExpense),
            'transactionCount' => $transactionCount,
            'revenueByDate' => $revenueByDate,
            'revenueByGateway' => $revenueByGateway,
            'revenueByOwnerType' => $revenueByOwnerType,
        ];
    }

    private function resolveOwnerType(PaymentTransaction $transaction): RevenueOwnerType
    {
        $paymentRecord = $transaction->paymentRecord;

        return match (true) {
            $paymentRecord->appointment !== null => RevenueOwnerType::APPOINTMENT,
            $paymentRecord->prescription !== null => RevenueOwnerType::PRESCRIPTION,
            default => RevenueOwnerType::MEDICAL_RECORD,
        };
    }

    private function addToGroup(array &$groups, string $key, BigDecimal $amount): void
    {
        $groups[$key] ??= ['totalAmount' => BigDecimal::zero(), 'transactionCount' => 0];
        $groups[$key]['totalAmount'] = $groups[$key]['totalAmount']->plus($amount);
        $groups[$key]['transactionCount']++;
    }

    private function isBlank(?string $value): bool
    {
        return $value === null || preg_match('/\A[\x09-\x0d\x1c-\x20\x{1680}\x{2000}-\x{2006}\x{2008}-\x{200a}\x{2028}\x{2029}\x{205f}\x{3000}]*\z/u', $value) === 1;
    }
}

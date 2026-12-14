<?php

namespace App\Modules\Report\Resources;

final class RevenueReportResponse
{
    public static function toJson(array $report): string
    {
        // Emit BigDecimal values as JSON numbers without rounding through a float.
        return '{"fromDate":'.json_encode($report['fromDate'], JSON_THROW_ON_ERROR)
            .',"toDate":'.json_encode($report['toDate'], JSON_THROW_ON_ERROR)
            .',"totalRevenue":'.$report['totalRevenue']
            .',"totalExpense":'.$report['totalExpense']
            .',"netProfit":'.$report['netProfit']
            .',"transactionCount":'.$report['transactionCount']
            .',"revenueByDate":'.RevenueBreakdownResponse::toListJson($report['revenueByDate'])
            .',"revenueByGateway":'.RevenueBreakdownResponse::toListJson($report['revenueByGateway'])
            .',"revenueByOwnerType":'.RevenueBreakdownResponse::toListJson($report['revenueByOwnerType'])
            .'}';
    }
}

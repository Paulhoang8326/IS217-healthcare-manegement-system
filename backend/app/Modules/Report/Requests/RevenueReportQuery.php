<?php

namespace App\Modules\Report\Requests;

use App\Enums\RevenueOwnerType;
use App\Shared\Http\Requests\SpringParameters;
use Illuminate\Http\Request;
use InvalidArgumentException;

final readonly class RevenueReportQuery
{
    private const OWNER_TYPE = 'com.healthcare.backend.entity.enums.RevenueOwnerType';

    private function __construct(
        public ?string $fromDate,
        public ?string $toDate,
        public ?string $gateway,
        public ?RevenueOwnerType $ownerType,
    ) {}

    public static function fromRequest(Request $request): self
    {
        $parameters = [];
        foreach (explode('&', (string) $request->server->get('QUERY_STRING', '')) as $pair) {
            [$name, $value] = array_pad(explode('=', $pair, 2), 2, '');
            $parameters[urldecode($name)][] = urldecode($value);
        }

        $fromDate = self::convert($request, $parameters, 'fromDate');
        $toDate = self::convert($request, $parameters, 'toDate');
        // Spring converts repeated String parameters to one comma-delimited value.
        $gateway = $parameters['gateway'] ?? $parameters['gateway[]'] ?? null;
        $owner = self::convert($request, $parameters, 'ownerType', enum: true);

        return new self(
            $fromDate,
            $toDate,
            $gateway === null ? null : implode(',', $gateway),
            $owner === null ? null : RevenueOwnerType::from($owner),
        );
    }

    private static function convert(Request $request, array $parameters, string $name, bool $enum = false): ?string
    {
        $sourceName = isset($parameters[$name]) ? $name : $name.'[]';
        try {
            return $enum
                ? SpringParameters::queryEnum($request, $sourceName, self::OWNER_TYPE, array_column(RevenueOwnerType::cases(), 'value'))
                : SpringParameters::queryDate($request, $sourceName);
        } catch (InvalidArgumentException $exception) {
            // Spring includes the handler's annotations and the original parameter type in conversion errors.
            $values = $parameters[$sourceName];
            $sourceType = count($values) > 1 ? 'java.lang.String[]' : 'java.lang.String';
            $targetType = $enum ? self::OWNER_TYPE : 'java.time.LocalDate';
            $annotation = '@org.springframework.web.bind.annotation.RequestParam'
                .($enum ? '' : ' @org.springframework.format.annotation.DateTimeFormat');

            throw new InvalidArgumentException(
                "Method parameter '$name': Failed to convert value of type '$sourceType' to required type '$targetType'; "
                ."Failed to convert from type [java.lang.String] to type [$annotation $targetType] for value [{$values[0]}]",
                previous: $exception,
            );
        }
    }
}

<?php

namespace App\Modules\Patient\Resources;

use App\Models\PatientInsurance;
use App\Shared\Support\JavaDate;
use LogicException;

final class PatientInsuranceResponse
{
    public static function toEntity(array $request): PatientInsurance
    {
        $insurance = new PatientInsurance;
        $insurance->insurance_num = $request['insuranceNum'];
        $insurance->coverage_percent = $request['coveragePercent'];
        $insurance->expiry_date = $request['expiryDate'];
        if ($request['status'] !== null) {
            $insurance->status = $request['status'];
        }

        return $insurance;
    }

    public static function updateEntityFromRequest(array $request, PatientInsurance $insurance): void
    {
        if ($request['insuranceNum'] !== null) {
            $insurance->insurance_num = $request['insuranceNum'];
        }
        if ($request['coveragePercent'] !== null) {
            $insurance->coverage_percent = $request['coveragePercent'];
        }
        if ($request['expiryDate'] !== null) {
            $insurance->expiry_date = $request['expiryDate'];
        }
        if ($request['status'] !== null) {
            $insurance->status = $request['status'];
        }
        // Java requires patientId in the DTO but does not update the patient association.
    }

    public static function toResponse(PatientInsurance $insurance): array
    {
        // QUIRK-NEW: Java maps the in-memory BigDecimal before DB rounding; converting it to float loses response digits.
        $coveragePercent = $insurance->getAttributes()['coverage_percent'] ?? null;

        return [
            'patientInsuranceId' => $insurance->patient_insurance_id,
            'patientId' => $insurance->patient?->patient_id,
            'fullName' => $insurance->patient?->full_name,
            'insuranceNum' => $insurance->insurance_num,
            'status' => $insurance->status,
            'expiryDate' => JavaDate::localDate($insurance->getAttribute('expiry_date')),
            'coveragePercent' => $coveragePercent === null ? null : (string) $coveragePercent,
        ];
    }

    public static function toJson(array $response): string
    {
        $json = json_encode($response, JSON_THROW_ON_ERROR);

        // Replace only the DTO decimal field with a validated JSON number; all other strings stay JSON-escaped.
        return preg_replace_callback('/"coveragePercent":"([^"\\\\]*)"/', static function (array $match): string {
            if (! preg_match('/^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))([eE][+-]?\d+)?$/D', $match[1], $parts, PREG_UNMATCHED_AS_NULL)) {
                throw new LogicException('Invalid PatientInsurance coveragePercent decimal');
            }
            $whole = ltrim($parts[2] ?? '0', '0') ?: '0';
            $fraction = $parts[3] ?? $parts[4] ?? null;
            $number = ($parts[1] === '-' ? '-' : '').$whole
                .($fraction === null ? '' : '.'.($fraction === '' ? '0' : $fraction))
                .($parts[5] ?? '');

            return '"coveragePercent":'.$number;
        }, $json) ?? throw new LogicException('Unable to serialize PatientInsurance response');
    }
}

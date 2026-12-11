<?php

namespace App\Modules\Patient\Resources;

use Symfony\Component\HttpFoundation\Response;

final class PatientInsurancePreflightResponse extends Response
{
    public function send(bool $flush = true): static
    {
        // PHP otherwise adds text/html to an empty 200, while Java preflight has no Content-Type.
        $defaultMimeType = ini_get('default_mimetype');
        ini_set('default_mimetype', '');
        try {
            return parent::send($flush);
        } finally {
            if ($defaultMimeType !== false) {
                ini_set('default_mimetype', $defaultMimeType);
            }
        }
    }
}

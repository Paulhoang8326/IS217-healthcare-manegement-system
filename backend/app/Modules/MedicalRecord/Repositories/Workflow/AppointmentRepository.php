<?php

namespace App\Modules\MedicalRecord\Repositories\Workflow;

use App\Models\Appointment;
use App\Shared\Support\OptimisticLock;

class AppointmentRepository
{
    public function findById(int $appointmentId): ?Appointment
    {
        return Appointment::find($appointmentId);
    }

    public function save(Appointment $appointment): Appointment
    {
        if (! $appointment->exists) {
            $appointment->save();
        } elseif ($appointment->isDirty()) {
            $dispatcher = $appointment::getEventDispatcher();
            $dispatcher?->until('eloquent.saving: '.$appointment::class, $appointment);
            $dispatcher?->until('eloquent.updating: '.$appointment::class, $appointment);
            $version = OptimisticLock::update(
                $appointment->getTable(),
                $appointment->getKeyName(),
                (int) $appointment->getKey(),
                (int) $appointment->getRawOriginal('version_number'),
                $appointment->getDirty(),
                $appointment->getConnection(),
            );
            $appointment->setAttribute('version_number', $version);
            $appointment->syncChanges();
            $appointment->syncOriginal();
            $dispatcher?->dispatch('eloquent.updated: '.$appointment::class, $appointment);
            $dispatcher?->dispatch('eloquent.saved: '.$appointment::class, $appointment);
        }

        return $appointment;
    }
}

<?php

namespace App\Modules\Staff\Tests;

use PHPUnit\Framework\Attributes\DataProvider;

class StaffPageTest extends StaffTestCase
{
    #[DataProvider('otherStaffEndpoints')]
    public function test_doctor_sort_changes_do_not_affect_other_staff_endpoints(string $endpoint, string $profile): void
    {
        $admin = $this->auth($this->account('ADMIN', 'actor'));
        foreach (['account.email', 'accountEmail', 'account_email'] as $property) {
            $this->getJson('/api/'.$endpoint.'?sort='.$property.',asc', $admin)->assertOk()
                ->assertJsonPath('content', []);
        }

        // These are the existing Staff contracts at HEAD, outside issue #31's Doctor changes.
        $this->getJson('/api/'.$endpoint.'?sort=FullName,asc', $admin)->assertInternalServerError()
            ->assertContent("An unexpected error occurred: No property 'FullName' found for type '$profile'");
        $this->getJson('/api/'.$endpoint.'?page=2147483647&size=2', $admin)->assertInternalServerError()
            ->assertContent('An unexpected error occurred: Page offset cannot exceed 2147483647');
    }

    public static function otherStaffEndpoints(): iterable
    {
        yield 'administrator' => ['administrators', 'Administrator'];
        yield 'receptionist' => ['receptionists', 'Receptionist'];
        yield 'technician' => ['technicians', 'Technician'];
        yield 'pharmacist' => ['pharmacists', 'Pharmacist'];
        yield 'accountant' => ['accountants', 'Accountant'];
    }
}

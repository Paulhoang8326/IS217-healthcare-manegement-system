<?php

namespace App\Modules\Staff\Tests;

use App\Modules\Staff\Services\AccountantService;
use App\Modules\Staff\Services\AdministratorService;
use App\Modules\Staff\Services\DoctorService;
use App\Modules\Staff\Services\PharmacistService;
use App\Modules\Staff\Services\ReceptionistService;
use App\Modules\Staff\Services\TechnicianService;
use Mockery\MockInterface;
use PHPUnit\Framework\Attributes\DataProvider;

class StaffAuthorizationTest extends StaffTestCase
{
    public function test_jwt_precedes_malformed_doctor_body_and_role_check(): void
    {
        $this->mock(DoctorService::class);
        $path = '/api/doctors';
        $json = ['CONTENT_TYPE' => 'application/json'];

        $this->call('POST', $path, [], [], [], $json, '{')->assertUnauthorized()
            ->assertContent('Missing Authorization Bearer token');
        $this->call('POST', $path, [], [], [], $json + ['HTTP_AUTHORIZATION' => 'Bearer invalid'], '{')
            ->assertUnauthorized()->assertContent('Invalid or expired token');

        $technician = $this->auth($this->account('TECHNICIAN', 'technician'));
        $this->call('POST', $path, [], [], [], $json + ['HTTP_AUTHORIZATION' => $technician['Authorization']], '{')
            ->assertBadRequest()->assertContent(self::PARSE);
        $this->postJson($path, ['accountId' => []], $technician)->assertBadRequest()->assertContent(self::PARSE);
        $this->postJson($path, ['licenseNum' => 'LIC'], $technician)->assertBadRequest()
            ->assertExactJson(['fullName' => 'Họ tên không được để trống']);
        $this->postJson($path, ['fullName' => 'Profile', 'licenseNum' => 'LIC'], $technician)->assertForbidden();
        $this->assertDatabaseCount('doctor', 0);
    }

    #[DataProvider('staffControllers')]
    public function test_arguments_are_bound_before_role_and_denied_requests_never_enter_service(
        string $prefix,
        string $parameter,
        string $service,
    ): void {
        $this->mock($service, function (MockInterface $mock): void {
            $mock->shouldReceive('getAll')->once()->andReturn(['content' => []]);
        });
        $path = '/api/'.$prefix;
        $wrongRole = $this->auth($this->account('PATIENT', 'patient'));
        $admin = $this->auth($this->account('ADMIN', 'admin'));
        $validBody = ['fullName' => 'Profile', 'identityNum' => '123456789012', 'licenseNum' => 'LIC'];
        $pathError = "Method parameter '$parameter'";

        $this->getJson($path.'?sort=%25xx', $wrongRole)->assertInternalServerError()
            ->assertSee('Invalid encoded sequence "%xx"', false);
        $this->getJson($path.'/not-a-long', $wrongRole)->assertInternalServerError()->assertSee($pathError, false);
        $this->deleteJson($path.'/not-a-long', [], $wrongRole)->assertInternalServerError()->assertSee($pathError, false);
        $this->putJson($path.'/not-a-long', ['accountId' => []], $admin)
            ->assertInternalServerError()->assertSee($pathError, false);

        $this->putJson($path.'/1', ['accountId' => []], $wrongRole)->assertBadRequest()->assertContent(self::PARSE);
        $this->putJson($path.'/me', ['fullName' => ''], $wrongRole)->assertBadRequest()
            ->assertJsonPath('fullName', 'Họ tên không được để trống');
        $this->putJson($path.'/1', $validBody, $wrongRole)->assertForbidden();
        $this->putJson($path.'/me', $validBody, $wrongRole)->assertForbidden();
        $this->deleteJson($path.'/1', [], $wrongRole)->assertForbidden();
        $this->getJson($path, $wrongRole)->assertForbidden();

        $this->getJson($path, $admin)->assertOk()->assertExactJson(['content' => []]);
    }

    public static function staffControllers(): iterable
    {
        yield 'accountant' => ['accountants', 'id', AccountantService::class];
        yield 'administrator' => ['administrators', 'adminId', AdministratorService::class];
        yield 'doctor' => ['doctors', 'doctorId', DoctorService::class];
        yield 'pharmacist' => ['pharmacists', 'id', PharmacistService::class];
        yield 'receptionist' => ['receptionists', 'id', ReceptionistService::class];
        yield 'technician' => ['technicians', 'id', TechnicianService::class];
    }
}

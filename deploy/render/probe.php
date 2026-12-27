<?php
use Illuminate\Support\Facades\DB;
use Illuminate\Http\Request;
use App\Modules\Appointment\Services\AppointmentService;
use App\Modules\Payment\Repositories\PaymentRecordRepository;
use App\Enums\PaymentStatus;

if (config('sepay.refund.enabled') || config('sepay.refund.automatic') || DB::connection()->getDatabaseName() !== 'hms_demo') {
    throw new RuntimeException('Unsafe probe environment');
}
$secret = bin2hex(random_bytes(24));
config(['sepay.webhook-secret' => $secret, 'sepay.account-number' => '123456']);
$kernel = app(Illuminate\Contracts\Http\Kernel::class);
$service = app(AppointmentService::class);
$patient = DB::table('patient')->join('account','patient.account_id','=','account.account_id')
    ->where('account.email','patient.demo@healthcare.test')->value('patient_id');
$slot = DB::table('doctor_schedule')->where('doctor_id',$doctor->doctor_id)
    ->where('schedule_date','>',now('Asia/Ho_Chi_Minh')->toDateString())
    ->where('note','HMS Render demo')->orderByDesc('schedule_date')->firstOrFail();
$check = function ($ok, $label) {
    echo 'HMS probe '.$label.($ok ? " PASS\n" : " FAIL\n");
    if (!$ok) throw new RuntimeException('Probe failed');
};
$send = function ($data, $key) use ($kernel) {
    $request = Request::create('/api/appointments/sepay/webhook', 'POST', [], [], [], [
        'CONTENT_TYPE'=>'application/json','HTTP_ACCEPT'=>'application/json',
        'HTTP_AUTHORIZATION'=>'Apikey '.$key, 'HTTPS'=>'on',
    ], json_encode($data));
    $response = $kernel->handle($request);
    echo 'HMS probe HTTP '.$response->getStatusCode().PHP_EOL;
    return [$response->getStatusCode(),json_decode($response->getContent(),true)];
};
DB::beginTransaction();
try {
    foreach ([true,false] as $cancel) {
        $res = $service->create(['patientId'=>$patient,'doctorScheduleId'=>$slot->doctor_schedule_id,
            'initialSymptoms'=>'Demo','visitReason'=>'Demo']);
        $id = $res['appointmentId'];
        $data = ['id'=>random_int(1000000000,2000000000),'transferType'=>'in','gateway'=>'Demo',
            'transactionDate'=>now()->format('Y-m-d H:i:s'),'accountNumber'=>'123456',
            'content'=>'Payment DK'.$id,'transferAmount'=>(int)$res['feePrice']];
        $bill = fn () => DB::table('payment_record')->where('appointment_id',$id)->firstOrFail();
        $open = fn () => app(PaymentRecordRepository::class)->findAllByFilters(PaymentStatus::UNPAID,$id,null)->count();
        $check($open() === 1, 'pending collectible');
        if ($cancel) {
            $service->cancel($id);
            $check($open() === 0 && (float)$bill()->received_amount === 0.0, 'cancel excluded');
            [$http,$ack] = $send($data,$secret);
            $check($http===200 && ($ack['paymentProcessingStatus']??null)==='PENDING_REFUND'
                && DB::table('appointment')->where('appointment_id',$id)->value('status')==='CANCELLED','late payment');
            continue;
        }
        [$http] = $send($data,'invalid');
        $check(in_array($http,[400,401,403]) && $open()===1,'invalid key');
        foreach (['paid','replay'] as $label) {
            [$http,$ack] = $send($data,$secret);
            $b = $bill();
            $check($http===200 && ($ack['success']??false) && ($ack['appointmentId']??null)==$id
                && $b->payment_status==='PAID' && (float)$b->received_amount==$data['transferAmount']
                && DB::table('appointment')->where('appointment_id',$id)->value('status')==='CONFIRMED'
                && DB::table('payment_transaction')->where('sepay_transaction_id',$data['id'])->count()===1,$label);
        }
    }
} finally {
    DB::rollBack();
    $check(!DB::table('appointment')->where('appointment_id',$id??0)->exists()
        && DB::table('doctor_schedule')->where('doctor_schedule_id',$slot->doctor_schedule_id)->value('current_booking_count')==$slot->current_booking_count,'rollback');
}

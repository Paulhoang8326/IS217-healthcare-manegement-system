<?php

namespace App\Modules\BookingAssistant\Services;

use App\Shared\Exceptions\ResourceNotFoundException;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class SessionRegistry
{
    public function __construct(private SessionService $lifecycle) {}

    private function owned(int $accountId): Builder
    {
        return DB::table('booking_chat_sessions')->where('account_id', $accountId);
    }

    public function lock(int $accountId): void
    {
        // Serialize even the first two requests, when there is no session row to lock yet.
        if (! DB::table('account')->where('account_id', $accountId)->lockForUpdate()->first(['account_id'])) {
            throw new ResourceNotFoundException('Account not found');
        }
        if ($this->owned($accountId)->exists()) {
            return;
        }

        $legacy = DB::table('booking_chat_turns')->where('account_id', $accountId)
            ->selectRaw('conversation_id, MIN(created_at) AS started, MAX(created_at) AS latest, MAX(version) AS version')
            ->groupBy('conversation_id')->orderByDesc('latest')->orderByDesc('conversation_id')->get();
        foreach ($legacy as $index => $item) {
            $row = DB::table('booking_chat_turns')->where('account_id', $accountId)
                ->where('conversation_id', $item->conversation_id)->where('version', $item->version)->first();
            $turn = ConversationService::decode($row);
            $state = $this->lifecycle->state($turn['response']);
            DB::table('booking_chat_sessions')->insert([
                'account_id' => $accountId, 'conversation_id' => $item->conversation_id,
                'status' => $state, 'active' => $index === 0 && ! $this->lifecycle->terminal($state) ? true : null,
                'created_at' => $item->started, 'updated_at' => $item->latest,
            ]);
        }
    }

    public function active(int $accountId): ?object
    {
        return $this->owned($accountId)->where('active', true)->first();
    }

    public function get(int $accountId, string $id): object
    {
        return $this->owned($accountId)->where('conversation_id', $id)->first()
            ?? throw new ResourceNotFoundException('Conversation not found');
    }

    public function start(int $accountId, string $id): object
    {
        $existing = $this->owned($accountId)->where('conversation_id', $id)->first();
        if ($existing !== null) {
            return $existing;
        }
        $previous = $this->active($accountId);
        if ($previous !== null) {
            $this->close($previous);
        }
        DB::table('booking_chat_sessions')->insert([
            'account_id' => $accountId, 'conversation_id' => $id,
            'status' => 'SEARCHING', 'active' => true, 'created_at' => now('UTC'), 'updated_at' => now('UTC'),
        ]);

        return $this->get($accountId, $id);
    }

    public function close(object $session): void
    {
        if (! $session->active) {
            return;
        }
        $session->active = null;
        $this->save($session, in_array($session->status, ['PENDING_PAYMENT', 'PAYMENT_EXPIRED'], true) ? $session->status : 'CANCELLED');
    }

    public function save(object $session, string $status): void
    {
        $session->status = $status;
        if ($this->lifecycle->terminal($status)) {
            $session->active = null;
        }
        $this->owned($session->account_id)->where('id', $session->id)->update([
            'status' => $status, 'active' => $session->active, 'updated_at' => now('UTC'),
        ]);
    }

    public function history(int $accountId, int $page): array
    {
        $rows = $this->owned($accountId)->orderByDesc('updated_at')->orderByDesc('id')
            ->offset($page * 20)->limit(21)->get();

        return [
            'sessions' => $rows->take(20)->map(fn ($row) => [
                'conversationId' => $row->conversation_id, 'status' => $row->status, 'active' => (bool) $row->active,
                'createdAt' => str_replace(' ', 'T', $row->created_at), 'updatedAt' => str_replace(' ', 'T', $row->updated_at),
            ])->all(),
            'hasMore' => $rows->count() > 20,
        ];
    }
}

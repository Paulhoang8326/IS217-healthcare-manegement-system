<?php

namespace App\Modules\BookingAssistant\Services;

use App\Shared\Exceptions\DuplicateResourceException;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class ConversationService
{
    private const HISTORY_LIMIT = 5;

    public function __construct(private SessionRegistry $sessions, private SessionService $lifecycle) {}

    private function ownedTurns(int $accountId): Builder
    {
        return DB::table('booking_chat_turns')->where('account_id', $accountId);
    }

    public function history(int $accountId, int $page): array
    {
        return DB::transaction(function () use ($accountId, $page) {
            $this->sessions->lock($accountId);

            return $this->sessions->history($accountId, $page);
        });
    }

    public function start(int $accountId, string $requestId): array
    {
        return DB::transaction(function () use ($accountId, $requestId) {
            $this->sessions->lock($accountId);

            return $this->view($this->sessions->start($accountId, $requestId));
        });
    }

    public function close(int $accountId, string $id, int $version): array
    {
        return DB::transaction(function () use ($accountId, $id, $version) {
            $this->sessions->lock($accountId);
            $session = $this->sessions->get($accountId, $id);
            if ($session->active && $this->version($accountId, $id) !== $version) {
                throw new DuplicateResourceException('Conversation changed');
            }
            $this->sessions->close($session);

            return $this->view($session);
        });
    }

    public function recent(int $accountId, ?string $id, bool $resume = true, ?int $before = null): ?array
    {
        return DB::transaction(function () use ($accountId, $id, $resume, $before) {
            $this->sessions->lock($accountId);
            $session = $id === null ? $this->sessions->active($accountId) : $this->sessions->get($accountId, $id);
            if ($session === null) {
                return null;
            }
            $view = $this->view($session, $before);
            $last = $view['current'];
            if (! $resume || $before !== null || $last === null) {
                return $view;
            }

            $payment = in_array($session->status, ['PENDING_PAYMENT', 'PAYMENT_EXPIRED'], true);
            if (! $payment && ! $session->active) {
                return $view;
            }
            $fresh = $this->lifecycle->resume($accountId, $last);
            if ($payment && $this->lifecycle->state($fresh) === $session->status) {
                $view['current'] = $fresh;

                return $view;
            }
            if ($fresh != $last) {
                // A changed list or draft invalidates selections from earlier tabs.
                $this->record($session, $view['version'], (string) Str::uuid(), '', $fresh);

                return $this->view($session);
            }

            return $view;
        }, 3);
    }

    private function version(int $accountId, string $id): int
    {
        return (int) $this->ownedTurns($accountId)->where('conversation_id', $id)->max('version');
    }

    private function view(object $session, ?int $before = null): array
    {
        $query = $this->ownedTurns($session->account_id)->where('conversation_id', $session->conversation_id);
        if ($before !== null) {
            $latestVersion = $this->version($session->account_id, $session->conversation_id);
            $query->where('version', '<', $before);
        }
        $rows = $query->orderByDesc('version')->limit(self::HISTORY_LIMIT + 1)->get();
        $turns = $rows->take(self::HISTORY_LIMIT)->reverse()->values()->map(self::decode(...))->all();

        $current = $before === null && $turns ? $turns[array_key_last($turns)]['response'] : null;
        if (! $session->active && ! isset($current['appointment']) && ($current['status'] ?? null) !== 'CANCELLED') {
            $current = null;
        }

        return [
            'conversationId' => $session->conversation_id, 'status' => $session->status,
            'active' => (bool) $session->active, 'version' => $latestVersion ?? $rows->first()->version ?? 0,
            'turns' => $turns, 'hasMore' => $rows->count() > self::HISTORY_LIMIT,
            'current' => $current,
        ];
    }

    public function find(int $accountId, string $messageId): ?array
    {
        $row = $this->ownedTurns($accountId)->where('message_id', $messageId)->first();

        return $row ? self::decode($row) : null;
    }

    public function append(int $accountId, array $input, ?Closure $advance = null): array
    {
        try {
            return DB::transaction(function () use ($accountId, $input, $advance) {
                $this->sessions->lock($accountId);
                $id = $input['conversationId'] ?? null;
                $version = $input['expectedVersion'];
                if ($this->ownedTurns($accountId)->where('message_id', $input['messageId'])->exists()) {
                    return $this->replayOrConflict($accountId, $input);
                }
                // A search can finish after another tab has already changed the active conversation.
                if ($id === null && array_key_exists('replaces', $input)) {
                    $active = $this->sessions->active($accountId);
                    $expected = $input['replaces'];
                    if ($active?->conversation_id !== ($expected['conversationId'] ?? null)
                        || ($active && $this->version($accountId, $active->conversation_id) !== (int) $expected['version'])) {
                        throw new DuplicateResourceException('Conversation changed');
                    }
                }
                $session = $id === null
                    ? $this->sessions->start($accountId, (string) Str::uuid())
                    : $this->sessions->get($accountId, $id);
                $latest = $this->ownedTurns($accountId)->where('conversation_id', $session->conversation_id)
                    ->orderByDesc('version')->first();
                if ($version !== ($latest->version ?? 0)) {
                    throw new DuplicateResourceException('Conversation changed');
                }
                $last = $latest ? self::decode($latest)['response'] : null;
                $action = $input['action'] ?? null;
                if ($latest && $action === 'CONFIRM' && ! isset($last['draft'])) {
                    return ['conversationId' => $id, 'messageId' => $input['messageId'], 'version' => $version,
                        'message' => $input['message'], 'response' => $this->lifecycle->notice('NO_DRAFT', 'Chưa có bản nháp để xác nhận.')];
                }
                if (! $session->active) {
                    throw new DuplicateResourceException('Conversation closed');
                }

                if ($input['response']['emergency'] ?? false) {
                    // Invalidate any unconfirmed draft. An existing reservation must still follow HMS payment updates.
                    $response = $this->lifecycle->notice('CLARIFY', $input['response']['message']);
                    if (isset($last['appointment'])) {
                        $response['status'] = $session->status;
                        $response += Arr::only($last, ['appointment', 'filters']);
                    }
                    $response['emergency'] = true;
                } elseif ($session->status === 'PENDING_PAYMENT' || ($session->status === 'PAYMENT_EXPIRED' && $action !== null)) {
                    $response = $this->lifecycle->payment($accountId, $last);
                    if ($action === 'RETRY' && $response['status'] === 'PAYMENT_EXPIRED') {
                        $response = $this->lifecycle->searchAgain($last['filters'] ?? []);
                    } elseif ($action === 'CLOSE') {
                        $session->active = null;
                        $response['message'] = 'Đã đóng cuộc trò chuyện. Trạng thái lịch khám vẫn do HMS quản lý.';
                    }
                } elseif ($action === 'CLOSE') {
                    $response = $this->lifecycle->notice('DRAFT_CANCELLED', isset($last['draft'])
                        ? BookingService::CANCELLED_DRAFT_MESSAGE : 'Đã đóng cuộc trò chuyện.');
                } elseif ($advance !== null) {
                    if ($last === null || $action === 'RETRY') {
                        throw new DuplicateResourceException('Invalid conversation state');
                    }
                    $response = $advance($last);
                } else {
                    $response = $input['response'];
                }

                return $this->record($session, $version, $input['messageId'], $input['message'], $response);
            }, 3);
        } catch (UniqueConstraintViolationException $e) {
            if (! str_contains($e->getSql(), 'booking_chat_turns')) {
                throw $e;
            }

            return $this->replayOrConflict($accountId, $input);
        }
    }

    private function record(object $session, int $version, string $messageId, string $message, array $response): array
    {
        $status = $this->lifecycle->state($response);
        $payload = ['message' => $message, 'response' => $response, 'sessionStatus' => $status,
            'active' => (bool) $session->active && ! $this->lifecycle->terminal($status)];
        DB::table('booking_chat_turns')->insert([
            'account_id' => $session->account_id, 'conversation_id' => $session->conversation_id,
            'version' => $version + 1, 'message_id' => $messageId,
            'payload' => Crypt::encryptString(json_encode($payload, JSON_THROW_ON_ERROR)), 'created_at' => now('UTC'),
        ]);
        $this->sessions->save($session, $status);

        return ['conversationId' => $session->conversation_id, 'messageId' => $messageId, 'version' => $version + 1] + $payload;
    }

    private function replayOrConflict(int $accountId, array $input): array
    {
        $previous = $this->find($accountId, $input['messageId']);
        if ($previous !== null && $previous['message'] === $input['message']
            && (! isset($input['conversationId']) || $previous['conversationId'] === $input['conversationId'])) {
            return $previous;
        }

        throw new DuplicateResourceException('Conversation changed or message ID reused');
    }

    public static function decode(object $row): array
    {
        return [
            'conversationId' => $row->conversation_id,
            'messageId' => $row->message_id,
            'version' => $row->version,
        ] + json_decode(Crypt::decryptString($row->payload), true, flags: JSON_THROW_ON_ERROR);
    }
}

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('booking_chat_turns', function (Blueprint $table): void {
            $table->foreignId('account_id')->constrained('account', 'account_id')->cascadeOnDelete();
            $table->uuid('conversation_id');
            $table->unsignedInteger('version');
            $table->uuid('message_id');
            $table->mediumText('payload');
            $table->dateTime('created_at');
            $table->primary(['account_id', 'conversation_id', 'version']);
            $table->unique(['account_id', 'message_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('booking_chat_turns');
    }
};

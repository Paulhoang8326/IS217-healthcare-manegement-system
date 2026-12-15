<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('booking_chat_sessions', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('account_id')->constrained('account', 'account_id')->cascadeOnDelete();
            $table->uuid('conversation_id');
            $table->string('status', 32);
            // Closed conversations use NULL so MySQL allows multiple historical rows.
            $table->boolean('active')->nullable();
            $table->dateTime('created_at');
            $table->dateTime('updated_at');
            $table->unique(['account_id', 'conversation_id']);
            $table->unique(['account_id', 'active']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('booking_chat_sessions');
    }
};

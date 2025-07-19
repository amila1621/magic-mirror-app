<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        Schema::table('outfits', function (Blueprint $table) {
            // Drop the foreign key constraint first
            $table->dropConstrainedForeignId('user_id');
            // Add back as nullable foreign key
            $table->foreignId('user_id')->nullable()->constrained()->onDelete('cascade');
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('outfits', function (Blueprint $table) {
            // Drop the nullable foreign key
            $table->dropConstrainedForeignId('user_id');
            // Add back as non-nullable foreign key
            $table->foreignId('user_id')->constrained()->onDelete('cascade');
        });
    }
};

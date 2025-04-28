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
        Schema::create('style_preferences', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->onDelete('cascade');
            $table->json('preferred_styles')->nullable(); // Array of style categories the user prefers
            $table->json('preferred_colors')->nullable(); // Array of colors the user prefers
            $table->json('disliked_styles')->nullable(); // Array of style categories the user dislikes
            $table->json('disliked_colors')->nullable(); // Array of colors the user dislikes
            $table->json('occasions')->nullable(); // Array of occasions the user typically dresses for
            $table->timestamps();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('style_preferences');
    }
};

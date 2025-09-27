<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Store AI-generated outfit combinations from user's wardrobe
     * for personalized styling suggestions.
     */
    public function up(): void
    {
        Schema::create('outfit_combinations', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id');
            
            // Items in this combination
            $table->json('wardrobe_item_ids'); // Array of wardrobe_items.id
            $table->string('combination_name')->nullable(); // "Smart Casual Look", "Date Night Outfit"
            
            // AI analysis of this combination
            $table->decimal('ai_rating', 3, 2)->nullable(); // 0.00 to 1.00
            $table->text('ai_feedback')->nullable(); // Why this combination works
            $table->json('ai_attributes')->nullable(); // Detailed AI analysis
            
            // Context information
            $table->string('occasion')->nullable(); // work, date, casual, etc.
            $table->string('formality_level')->nullable();
            $table->string('season')->nullable();
            $table->json('suitable_occasions')->nullable();
            
            // User interaction
            $table->boolean('is_favorite')->default(false);
            $table->boolean('user_created')->default(false); // vs AI suggested
            $table->integer('times_worn')->default(0);
            $table->timestamp('last_worn_at')->nullable();
            $table->text('user_notes')->nullable();
            
            // Metadata
            $table->timestamps();
            
            // Indexes
            $table->foreign('user_id')->references('id')->on('users')->onDelete('cascade');
            $table->index(['user_id', 'is_favorite']);
            $table->index(['user_id', 'occasion']);
            $table->index(['user_id', 'ai_rating']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('outfit_combinations');
    }
};

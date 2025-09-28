<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Pivot table to link outfit combinations with wardrobe items.
     */
    public function up(): void
    {
        Schema::create('combination_items', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('outfit_combination_id');
            $table->unsignedBigInteger('wardrobe_item_id');
            $table->timestamps();
            
            // Constraints
            $table->foreign('outfit_combination_id')
                  ->references('id')
                  ->on('outfit_combinations')
                  ->onDelete('cascade');
                  
            $table->foreign('wardrobe_item_id')
                  ->references('id')
                  ->on('wardrobe_items')
                  ->onDelete('cascade');
            
            // Ensure each item can only be in a combination once
            $table->unique(['outfit_combination_id', 'wardrobe_item_id']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('combination_items');
    }
};
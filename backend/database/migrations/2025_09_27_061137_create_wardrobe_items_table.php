<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Digital wardrobe system to track user's clothing items
     * for outfit suggestions and wardrobe management.
     */
    public function up(): void
    {
        Schema::create('wardrobe_items', function (Blueprint $table) {
            $table->id();
            $table->unsignedBigInteger('user_id');
            $table->unsignedBigInteger('outfit_id')->nullable(); // Reference to original outfit analysis
            
            // Basic item information
            $table->string('item_type'); // shirt, pants, dress, shoes, jacket, etc.
            $table->string('item_category')->nullable(); // tops, bottoms, footwear, outerwear, accessories
            $table->string('brand')->nullable();
            
            // Color information
            $table->string('primary_color');
            $table->string('primary_color_hex')->nullable();
            $table->json('secondary_colors')->nullable(); // Array of {name, hex}
            
            // Style attributes
            $table->string('style_category')->nullable(); // casual, formal, business, sporty
            $table->string('pattern')->nullable(); // solid, striped, floral, etc.
            $table->string('material')->nullable(); // cotton, denim, silk, etc.
            $table->string('fit_style')->nullable(); // slim, regular, loose, etc.
            
            // Usage context
            $table->json('suitable_occasions')->nullable(); // Array of occasions
            $table->string('formality_level')->nullable(); // casual, smart-casual, business, formal
            $table->string('season')->nullable(); // spring, summer, fall, winter, all-season
            
            // AI-extracted attributes (flexible JSON for future expansion)
            $table->json('ai_attributes')->nullable();
            
            // Future-proofing for visual search
            $table->string('image_hash')->nullable(); // For deduplication
            $table->unsignedBigInteger('embedding_id')->nullable(); // Future vector reference
            
            // User management
            $table->boolean('is_favorite')->default(false);
            $table->boolean('is_active')->default(true); // Soft delete alternative
            $table->text('user_notes')->nullable(); // User can add personal notes
            
            // Metadata
            $table->timestamps();
            
            // Indexes for performance
            $table->foreign('user_id')->references('id')->on('users')->onDelete('cascade');
            $table->foreign('outfit_id')->references('id')->on('outfits')->onDelete('set null');
            $table->index(['user_id', 'item_type']);
            $table->index(['user_id', 'primary_color']);
            $table->index(['user_id', 'style_category']);
            $table->index(['user_id', 'is_active']);
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::dropIfExists('wardrobe_items');
    }
};
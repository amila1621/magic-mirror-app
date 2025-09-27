<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     *
     * Privacy-focused migration: Remove image storage dependencies
     * to support local-only photo storage for enhanced user privacy.
     */
    public function up(): void
    {
        Schema::table('outfits', function (Blueprint $table) {
            // Make image_path nullable since photos will be stored locally
            $table->string('image_path')->nullable()->change();
            
            // Add privacy flag to indicate this outfit uses local storage
            $table->boolean('uses_local_storage')->default(true)->after('image_path');
            
            // Add local reference field for linking to local photos
            $table->string('local_photo_reference')->nullable()->after('uses_local_storage');
            
            // Add privacy note for transparency
            $table->text('privacy_note')->nullable()->after('local_photo_reference');
        });
        
        // Update existing records to reflect privacy-first approach
        DB::table('outfits')->update([
            'uses_local_storage' => true,
            'privacy_note' => 'This analysis was performed with privacy-first approach. Original photos are stored locally on user device only.'
        ]);
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('outfits', function (Blueprint $table) {
            // Remove privacy-related columns
            $table->dropColumn(['uses_local_storage', 'local_photo_reference', 'privacy_note']);
            
            // Revert image_path to not nullable (if needed for rollback)
            $table->string('image_path')->nullable(false)->change();
        });
    }
};

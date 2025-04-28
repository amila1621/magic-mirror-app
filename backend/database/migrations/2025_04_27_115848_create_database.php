<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        // This migration doesn't create any tables directly
        // We're just ensuring the database exists
        DB::statement('CREATE DATABASE IF NOT EXISTS `mirror-mirror`');
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        // Dropping the database in down() can be dangerous
        // Only enable this in development environments
        // DB::statement('DROP DATABASE IF EXISTS `mirror-mirror`');
    }
};

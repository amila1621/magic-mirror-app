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
        Schema::table('users', function (Blueprint $table) {
            // Add subscription-related fields
            $table->string('subscription_type')->default('free'); // 'free' or 'premium'
            $table->timestamp('last_analysis_date')->nullable();
            $table->integer('daily_analysis_count')->default(0);
            $table->timestamp('subscription_ends_at')->nullable();
            $table->string('gender')->nullable(); // Adding gender field
            
            // For Stripe integration via Laravel Cashier
            $table->string('stripe_id')->nullable()->index();
            $table->string('pm_type')->nullable();
            $table->string('pm_last_four', 4)->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // Drop subscription-related fields
            $table->dropColumn([
                'subscription_type',
                'last_analysis_date',
                'daily_analysis_count',
                'subscription_ends_at',
                'gender', // Dropping gender field
                'stripe_id',
                'pm_type',
                'pm_last_four',
            ]);
        });
    }
};

<?php

namespace Database\Seeders;

use App\Models\User;
use App\Models\StylePreference;
// use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // Create a free tier test user
        $freeUser = User::create([
            'name' => 'Free User',
            'email' => 'free@example.com',
            'password' => Hash::make('password'),
            'subscription_type' => 'free',
            'gender' => 'male', // Adding gender
        ]);
        
        // Create a premium tier test user
        $premiumUser = User::create([
            'name' => 'Premium User',
            'email' => 'premium@example.com',
            'password' => Hash::make('password'),
            'subscription_type' => 'premium',
            'subscription_ends_at' => now()->addMonth(),
            'gender' => 'female', // Adding gender
        ]);
        
        // Create style preferences for both users
        StylePreference::create([
            'user_id' => $freeUser->id,
            'preferred_styles' => ['casual', 'streetwear'],
            'preferred_colors' => ['blue', 'black', 'white'],
        ]);
        
        StylePreference::create([
            'user_id' => $premiumUser->id,
            'preferred_styles' => ['business casual', 'formal'],
            'preferred_colors' => ['navy', 'gray', 'burgundy'],
        ]);
    }
}

<?php

namespace Database\Factories;

use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends \Illuminate\Database\Eloquent\Factories\Factory<\App\Models\Outfit>
 */
class OutfitFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => \App\Models\User::factory(),
            'image_path' => 'storage/outfits/test-image.jpg',
            'occasion' => $this->faker->randomElement(['casual', 'formal', 'work', 'party', 'sport']),
            'is_favorite' => $this->faker->boolean(30), // 30% chance of being favorite
            'insights' => json_encode([
                'colors' => ['blue', 'white'],
                'style' => 'casual',
                'season' => 'summer'
            ]),
            'suggestions' => json_encode([
                'accessories' => ['Add a belt', 'Consider sunglasses'],
                'styling' => ['Roll up sleeves', 'Tuck in shirt']
            ])
        ];
    }
}

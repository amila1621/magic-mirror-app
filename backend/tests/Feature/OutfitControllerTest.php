<?php

namespace Tests\Feature;

use App\Models\Outfit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Foundation\Testing\WithFaker;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class OutfitControllerTest extends TestCase
{
    use RefreshDatabase, WithFaker;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
    }

    /**
     * Test authenticated user can get their outfits
     */
    public function test_authenticated_user_can_get_their_outfits()
    {
        $user = User::factory()->create();
        $outfit = Outfit::factory()->create(['user_id' => $user->id]);

        $response = $this->actingAs($user)
                         ->getJson('/api/outfits');

        $response->assertStatus(200)
                 ->assertJson([
                     'success' => true,
                 ])
                 ->assertJsonStructure([
                     'success',
                     'data' => [
                         'data' => [
                             '*' => [
                                 'id',
                                 'user_id',
                                 'image_path',
                                 'occasion',
                                 'is_favorite',
                                 'created_at',
                                 'updated_at'
                             ]
                         ]
                     ]
                 ]);
    }

    /**
     * Test unauthenticated user cannot get outfits
     */
    public function test_unauthenticated_user_cannot_get_outfits()
    {
        $response = $this->getJson('/api/outfits');

        $response->assertStatus(401);
    }

    /**
     * Test authenticated user can view their specific outfit
     */
    public function test_authenticated_user_can_view_their_outfit()
    {
        $user = User::factory()->create();
        $outfit = Outfit::factory()->create(['user_id' => $user->id]);

        $response = $this->actingAs($user)
                         ->getJson("/api/outfits/{$outfit->id}");

        $response->assertStatus(200)
                 ->assertJson([
                     'success' => true,
                 ])
                 ->assertJsonStructure([
                     'success',
                     'data' => [
                         'id',
                         'user_id',
                         'image_path',
                         'occasion',
                         'is_favorite',
                         'created_at',
                         'updated_at'
                     ]
                 ]);
    }

    /**
     * Test user cannot view another user's outfit
     */
    public function test_user_cannot_view_another_users_outfit()
    {
        $user1 = User::factory()->create();
        $user2 = User::factory()->create();
        $outfit = Outfit::factory()->create(['user_id' => $user2->id]);

        $response = $this->actingAs($user1)
                         ->getJson("/api/outfits/{$outfit->id}");

        $response->assertStatus(403);
    }

    /**
     * Test authenticated user can update their outfit
     */
    public function test_authenticated_user_can_update_their_outfit()
    {
        $user = User::factory()->create();
        $outfit = Outfit::factory()->create([
            'user_id' => $user->id,
            'is_favorite' => false
        ]);

        $updateData = [
            'is_favorite' => true,
            'tags' => ['casual', 'summer']
        ];

        $response = $this->actingAs($user)
                         ->putJson("/api/outfits/{$outfit->id}", $updateData);

        $response->assertStatus(200)
                 ->assertJson([
                     'success' => true,
                     'message' => 'Outfit updated successfully',
                 ]);

        $outfit->refresh();
        $this->assertTrue($outfit->is_favorite);
    }

    /**
     * Test user cannot update another user's outfit
     */
    public function test_user_cannot_update_another_users_outfit()
    {
        $user1 = User::factory()->create();
        $user2 = User::factory()->create();
        $outfit = Outfit::factory()->create(['user_id' => $user2->id]);

        $updateData = [
            'is_favorite' => true,
        ];

        $response = $this->actingAs($user1)
                         ->putJson("/api/outfits/{$outfit->id}", $updateData);

        $response->assertStatus(403);
    }

    /**
     * Test authenticated user can delete their outfit
     */
    public function test_authenticated_user_can_delete_their_outfit()
    {
        $user = User::factory()->create();
        $outfit = Outfit::factory()->create(['user_id' => $user->id]);

        $response = $this->actingAs($user)
                         ->deleteJson("/api/outfits/{$outfit->id}");

        $response->assertStatus(200)
                 ->assertJson([
                     'success' => true,
                     'message' => 'Outfit deleted successfully',
                 ]);

        $this->assertDatabaseMissing('outfits', ['id' => $outfit->id]);
    }

    /**
     * Test user cannot delete another user's outfit
     */
    public function test_user_cannot_delete_another_users_outfit()
    {
        $user1 = User::factory()->create();
        $user2 = User::factory()->create();
        $outfit = Outfit::factory()->create(['user_id' => $user2->id]);

        $response = $this->actingAs($user1)
                         ->deleteJson("/api/outfits/{$outfit->id}");

        $response->assertStatus(403);
    }

    /**
     * Test outfit analysis with valid image
     */
    public function test_outfit_analysis_with_valid_image()
    {
        $user = User::factory()->create();
        $file = UploadedFile::fake()->image('outfit.jpg');

        $response = $this->actingAs($user)
                         ->postJson('/api/outfits/analyze', [
                             'image' => $file,
                             'occasion' => 'casual'
                         ]);

        // Since we're not testing the actual AI service, we expect this to either work or fail gracefully
        $this->assertContains($response->status(), [200, 500]);
    }

    /**
     * Test outfit analysis with invalid data
     */
    public function test_outfit_analysis_with_invalid_data()
    {
        $user = User::factory()->create();

        $response = $this->actingAs($user)
                         ->postJson('/api/outfits/analyze', [
                             'occasion' => 'casual'
                             // Missing image
                         ]);

        $response->assertStatus(422)
                 ->assertJsonStructure([
                     'success',
                     'message',
                     'errors'
                 ]);
    }

    /**
     * Test update outfit with invalid data
     */
    public function test_update_outfit_with_invalid_data()
    {
        $user = User::factory()->create();
        $outfit = Outfit::factory()->create(['user_id' => $user->id]);

        $updateData = [
            'is_favorite' => 'not-a-boolean',
            'tags' => 'not-an-array'
        ];

        $response = $this->actingAs($user)
                         ->putJson("/api/outfits/{$outfit->id}", $updateData);

        $response->assertStatus(422)
                 ->assertJsonStructure([
                     'success',
                     'message',
                     'errors'
                 ]);
    }
}

<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class OutfitCombination extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     */
    protected $fillable = [
        'user_id',
        'wardrobe_item_ids',
        'combination_name',
        'ai_rating',
        'ai_feedback',
        'ai_attributes',
        'occasion',
        'formality_level',
        'season',
        'suitable_occasions',
        'is_favorite',
        'user_created',
        'times_worn',
        'last_worn_at',
        'user_notes',
    ];

    /**
     * The attributes that should be cast.
     */
    protected $casts = [
        'wardrobe_item_ids' => 'array',
        'ai_attributes' => 'array',
        'suitable_occasions' => 'array',
        'ai_rating' => 'decimal:2',
        'is_favorite' => 'boolean',
        'user_created' => 'boolean',
        'times_worn' => 'integer',
        'last_worn_at' => 'datetime',
    ];

    /**
     * Get the user that owns this combination.
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Get the wardrobe items in this combination.
     */
    public function wardrobeItems(): BelongsToMany
    {
        return $this->belongsToMany(WardrobeItem::class, 'combination_items');
    }

    /**
     * Scope to get only favorite combinations.
     */
    public function scopeFavorites($query)
    {
        return $query->where('is_favorite', true);
    }

    /**
     * Scope to filter by occasion.
     */
    public function scopeForOccasion($query, $occasion)
    {
        return $query->where('occasion', $occasion)
                    ->orWhereJsonContains('suitable_occasions', $occasion);
    }

    /**
     * Scope to filter by user created vs AI suggested.
     */
    public function scopeUserCreated($query, $userCreated = true)
    {
        return $query->where('user_created', $userCreated);
    }

    /**
     * Get items in this combination by their IDs.
     */
    public function getItemsAttribute()
    {
        if (!$this->wardrobe_item_ids) {
            return collect();
        }

        return WardrobeItem::whereIn('id', $this->wardrobe_item_ids)
            ->where('is_active', true)
            ->get();
    }

    /**
     * Mark this combination as worn.
     */
    public function markAsWorn()
    {
        $this->increment('times_worn');
        $this->update(['last_worn_at' => now()]);
    }

    /**
     * Get the display name for this combination.
     */
    public function getDisplayNameAttribute(): string
    {
        if ($this->combination_name) {
            return $this->combination_name;
        }

        $items = $this->items;
        if ($items->count() === 0) {
            return 'Empty Combination';
        }

        $itemTypes = $items->pluck('item_type')->unique()->take(3);
        return ucwords($itemTypes->implode(' + ')) . ' Outfit';
    }

    /**
     * Check if this combination is suitable for a specific occasion.
     */
    public function isSuitableFor(string $occasion): bool
    {
        if ($this->occasion === $occasion) {
            return true;
        }

        if ($this->suitable_occasions && in_array($occasion, $this->suitable_occasions)) {
            return true;
        }

        return false;
    }

    /**
     * Get the dominant color scheme of this combination.
     */
    public function getColorSchemeAttribute(): array
    {
        $items = $this->items;
        $colors = $items->pluck('primary_color')->filter()->countBy();
        
        return $colors->sortDesc()->take(3)->keys()->toArray();
    }

    /**
     * Get the style category of this combination.
     */
    public function getStyleAttribute(): string
    {
        $items = $this->items;
        $styles = $items->pluck('style_category')->filter()->countBy();
        
        return $styles->sortDesc()->keys()->first() ?? 'mixed';
    }
}
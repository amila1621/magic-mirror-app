<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class WardrobeItem extends Model
{
    use HasFactory;

    /**
     * The attributes that are mass assignable.
     */
    protected $fillable = [
        'user_id',
        'outfit_id',
        'item_type',
        'item_category',
        'brand',
        'primary_color',
        'primary_color_hex',
        'secondary_colors',
        'style_category',
        'pattern',
        'material',
        'fit_style',
        'suitable_occasions',
        'formality_level',
        'season',
        'ai_attributes',
        'image_hash',
        'embedding_id',
        'is_favorite',
        'is_active',
        'user_notes',
    ];

    /**
     * The attributes that should be cast.
     */
    protected $casts = [
        'secondary_colors' => 'array',
        'suitable_occasions' => 'array',
        'ai_attributes' => 'array',
        'is_favorite' => 'boolean',
        'is_active' => 'boolean',
    ];

    /**
     * Get the user that owns the wardrobe item.
     */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /**
     * Get the outfit analysis this item was extracted from.
     */
    public function outfit(): BelongsTo
    {
        return $this->belongsTo(Outfit::class);
    }

    /**
     * The combinations that include this item.
     */
    public function combinations(): BelongsToMany
    {
        return $this->belongsToMany(OutfitCombination::class, 'combination_items');
    }

    /**
     * Scope to get only active items.
     */
    public function scopeActive($query)
    {
        return $query->where('is_active', true);
    }

    /**
     * Scope to filter by item type.
     */
    public function scopeOfType($query, $type)
    {
        return $query->where('item_type', $type);
    }

    /**
     * Scope to filter by color.
     */
    public function scopeWithColor($query, $color)
    {
        return $query->where('primary_color', 'like', "%{$color}%");
    }

    /**
     * Scope to filter by style category.
     */
    public function scopeOfStyle($query, $style)
    {
        return $query->where('style_category', $style);
    }

    /**
     * Scope to filter by occasion.
     */
    public function scopeForOccasion($query, $occasion)
    {
        return $query->whereJsonContains('suitable_occasions', $occasion);
    }

    /**
     * Get similar items in user's wardrobe.
     */
    public function getSimilarItems($limit = 5)
    {
        return static::where('user_id', $this->user_id)
            ->where('id', '!=', $this->id)
            ->where('is_active', true)
            ->where(function($query) {
                // Similar by type
                $query->where('item_type', $this->item_type)
                    // Or similar by color
                    ->orWhere('primary_color', $this->primary_color)
                    // Or similar by style
                    ->orWhere('style_category', $this->style_category);
            })
            ->limit($limit)
            ->get();
    }

    /**
     * Get items that would match well with this item.
     */
    public function getMatchingItems($limit = 10)
    {
        $matchingTypes = $this->getMatchingTypes();
        
        return static::where('user_id', $this->user_id)
            ->where('id', '!=', $this->id)
            ->where('is_active', true)
            ->whereIn('item_type', $matchingTypes)
            ->limit($limit)
            ->get();
    }

    /**
     * Get clothing types that typically match with this item type.
     */
    private function getMatchingTypes(): array
    {
        $matches = [
            'shirt' => ['pants', 'jeans', 'skirt', 'jacket', 'blazer'],
            'pants' => ['shirt', 't-shirt', 'blouse', 'sweater', 'jacket'],
            'jeans' => ['shirt', 't-shirt', 'blouse', 'sweater', 'jacket'],
            't-shirt' => ['pants', 'jeans', 'skirt', 'jacket', 'cardigan'],
            'dress' => ['jacket', 'blazer', 'cardigan', 'shoes', 'accessories'],
            'skirt' => ['shirt', 'blouse', 't-shirt', 'sweater', 'jacket'],
            'jacket' => ['shirt', 'pants', 'jeans', 't-shirt', 'dress'],
            'blazer' => ['shirt', 'pants', 'jeans', 'dress', 'skirt'],
            'shoes' => [], // Shoes match with everything
            'accessories' => [], // Accessories match with everything
        ];

        return $matches[$this->item_type] ?? [];
    }

    /**
     * Generate a descriptive name for this item.
     */
    public function getDisplayNameAttribute(): string
    {
        $parts = array_filter([
            $this->primary_color,
            $this->pattern !== 'solid' ? $this->pattern : null,
            $this->material,
            $this->item_type,
        ]);

        return ucwords(implode(' ', $parts));
    }

    /**
     * Check if this item is suitable for a specific occasion.
     */
    public function isSuitableFor(string $occasion): bool
    {
        if (!$this->suitable_occasions) {
            return false;
        }

        return in_array($occasion, $this->suitable_occasions);
    }
}
<?php

namespace App\Services;

use App\Models\WardrobeItem;
use App\Models\User;
use App\Models\Outfit;
use Illuminate\Support\Facades\Log;

class WardrobeService
{
    /**
     * Extract and save wardrobe items from AI analysis.
     */
    public function saveWardrobeItemsFromAnalysis(User $user, Outfit $outfit, array $analysis)
    {
        try {
            Log::info('WardrobeService called', [
                'outfit_id' => $outfit->id, 
                'user_id' => $user->id,
                'analysis_keys' => array_keys($analysis)
            ]);
            
            if (!isset($analysis['wardrobe_items']) || !is_array($analysis['wardrobe_items'])) {
                Log::warning('No wardrobe items data found in analysis', [
                    'outfit_id' => $outfit->id,
                    'available_keys' => array_keys($analysis)
                ]);
                return [];
            }

            $savedItems = [];

            foreach ($analysis['wardrobe_items'] as $itemData) {
                if (!$this->isValidItemData($itemData)) {
                    continue;
                }

                $wardrobeItem = WardrobeItem::create([
                    'user_id' => $user->id,
                    'outfit_id' => $outfit->id,
                    'item_type' => $itemData['item_type'] ?? 'unknown',
                    'item_category' => $this->determineCategory($itemData['item_type'] ?? ''),
                    'brand' => $itemData['brand'] ?? null,
                    'primary_color' => $itemData['primary_color'] ?? 'unknown',
                    'primary_color_hex' => $itemData['primary_color_hex'] ?? null,
                    'secondary_colors' => $itemData['secondary_colors'] ?? [],
                    'style_category' => $itemData['style_category'] ?? null,
                    'pattern' => $itemData['pattern'] ?? 'solid',
                    'material' => $itemData['material'] ?? null,
                    'fit_style' => $itemData['fit_style'] ?? null,
                    'suitable_occasions' => $itemData['suitable_occasions'] ?? [],
                    'formality_level' => $itemData['formality_level'] ?? null,
                    'season' => $itemData['season'] ?? 'all-season',
                    'ai_attributes' => $itemData['ai_attributes'] ?? [],
                    'is_active' => true,
                ]);

                $savedItems[] = $wardrobeItem;
            }

            Log::info('Wardrobe items saved successfully', [
                'outfit_id' => $outfit->id,
                'user_id' => $user->id,
                'items_count' => count($savedItems)
            ]);

            return $savedItems;

        } catch (\Exception $e) {
            Log::error('Error saving wardrobe items', [
                'error' => $e->getMessage(),
                'outfit_id' => $outfit->id,
                'user_id' => $user->id,
                'trace' => $e->getTraceAsString()
            ]);

            return [];
        }
    }

    /**
     * Validate item data structure.
     */
    private function isValidItemData(array $itemData): bool
    {
        return isset($itemData['item_type']) && 
               isset($itemData['primary_color']) &&
               !empty($itemData['item_type']) &&
               !empty($itemData['primary_color']);
    }

    /**
     * Determine category based on item type.
     */
    private function determineCategory(string $itemType): string
    {
        $categories = [
            'tops' => ['shirt', 't-shirt', 'blouse', 'sweater', 'tank-top', 'crop-top', 'hoodie'],
            'bottoms' => ['pants', 'jeans', 'skirt', 'shorts', 'leggings', 'trousers'],
            'outerwear' => ['jacket', 'blazer', 'coat', 'cardigan', 'vest'],
            'footwear' => ['shoes', 'boots', 'sneakers', 'sandals', 'heels', 'flats'],
            'accessories' => ['belt', 'bag', 'hat', 'scarf', 'jewelry', 'watch'],
            'dresses' => ['dress', 'jumpsuit', 'romper'],
        ];

        foreach ($categories as $category => $types) {
            if (in_array(strtolower($itemType), $types)) {
                return $category;
            }
        }

        return 'other';
    }

    /**
     * Find similar items in user's wardrobe for outfit suggestions.
     */
    public function findSimilarItems(WardrobeItem $item, int $limit = 5): array
    {
        $similarItems = WardrobeItem::where('user_id', $item->user_id)
            ->where('id', '!=', $item->id)
            ->where('is_active', true)
            ->where(function($query) use ($item) {
                $query->where('item_type', $item->item_type)
                      ->orWhere('primary_color', $item->primary_color)
                      ->orWhere('style_category', $item->style_category);
            })
            ->limit($limit)
            ->get();

        return $similarItems->map(function($similarItem) use ($item) {
            return [
                'item' => $similarItem,
                'similarity_score' => $this->calculateSimilarityScore($item, $similarItem),
                'similarity_reasons' => $this->getSimilarityReasons($item, $similarItem)
            ];
        })->sortByDesc('similarity_score')->values()->toArray();
    }

    /**
     * Calculate similarity score between two items.
     */
    private function calculateSimilarityScore(WardrobeItem $item1, WardrobeItem $item2): float
    {
        $score = 0.0;

        if ($item1->item_type === $item2->item_type) $score += 0.4;
        if ($item1->primary_color === $item2->primary_color) $score += 0.3;
        if ($item1->style_category === $item2->style_category) $score += 0.2;
        if ($item1->formality_level === $item2->formality_level) $score += 0.1;

        return $score;
    }

    /**
     * Get reasons why two items are similar.
     */
    private function getSimilarityReasons(WardrobeItem $item1, WardrobeItem $item2): array
    {
        $reasons = [];

        if ($item1->item_type === $item2->item_type) {
            $reasons[] = "Both are {$item1->item_type}";
        }
        if ($item1->primary_color === $item2->primary_color) {
            $reasons[] = "Same {$item1->primary_color} color";
        }
        if ($item1->style_category === $item2->style_category) {
            $reasons[] = "Both are {$item1->style_category} style";
        }
        if ($item1->formality_level === $item2->formality_level) {
            $reasons[] = "Same formality level";
        }

        return $reasons;
    }

    /**
     * Generate outfit combinations from user's wardrobe.
     */
    public function generateOutfitCombinations(User $user, array $filters = [], int $limit = 10): array
    {
        $query = WardrobeItem::where('user_id', $user->id)
            ->where('is_active', true);

        if (isset($filters['occasion'])) {
            $query->whereJsonContains('suitable_occasions', $filters['occasion']);
        }

        if (isset($filters['style'])) {
            $query->where('style_category', $filters['style']);
        }

        if (isset($filters['season'])) {
            $query->where('season', $filters['season']);
        }

        $items = $query->get()->groupBy('item_category');

        $combinations = [];
        $count = 0;

        $tops = $items->get('tops', collect());
        $bottoms = $items->get('bottoms', collect());
        $outerwear = $items->get('outerwear', collect());

        foreach ($tops as $top) {
            foreach ($bottoms as $bottom) {
                if ($count >= $limit) break 2;

                $combination = [$top, $bottom];
                $confidence = $this->calculateOutfitConfidence($combination);

                if ($confidence >= 0.6) {
                    $outfit = [
                        'items' => $combination,
                        'confidence' => $confidence,
                        'style' => $this->determineOutfitStyle($combination),
                        'occasions' => $this->getCommonOccasions($combination),
                        'suggestion_reason' => $this->getOutfitReason($combination)
                    ];

                    foreach ($outerwear as $outer) {
                        if ($this->isCompatibleOuterwear($combination, $outer)) {
                            $extendedOutfit = $outfit;
                            $extendedOutfit['items'][] = $outer;
                            $extendedOutfit['confidence'] += 0.1;
                            $combinations[] = $extendedOutfit;
                            $count++;
                            if ($count >= $limit) break 3;
                        }
                    }

                    $combinations[] = $outfit;
                    $count++;
                }
            }
        }

        return array_slice($combinations, 0, $limit);
    }

    /**
     * Calculate confidence score for outfit combination.
     */
    private function calculateOutfitConfidence(array $items): float
    {
        if (count($items) < 2) return 0.5;

        $confidence = 0.6;

        $styles = array_unique(array_column($items, 'style_category'));
        if (count($styles) === 1) $confidence += 0.2;

        $formalities = array_unique(array_column($items, 'formality_level'));
        if (count($formalities) === 1) $confidence += 0.2;

        return min(1.0, $confidence);
    }

    /**
     * Determine outfit style based on items.
     */
    private function determineOutfitStyle(array $items): string
    {
        $styles = array_column($items, 'style_category');
        $styleCounts = array_count_values(array_filter($styles));
        
        if (empty($styleCounts)) return 'mixed';
        
        return array_key_first(array_slice($styleCounts, 0, 1, true));
    }

    /**
     * Get common occasions for outfit items.
     */
    private function getCommonOccasions(array $items): array
    {
        $allOccasions = [];
        
        foreach ($items as $item) {
            if ($item->suitable_occasions) {
                $allOccasions = array_merge($allOccasions, $item->suitable_occasions);
            }
        }

        $occasionCounts = array_count_values($allOccasions);
        arsort($occasionCounts);

        return array_keys(array_slice($occasionCounts, 0, 3, true));
    }

    /**
     * Get reason why outfit works well.
     */
    private function getOutfitReason(array $items): string
    {
        $reasons = [];

        $colors = array_unique(array_column($items, 'primary_color'));
        if (count($colors) === 1) {
            $reasons[] = "monochromatic {$colors[0]} look";
        } elseif (count($colors) === 2) {
            $reasons[] = "complementary color combination";
        }

        $styles = array_unique(array_column($items, 'style_category'));
        if (count($styles) === 1 && $styles[0]) {
            $reasons[] = "cohesive {$styles[0]} style";
        }

        return implode(', ', $reasons) ?: 'well-balanced outfit';
    }

    /**
     * Check if outerwear is compatible with base outfit.
     */
    private function isCompatibleOuterwear(array $baseItems, WardrobeItem $outerwear): bool
    {
        foreach ($baseItems as $item) {
            if ($item->style_category === $outerwear->style_category ||
                $item->formality_level === $outerwear->formality_level) {
                return true;
            }
        }

        return false;
    }

    /**
     * Check for duplicate items to avoid adding the same item twice.
     */
    public function isDuplicateItem(User $user, array $itemData): bool
    {
        return WardrobeItem::where('user_id', $user->id)
            ->where('item_type', $itemData['item_type'])
            ->where('primary_color', $itemData['primary_color'])
            ->where('style_category', $itemData['style_category'] ?? null)
            ->where('is_active', true)
            ->exists();
    }

    /**
     * Get wardrobe analytics for user.
     */
    public function getWardrobeAnalytics(User $user): array
    {
        $items = WardrobeItem::where('user_id', $user->id)
            ->where('is_active', true)
            ->get();

        return [
            'total_items' => $items->count(),
            'by_category' => $items->groupBy('item_category')->map->count(),
            'by_color' => $items->groupBy('primary_color')->map->count(),
            'by_style' => $items->groupBy('style_category')->map->count(),
            'favorites' => $items->where('is_favorite', true)->count(),
            'recently_added' => $items->where('created_at', '>=', now()->subDays(30))->count(),
            'most_common_color' => $items->groupBy('primary_color')->sortByDesc->count()->keys()->first(),
            'most_common_style' => $items->groupBy('style_category')->sortByDesc->count()->keys()->first(),
        ];
    }
}
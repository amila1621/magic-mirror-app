<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Models\WardrobeItem;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\Log;

class WardrobeController extends Controller
{
    /**
     * Get user's wardrobe items with optional filtering.
     */
    public function index(Request $request)
    {
        try {
            $user = $request->user();
            $perPage = $request->query('per_page', 20);
            
            $query = WardrobeItem::where('user_id', $user->id)
                ->where('is_active', true)
                ->with('outfit');
            
            // Apply filters
            if ($request->has('type')) {
                $query->where('item_type', $request->type);
            }
            
            if ($request->has('color')) {
                $query->where('primary_color', 'like', '%' . $request->color . '%');
            }
            
            if ($request->has('style')) {
                $query->where('style_category', $request->style);
            }
            
            if ($request->has('occasion')) {
                $query->whereJsonContains('suitable_occasions', $request->occasion);
            }
            
            if ($request->has('category')) {
                $query->where('item_category', $request->category);
            }
            
            if ($request->has('favorites') && $request->favorites == 'true') {
                $query->where('is_favorite', true);
            }
            
            // Sort options
            $sortBy = $request->query('sort_by', 'created_at');
            $sortOrder = $request->query('sort_order', 'desc');
            
            if (in_array($sortBy, ['created_at', 'item_type', 'primary_color', 'style_category'])) {
                $query->orderBy($sortBy, $sortOrder);
            }
            
            $items = $query->paginate($perPage);
            
            return response()->json([
                'success' => true,
                'data' => $items,
                'summary' => [
                    'total_items' => $user->wardrobeItems()->active()->count(),
                    'by_category' => $this->getItemSummary($user->id),
                ]
            ]);
            
        } catch (\Exception $e) {
            Log::error('Wardrobe index error: ' . $e->getMessage(), [
                'user_id' => $request->user()?->id,
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Error retrieving wardrobe items'
            ], 500);
        }
    }
    
    /**
     * Get a specific wardrobe item.
     */
    public function show(Request $request, $id)
    {
        try {
            $user = $request->user();
            
            $item = WardrobeItem::where('user_id', $user->id)
                ->where('id', $id)
                ->where('is_active', true)
                ->with('outfit')
                ->first();
            
            if (!$item) {
                return response()->json([
                    'success' => false,
                    'message' => 'Wardrobe item not found'
                ], 404);
            }
            
            // Get matching items for outfit suggestions
            $matchingItems = $item->getMatchingItems(8);
            $similarItems = $item->getSimilarItems(5);
            
            return response()->json([
                'success' => true,
                'data' => [
                    'item' => $item,
                    'matching_items' => $matchingItems,
                    'similar_items' => $similarItems,
                ]
            ]);
            
        } catch (\Exception $e) {
            Log::error('Wardrobe show error: ' . $e->getMessage(), [
                'item_id' => $id,
                'user_id' => $request->user()?->id,
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Error retrieving wardrobe item'
            ], 500);
        }
    }
    
    /**
     * Update a wardrobe item.
     */
    public function update(Request $request, $id)
    {
        try {
            $validator = Validator::make($request->all(), [
                'is_favorite' => 'boolean',
                'user_notes' => 'nullable|string|max:1000',
                'item_type' => 'nullable|string|max:50',
                'primary_color' => 'nullable|string|max:50',
                'style_category' => 'nullable|string|max:50',
                'suitable_occasions' => 'nullable|array',
                'formality_level' => 'nullable|string|max:50',
                'season' => 'nullable|string|max:50',
            ]);
            
            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation error',
                    'errors' => $validator->errors()
                ], 422);
            }
            
            $user = $request->user();
            
            $item = WardrobeItem::where('user_id', $user->id)
                ->where('id', $id)
                ->where('is_active', true)
                ->first();
            
            if (!$item) {
                return response()->json([
                    'success' => false,
                    'message' => 'Wardrobe item not found'
                ], 404);
            }
            
            $item->update($request->only([
                'is_favorite', 'user_notes', 'item_type', 'primary_color',
                'style_category', 'suitable_occasions', 'formality_level', 'season'
            ]));
            
            return response()->json([
                'success' => true,
                'data' => $item->fresh(),
                'message' => 'Wardrobe item updated successfully'
            ]);
            
        } catch (\Exception $e) {
            Log::error('Wardrobe update error: ' . $e->getMessage(), [
                'item_id' => $id,
                'user_id' => $request->user()?->id,
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Error updating wardrobe item'
            ], 500);
        }
    }
    
    /**
     * Soft delete a wardrobe item.
     */
    public function destroy(Request $request, $id)
    {
        try {
            $user = $request->user();
            
            $item = WardrobeItem::where('user_id', $user->id)
                ->where('id', $id)
                ->where('is_active', true)
                ->first();
            
            if (!$item) {
                return response()->json([
                    'success' => false,
                    'message' => 'Wardrobe item not found'
                ], 404);
            }
            
            $item->update(['is_active' => false]);
            
            return response()->json([
                'success' => true,
                'message' => 'Wardrobe item removed from wardrobe'
            ]);
            
        } catch (\Exception $e) {
            Log::error('Wardrobe delete error: ' . $e->getMessage(), [
                'item_id' => $id,
                'user_id' => $request->user()?->id,
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Error removing wardrobe item'
            ], 500);
        }
    }
    
    /**
     * Get outfit suggestions based on a specific item or occasion.
     */
    public function getOutfitSuggestions(Request $request)
    {
        try {
            $validator = Validator::make($request->all(), [
                'item_id' => 'nullable|exists:wardrobe_items,id',
                'occasion' => 'nullable|string|max:50',
                'style' => 'nullable|string|max:50',
                'limit' => 'nullable|integer|min:1|max:20'
            ]);
            
            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation error',
                    'errors' => $validator->errors()
                ], 422);
            }
            
            $user = $request->user();
            $limit = $request->query('limit', 10);
            
            // If specific item is provided, find matches for it
            if ($request->has('item_id')) {
                $item = WardrobeItem::where('user_id', $user->id)
                    ->where('id', $request->item_id)
                    ->where('is_active', true)
                    ->first();
                
                if (!$item) {
                    return response()->json([
                        'success' => false,
                        'message' => 'Wardrobe item not found'
                    ], 404);
                }
                
                $suggestions = $this->getItemMatchingSuggestions($item, $limit);
                
                return response()->json([
                    'success' => true,
                    'data' => [
                        'base_item' => $item,
                        'suggestions' => $suggestions
                    ]
                ]);
            }
            
            // Otherwise, provide general outfit suggestions
            $suggestions = $this->getGeneralOutfitSuggestions($user, $request, $limit);
            
            return response()->json([
                'success' => true,
                'data' => [
                    'suggestions' => $suggestions,
                    'filters' => [
                        'occasion' => $request->occasion,
                        'style' => $request->style
                    ]
                ]
            ]);
            
        } catch (\Exception $e) {
            Log::error('Wardrobe suggestions error: ' . $e->getMessage(), [
                'user_id' => $request->user()?->id,
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Error generating outfit suggestions'
            ], 500);
        }
    }
    
    /**
     * Get wardrobe statistics and summary.
     */
    public function getStats(Request $request)
    {
        try {
            $user = $request->user();
            
            $stats = [
                'total_items' => $user->wardrobeItems()->active()->count(),
                'by_category' => $this->getItemSummary($user->id),
                'recent_additions' => $user->wardrobeItems()
                    ->active()
                    ->orderBy('created_at', 'desc')
                    ->limit(5)
                    ->get(),
                'favorite_items' => $user->wardrobeItems()
                    ->active()
                    ->where('is_favorite', true)
                    ->count(),
                'colors' => $this->getColorDistribution($user->id),
                'styles' => $this->getStyleDistribution($user->id),
            ];
            
            return response()->json([
                'success' => true,
                'data' => $stats
            ]);
            
        } catch (\Exception $e) {
            Log::error('Wardrobe stats error: ' . $e->getMessage(), [
                'user_id' => $request->user()?->id,
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Error retrieving wardrobe statistics'
            ], 500);
        }
    }
    
    /**
     * Get items summary by category.
     */
    private function getItemSummary($userId)
    {
        return WardrobeItem::where('user_id', $userId)
            ->where('is_active', true)
            ->selectRaw('item_category, COUNT(*) as count')
            ->groupBy('item_category')
            ->pluck('count', 'item_category')
            ->toArray();
    }
    
    /**
     * Get color distribution in wardrobe.
     */
    private function getColorDistribution($userId)
    {
        return WardrobeItem::where('user_id', $userId)
            ->where('is_active', true)
            ->selectRaw('primary_color, COUNT(*) as count')
            ->groupBy('primary_color')
            ->orderBy('count', 'desc')
            ->limit(10)
            ->pluck('count', 'primary_color')
            ->toArray();
    }
    
    /**
     * Get style distribution in wardrobe.
     */
    private function getStyleDistribution($userId)
    {
        return WardrobeItem::where('user_id', $userId)
            ->where('is_active', true)
            ->selectRaw('style_category, COUNT(*) as count')
            ->groupBy('style_category')
            ->orderBy('count', 'desc')
            ->pluck('count', 'style_category')
            ->toArray();
    }
    
    /**
     * Get matching suggestions for a specific item.
     */
    private function getItemMatchingSuggestions($item, $limit)
    {
        $matchingItems = $item->getMatchingItems($limit);
        
        $suggestions = [];
        foreach ($matchingItems as $match) {
            $suggestions[] = [
                'suggestion_type' => 'item_pairing',
                'base_item' => $item,
                'suggested_item' => $match,
                'reason' => $this->getMatchingReason($item, $match),
                'confidence' => $this->calculateMatchingConfidence($item, $match)
            ];
        }
        
        return $suggestions;
    }
    
    /**
     * Get general outfit suggestions based on filters.
     */
    private function getGeneralOutfitSuggestions($user, $request, $limit)
    {
        $query = WardrobeItem::where('user_id', $user->id)
            ->where('is_active', true);
        
        if ($request->has('occasion')) {
            $query->whereJsonContains('suitable_occasions', $request->occasion);
        }
        
        if ($request->has('style')) {
            $query->where('style_category', $request->style);
        }
        
        $items = $query->get();
        
        // Group items by type for outfit creation
        $itemsByType = $items->groupBy('item_type');
        
        $suggestions = [];
        $count = 0;
        
        // Generate outfit combinations
        foreach ($itemsByType->get('shirt', collect()) as $top) {
            foreach ($itemsByType->get('pants', collect()) as $bottom) {
                if ($count >= $limit) break 2;
                
                $suggestions[] = [
                    'suggestion_type' => 'complete_outfit',
                    'items' => [$top, $bottom],
                    'occasion' => $request->occasion ?? 'general',
                    'confidence' => $this->calculateOutfitConfidence([$top, $bottom])
                ];
                $count++;
            }
        }
        
        return $suggestions;
    }
    
    /**
     * Get reason why two items match well.
     */
    private function getMatchingReason($item1, $item2)
    {
        $reasons = [];
        
        if ($item1->primary_color === $item2->primary_color) {
            $reasons[] = "matching {$item1->primary_color} color";
        }
        
        if ($item1->style_category === $item2->style_category) {
            $reasons[] = "same {$item1->style_category} style";
        }
        
        if ($item1->formality_level === $item2->formality_level) {
            $reasons[] = "appropriate for {$item1->formality_level} occasions";
        }
        
        return implode(', ', $reasons) ?: 'complementary styling';
    }
    
    /**
     * Calculate confidence score for item matching.
     */
    private function calculateMatchingConfidence($item1, $item2)
    {
        $confidence = 0.5; // Base confidence
        
        // Color compatibility
        if ($this->colorsMatch($item1->primary_color, $item2->primary_color)) {
            $confidence += 0.2;
        }
        
        // Style compatibility
        if ($item1->style_category === $item2->style_category) {
            $confidence += 0.2;
        }
        
        // Formality level match
        if ($item1->formality_level === $item2->formality_level) {
            $confidence += 0.1;
        }
        
        return min(1.0, $confidence);
    }
    
    /**
     * Calculate confidence score for complete outfit.
     */
    private function calculateOutfitConfidence($items)
    {
        if (count($items) < 2) return 0.5;
        
        $confidence = 0.6; // Base for complete outfit
        
        // Check if all items have similar style
        $styles = array_unique(array_column($items, 'style_category'));
        if (count($styles) === 1) {
            $confidence += 0.2;
        }
        
        // Check formality consistency
        $formalities = array_unique(array_column($items, 'formality_level'));
        if (count($formalities) === 1) {
            $confidence += 0.2;
        }
        
        return min(1.0, $confidence);
    }
    
    /**
     * Check if two colors match well together.
     */
    private function colorsMatch($color1, $color2)
    {
        $neutrals = ['black', 'white', 'gray', 'grey', 'beige', 'navy'];
        
        // Same color always matches
        if (strtolower($color1) === strtolower($color2)) {
            return true;
        }
        
        // Neutrals go with everything
        if (in_array(strtolower($color1), $neutrals) || in_array(strtolower($color2), $neutrals)) {
            return true;
        }
        
        // Add more color theory rules here in the future
        return false;
    }
}
<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Models\Outfit;
use App\Models\Tag;
use App\Services\AIAnalysisService;
use App\Services\WardrobeService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\Log;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;

class OutfitController extends Controller
{
    use AuthorizesRequests;
    /**
     * The AI analysis service instance.
     *
     * @var \App\Services\AIAnalysisService
     */
    protected $aiAnalysisService;

    /**
     * The wardrobe service instance.
     *
     * @var \App\Services\WardrobeService
     */
    protected $wardrobeService;

    /**
     * Create a new controller instance.
     *
     * @param  \App\Services\AIAnalysisService  $aiAnalysisService
     * @param  \App\Services\WardrobeService  $wardrobeService
     * @return void
     */
    public function __construct(AIAnalysisService $aiAnalysisService = null, WardrobeService $wardrobeService = null)
    {
        $this->aiAnalysisService = $aiAnalysisService ?? app(AIAnalysisService::class);
        $this->wardrobeService = $wardrobeService ?? app(WardrobeService::class);
    }

    /**
     * Analyze a new outfit image.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function test()
    {
        return response()->json([
            'success' => true,
            'message' => 'OutfitController is accessible',
            'service' => $this->aiAnalysisService ? 'loaded' : 'null'
        ]);
    }

    public function analyzeBase64(Request $request)
    {
        try {
            $validator = Validator::make($request->all(), [
                'image_base64' => 'required|string',
                'occasion' => 'nullable|string|max:255',
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation error',
                    'errors' => $validator->errors()
                ], 422);
            }

            // Check if user has reached their daily analysis limit (for free tier)
            $user = $request->user();
            if ($user && $user->hasReachedDailyLimit()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Daily analysis limit reached for free tier. Please upgrade to premium for unlimited analyses.',
                ], 403);
            }

            // Decode base64 image
            $imageData = base64_decode($request->image_base64);
            if (!$imageData) {
                return response()->json([
                    'success' => false,
                    'message' => 'Invalid base64 image data'
                ], 400);
            }

            // Create temporary file for analysis
            $tempPath = tempnam(sys_get_temp_dir(), 'outfit_analysis_');
            file_put_contents($tempPath, $imageData);

            // Create a temporary uploaded file object for the AI service
            $tempFile = new \Illuminate\Http\Testing\File('temp_image.jpg', fopen($tempPath, 'r'));

            // Process and analyze the outfit image
            $analysisResult = $this->aiAnalysisService->analyzeOutfit($tempFile);
            
            // Clean up temporary file immediately for privacy
            unlink($tempPath);
            
            // Check if the analysis was successful
            if (!$analysisResult['success']) {
                return response()->json([
                    'success' => false,
                    'message' => $analysisResult['message'] ?? 'No outfit detected in the image',
                    'error' => $analysisResult['error'] ?? 'analysis_failed'
                ], 400);
            }
            
            // Increment the user's analysis count
            if ($user) {
                $user->incrementAnalysisCount();
            }

            // Create outfit record with stored image path
            $outfit = new Outfit();
            $outfit->user_id = $user ? $user->id : null;
            $outfit->image_path = $analysisResult['image_path']; // Store the image path from analysis service
            $outfit->occasion = $request->occasion;
            
            // Ensure proper JSON encoding of nested structures
            $outfit->insights = json_encode($analysisResult['insights']);
            $outfit->suggestions = json_encode($analysisResult['suggestions']);
            
            $outfit->save();

            // For the response, we need the decoded objects
            $insights = json_decode($outfit->insights);
            $suggestions = json_decode($outfit->suggestions);

            // Add tags based on analysis
            $this->addTagsFromAnalysis($outfit, [
                'insights' => $analysisResult['insights'],
                'suggestions' => $analysisResult['suggestions']
            ]);

            // Save wardrobe items from analysis if user is authenticated
            $wardrobeItems = [];
            if ($user) {
                $wardrobeItems = $this->wardrobeService->saveWardrobeItemsFromAnalysis(
                    $user, 
                    $outfit, 
                    $analysisResult
                );
            }

            return response()->json([
                'success' => true,
                'data' => [
                    'id' => $outfit->id,
                    'image_url' => null, // No server-side image URL for privacy
                    'created_at' => $outfit->created_at,
                    'is_favorite' => $outfit->is_favorite,
                    'title' => $outfit->title,
                    // Flatten the insights structure to make frontend access easier
                    'colors' => $insights->colors ?? null,
                    'style' => $insights->style ?? $insights->style_personality ?? null,
                    'fit' => $insights->fit ?? $insights->body_flattering ?? null,
                    'trends' => $insights->trends ?? [],
                    'overall_appeal' => $insights->overall_appeal ?? null,
                    'body_flattering' => $insights->body_flattering ?? null,
                    'occasion_appropriateness' => $insights->occasion_appropriateness ?? null,
                    'style_personality' => $insights->style_personality ?? null,
                    'suggestions' => $suggestions ?? [],
                    'occasion' => $outfit->occasion,
                    // Also keep the original nested structure for backward compatibility
                    'insights' => $insights,
                ]
            ]);

        } catch (\Exception $e) {
            Log::error('Base64 Outfit Analysis Error: ' . $e->getMessage(), [
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'user_id' => $request->user()?->id ?? 'unknown',
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'AI analysis service is currently unavailable. Please check your internet connection and try again.',
                'error' => 'service_unavailable',
                'details' => 'The outfit analysis service encountered an error'
            ], 500);
        }
    }

    public function analyze(Request $request)
    {
        try {
            $validator = Validator::make($request->all(), [
                'image' => 'required|image|mimes:jpeg,png,jpg|max:5120', // 5MB max
                'occasion' => 'nullable|string|max:255',
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation error',
                    'errors' => $validator->errors()
                ], 422);
            }

            // Check if user has reached their daily analysis limit (for free tier)
            $user = $request->user();
            if ($user && $user->hasReachedDailyLimit()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Daily analysis limit reached for free tier. Please upgrade to premium for unlimited analyses.',
                ], 403);
            }

            // Check if image file exists in request
            if (!$request->hasFile('image')) {
                return response()->json([
                    'success' => false,
                    'message' => 'No image file provided'
                ], 400);
            }

            // Check if image file is valid
            $image = $request->file('image');
            if (!$image->isValid()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Invalid image file'
                ], 400);
            }

            // Process and analyze the outfit image
            $analysisResult = $this->aiAnalysisService->analyzeOutfit($image);
            
            // Check if the analysis was successful
            if (!$analysisResult['success']) {
                // If the analysis indicated no outfit was detected or other error
                return response()->json([
                    'success' => false,
                    'message' => $analysisResult['message'] ?? 'No outfit detected in the image',
                    'error' => $analysisResult['error'] ?? 'analysis_failed'
                ], 400);
            }
            
            // Increment the user's analysis count
            if ($user) {
                $user->incrementAnalysisCount();
            }

            // Create outfit record - using manual instantiation to control JSON encoding
            $outfit = new Outfit();
            $outfit->user_id = $user ? $user->id : null;
            $outfit->image_path = $analysisResult['image_path'];
            $outfit->occasion = $request->occasion;
            
            // Ensure proper JSON encoding of nested structures
            $outfit->insights = json_encode($analysisResult['insights']);
            $outfit->suggestions = json_encode($analysisResult['suggestions']);
            
            $outfit->save();

            // For the response, we need the decoded objects
            $insights = json_decode($outfit->insights);
            $suggestions = json_decode($outfit->suggestions);

            // Add tags based on analysis
            $this->addTagsFromAnalysis($outfit, [
                'insights' => $analysisResult['insights'],
                'suggestions' => $analysisResult['suggestions']
            ]);

            // Save wardrobe items from analysis if user is authenticated
            $wardrobeItems = [];
            if ($user) {
                $wardrobeItems = $this->wardrobeService->saveWardrobeItemsFromAnalysis(
                    $user, 
                    $outfit, 
                    $analysisResult
                );
            }

            return response()->json([
                'success' => true,
                'data' => [
                    'id' => $outfit->id,
                    'image_url' => $outfit->image_url,
                    'created_at' => $outfit->created_at,
                    'is_favorite' => $outfit->is_favorite,
                    'title' => $outfit->title,
                    // Flatten the insights structure to make frontend access easier
                    'colors' => $insights->colors ?? null,
                    'style' => $insights->style ?? $insights->style_personality ?? null,
                    'fit' => $insights->fit ?? $insights->body_flattering ?? null,
                    'trends' => $insights->trends ?? [],
                    'overall_appeal' => $insights->overall_appeal ?? null,
                    'body_flattering' => $insights->body_flattering ?? null,
                    'occasion_appropriateness' => $insights->occasion_appropriateness ?? null,
                    'style_personality' => $insights->style_personality ?? null,
                    'suggestions' => $suggestions ?? [],
                    'occasion' => $outfit->occasion,
                    // Also keep the original nested structure for backward compatibility
                    'insights' => $insights,
                ]
            ]);

        } catch (\Exception $e) {
            Log::error('Outfit Analysis Error: ' . $e->getMessage(), [
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'user_id' => $request->user()?->id ?? 'unknown',
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'AI analysis service is currently unavailable. Please check your internet connection and try again.',
                'error' => 'service_unavailable',
                'details' => 'The outfit analysis service encountered an error'
            ], 500);
        }
    }

    /**
     * Get all outfits for the authenticated user.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function index(Request $request)
    {
        $perPage = $request->query('per_page', 10);
        $outfits = $request->user()->outfits()
            ->with('tags')
            ->orderBy('created_at', 'desc')
            ->paginate($perPage);

        // Process each outfit to properly decode JSON fields
        $outfits->through(function ($outfit) {
            if (is_string($outfit->insights)) {
                $outfit->insights = json_decode($outfit->insights);
            }
            if (is_string($outfit->suggestions)) {
                $outfit->suggestions = json_decode($outfit->suggestions);
            }
            return $outfit;
        });

        return response()->json([
            'success' => true,
            'data' => $outfits
        ]);
    }

    /**
     * Get a specific outfit by ID.
     *
     * @param  int  $id
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function show($id, Request $request)
    {
        try {
            $outfit = Outfit::with('tags')->find($id);
            
            if (!$outfit) {
                return response()->json([
                    'success' => false,
                    'message' => 'Outfit not found'
                ], 404);
            }
            
            // Check if user owns this outfit
            $this->authorize('view', $outfit);
        
        // Properly decode JSON fields
        if (is_string($outfit->insights)) {
            $outfit->insights = json_decode($outfit->insights, true); // true for associative array
        }
        if (is_string($outfit->suggestions)) {
            $outfit->suggestions = json_decode($outfit->suggestions, true); // true for associative array
        }

        // Create enhanced response with flattened insights structure (same as analyzeOutfit)
        $insights = $outfit->insights ?? [];
        $suggestions = $outfit->suggestions ?? [];
        
        $enhancedOutfit = [
            'id' => $outfit->id,
            'image_url' => $outfit->image_url,
            'created_at' => $outfit->created_at,
            'updated_at' => $outfit->updated_at,
            'is_favorite' => $outfit->is_favorite,
            'title' => $outfit->title,
            
            // Flatten the insights structure to make frontend access easier
            'colors' => $insights['colors'] ?? null,
            'style' => $insights['style'] ?? $insights['style_personality'] ?? null,
            'fit' => $insights['fit'] ?? $insights['body_flattering'] ?? null,
            'trends' => $insights['trends'] ?? [],
            'overall_appeal' => $insights['overall_appeal'] ?? null,
            'body_flattering' => $insights['body_flattering'] ?? null,
            'occasion_appropriateness' => $insights['occasion_appropriateness'] ?? null,
            'style_personality' => $insights['style_personality'] ?? null,
            'suggestions' => $suggestions ?? [],
            
            // Also keep the original nested structure for backward compatibility
            'insights' => $insights,
            
            // Include tags
            'tags' => $outfit->tags
        ];

        return response()->json([
            'success' => true,
            'data' => $enhancedOutfit
        ]);

        } catch (\Exception $e) {
            Log::error('Outfit Show Error: ' . $e->getMessage(), [
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'outfit_id' => $id,
                'user_id' => $request->user()?->id ?? 'unknown',
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Error retrieving outfit. Please try again.'
            ], 500);
        }
    }

    /**
     * Update an outfit (mark as favorite, add tags).
     *
     * @param  int  $id
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function update($id, Request $request)
    {
        try {
            $validator = Validator::make($request->all(), [
                'is_favorite' => 'nullable|boolean',
                'tags' => 'nullable|array',
                'tags.*' => 'string|max:255',
            ]);

            if ($validator->fails()) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation error',
                    'errors' => $validator->errors()
                ], 422);
            }

            $outfit = Outfit::find($id);
            
            if (!$outfit) {
                return response()->json([
                    'success' => false,
                    'message' => 'Outfit not found'
                ], 404);
            }
            
            // Check if user owns this outfit
            $this->authorize('update', $outfit);

        // Update is_favorite if provided
        if ($request->has('is_favorite')) {
            $outfit->is_favorite = $request->is_favorite;
            $outfit->save();
        }

        // Update tags if provided
        if ($request->has('tags') && is_array($request->tags)) {
            $tagIds = [];
            
            foreach ($request->tags as $tagName) {
                // Find or create the tag
                $tag = Tag::firstOrCreate(['name' => $tagName]);
                $tagIds[] = $tag->id;
            }
            
            // Sync tags with the outfit
            $outfit->tags()->sync($tagIds);
        }

        // Load outfit with tags and properly decode JSON fields
        $outfit = $outfit->load('tags');
        
        // Properly decode JSON fields
        if (is_string($outfit->insights)) {
            $outfit->insights = json_decode($outfit->insights);
        }
        if (is_string($outfit->suggestions)) {
            $outfit->suggestions = json_decode($outfit->suggestions);
        }

        return response()->json([
            'success' => true,
            'data' => $outfit
        ]);

        } catch (\Exception $e) {
            Log::error('Outfit Update Error: ' . $e->getMessage(), [
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'outfit_id' => $id,
                'user_id' => $request->user()?->id ?? 'unknown',
                'trace' => $e->getTraceAsString()
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Error updating outfit. Please try again.'
            ], 500);
        }
    }

    /**
     * Delete an outfit.
     *
     * @param  int  $id
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function destroy($id, Request $request)
    {
        $outfit = Outfit::findOrFail($id);
        
        // Check if user owns this outfit
        $this->authorize('delete', $outfit);
        
        // Delete the image file
        $imagePath = str_replace(Storage::disk('public')->url(''), '', $outfit->image_path);
        Storage::disk('public')->delete($imagePath);
        
        // Delete the outfit record
        $outfit->delete();

        return response()->json([
            'success' => true,
            'message' => 'Outfit deleted successfully'
        ]);
    }

    /**
     * Get saved/favorite outfits for the user (Lookbook).
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function getLookbook(Request $request)
    {
        $perPage = $request->query('per_page', 10);
        $outfits = $request->user()->outfits()
            ->where('is_favorite', true)
            ->with('tags')
            ->orderBy('created_at', 'desc')
            ->paginate($perPage);

        // Process each outfit to properly decode JSON fields
        $outfits->through(function ($outfit) {
            if (is_string($outfit->insights)) {
                $outfit->insights = json_decode($outfit->insights);
            }
            if (is_string($outfit->suggestions)) {
                $outfit->suggestions = json_decode($outfit->suggestions);
            }
            return $outfit;
        });

        return response()->json([
            'success' => true,
            'data' => $outfits
        ]);
    }

    /**
     * Add tags based on analysis data.
     *
     * @param  \App\Models\Outfit  $outfit
     * @param  array  $analysis
     * @return void
     */
    private function addTagsFromAnalysis($outfit, $analysis)
    {
        $tagNames = [];
        
        // Add color tags - handle both old and new format
        if (isset($analysis['insights']['colors']['primary']['name'])) {
            // New format with hex codes
            $tagNames[] = $analysis['insights']['colors']['primary']['name'];
            foreach ($analysis['insights']['colors']['secondary'] as $color) {
                $tagNames[] = $color['name'];
            }
        } else {
            // Old format (for backward compatibility)
            $tagNames[] = $analysis['insights']['colors']['primary'];
            foreach ($analysis['insights']['colors']['secondary'] as $color) {
                $tagNames[] = $color;
            }
        }
        
        // Add style category tag - handle both old and new format
        if (isset($analysis['insights']['style_personality']['style_category'])) {
            // New format
            $tagNames[] = $analysis['insights']['style_personality']['style_category'];
        } elseif (isset($analysis['insights']['style']['category'])) {
            // Old format (for backward compatibility)
            $tagNames[] = $analysis['insights']['style']['category'];
        }
        
        // Add style element tags - handle both old and new format
        if (isset($analysis['insights']['style']['elements'])) {
            // Old format
            foreach ($analysis['insights']['style']['elements'] as $element) {
                $tagNames[] = $element;
            }
        }
        
        // Add trend tags - handle both old and new format
        if (isset($analysis['insights']['trends'])) {
            // Old format
            foreach ($analysis['insights']['trends'] as $trend) {
                $tagNames[] = $trend['name'];
            }
        }
        
        // Create tags and attach to outfit (avoid duplicates)
        $tagIds = [];
        foreach ($tagNames as $tagName) {
            $tag = Tag::firstOrCreate([
                'name' => strtolower($tagName),
                'type' => 'auto-generated'
            ]);
            
            $tagIds[] = $tag->id;
        }
        
        // Use syncWithoutDetaching to avoid duplicate constraint violations
        $outfit->tags()->syncWithoutDetaching($tagIds);
    }
}

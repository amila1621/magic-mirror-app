<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Models\StylePreference;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

class UserController extends Controller
{
    /**
     * Get the authenticated user's profile.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function profile(Request $request)
    {
        try {
            $user = $request->user();
            
            // Return basic user data without relationships first
            $userData = [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'subscription_type' => $user->subscription_type,
                'gender' => $user->gender,
                'avatar' => $user->avatar,
                'email_verified_at' => $user->email_verified_at,
                'created_at' => $user->created_at,
                'updated_at' => $user->updated_at,
            ];
            
            // Try to add stylePreference if it exists
            try {
                $stylePreference = $user->stylePreference;
                $userData['style_preference'] = $stylePreference;
            } catch (\Exception $e) {
                // If stylePreference fails, just set it to null
                $userData['style_preference'] = null;
            }
            
            return response()->json([
                'success' => true,
                'data' => $userData
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Server Error',
                'error' => $e->getMessage()
            ], 500);
        }
    }

    /**
     * Update the authenticated user's profile.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function updateProfile(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'name' => 'nullable|string|max:255',
            'email' => 'nullable|string|email|max:255|unique:users,email,' . $request->user()->id,
            'gender' => 'nullable|string|in:male,female,other,prefer_not_to_say',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        $user = $request->user();
        
        if ($request->has('name')) {
            $user->name = $request->name;
        }
        
        if ($request->has('email')) {
            $user->email = $request->email;
        }
        
        if ($request->has('gender')) {
            $user->gender = $request->gender;
        }
        
        $user->save();

        return response()->json([
            'success' => true,
            'message' => 'Profile updated successfully',
            'data' => $user
        ]);
    }

    /**
     * Get the authenticated user's style preferences.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function getStylePreferences(Request $request)
    {
        $stylePreference = $request->user()->stylePreference;
        
        if (!$stylePreference) {
            // Create default empty preferences if they don't exist
            $stylePreference = StylePreference::create([
                'user_id' => $request->user()->id,
            ]);
        }

        return response()->json([
            'success' => true,
            'data' => $stylePreference
        ]);
    }

    /**
     * Update the authenticated user's style preferences.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function updateStylePreferences(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'preferred_styles' => 'nullable|array',
            'preferred_colors' => 'nullable|array',
            'disliked_styles' => 'nullable|array',
            'disliked_colors' => 'nullable|array',
            'occasions' => 'nullable|array',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        $stylePreference = $request->user()->stylePreference;
        
        if (!$stylePreference) {
            $stylePreference = new StylePreference();
            $stylePreference->user_id = $request->user()->id;
        }
        
        if ($request->has('preferred_styles')) {
            $stylePreference->preferred_styles = $request->preferred_styles;
        }
        
        if ($request->has('preferred_colors')) {
            $stylePreference->preferred_colors = $request->preferred_colors;
        }
        
        if ($request->has('disliked_styles')) {
            $stylePreference->disliked_styles = $request->disliked_styles;
        }
        
        if ($request->has('disliked_colors')) {
            $stylePreference->disliked_colors = $request->disliked_colors;
        }
        
        if ($request->has('occasions')) {
            $stylePreference->occasions = $request->occasions;
        }
        
        $stylePreference->save();

        return response()->json([
            'success' => true,
            'message' => 'Style preferences updated successfully',
            'data' => $stylePreference
        ]);
    }

    /**
     * Get the authenticated user's activity statistics.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function getUserActivity(Request $request)
    {
        $user = $request->user();
        
        // Count analyzed outfits (total outfits the user has analyzed)
        $analyzedOutfitsCount = $user->outfits()->count();
        
        // Count saved/favorite outfits
        $savedOutfitsCount = $user->outfits()->where('is_favorite', true)->count();
        
        return response()->json([
            'success' => true,
            'data' => [
                'analyzedOutfitsCount' => $analyzedOutfitsCount,
                'savedOutfitsCount' => $savedOutfitsCount,
                'lastAnalysisDate' => $user->last_analysis_date,
                'dailyAnalysisCount' => $user->daily_analysis_count
            ]
        ]);
    }

    /**
     * Get the authenticated user's detailed activity history.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function getActivityHistory(Request $request)
    {
        $user = $request->user();
        $filter = $request->query('filter', 'all');
        
        $query = $user->outfits()->with('tags');
        
        // Apply filter based on time period
        if ($filter === 'week') {
            $query->where('created_at', '>=', now()->subWeek());
        } elseif ($filter === 'month') {
            $query->where('created_at', '>=', now()->subMonth());
        }
        
        // Order by most recent first
        $outfits = $query->orderBy('created_at', 'desc')->get();
        
        // Transform data to match the format expected by the frontend
        $historyItems = $outfits->map(function ($outfit) {
            return [
                'id' => $outfit->id,
                'date' => $outfit->created_at->format('Y-m-d'),
                'imageUrl' => $outfit->image_url,
                'type' => $outfit->is_favorite ? 'saved' : 'analysis',
                'title' => $outfit->is_favorite ? 'Saved to Lookbook' : 'Outfit Analysis',
                'summary' => $outfit->analysis_summary ?? 'No summary available',
                // Include any additional fields you might need
                'tags' => $outfit->tags->pluck('name'),
                'colors' => $outfit->colors ?? []
            ];
        });
        
        return response()->json([
            'success' => true,
            'data' => $historyItems
        ]);
    }

    /**
     * Update the authenticated user's gender.
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function updateGender(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'gender' => 'required|string|in:male,female,other,prefer_not_to_say',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        $user = $request->user();
        $user->gender = $request->gender;
        $user->save();

        return response()->json([
            'success' => true,
            'message' => 'Gender updated successfully',
            'user' => $user
        ]);
    }
}

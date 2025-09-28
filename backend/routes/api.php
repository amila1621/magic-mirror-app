<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\API\AuthController;
use App\Http\Controllers\API\ChatController;
use App\Http\Controllers\API\OutfitController;
use App\Http\Controllers\API\SubscriptionController;
use App\Http\Controllers\API\UserController;
use App\Http\Controllers\API\WardrobeController;

/*
|--------------------------------------------------------------------------
| API Routes
|--------------------------------------------------------------------------
|
| Here is where you can register API routes for your application. These
| routes are loaded by the RouteServiceProvider and all of them will
| be assigned to the "api" middleware group. Make something great!
|
*/

// Public routes
Route::post('/auth/register', [AuthController::class, 'register']);
Route::post('/auth/login', [AuthController::class, 'login']);
Route::post('/auth/forgot-password', [AuthController::class, 'forgotPassword']);
Route::post('/auth/reset-password', [AuthController::class, 'resetPassword']);
Route::post('/auth/verify-reset-token', [AuthController::class, 'verifyResetToken']);

// Google OAuth routes
Route::get('/auth/google/redirect', [AuthController::class, 'redirectToGoogle']);
Route::get('/auth/google/callback', [AuthController::class, 'handleGoogleCallback']);
Route::post('/auth/oauth/google', [AuthController::class, 'googleLogin']);
Route::get('/ping', function() {
    return response()->json(['message' => 'pong', 'time' => now()]);
});

// Add a simple status endpoint to check if the API is up and running
Route::get('/status', function() {
    return response()->json([
        'status' => 'online',
        'time' => now(),
        'server' => 'Laravel ' . app()->version(),
        'environment' => app()->environment(),
        'database' => DB::connection()->getDatabaseName()
    ]);
});

// Debug Google Client endpoint
Route::get('/debug/google-client', function() {
    try {
        $client = new \Google\Client(['client_id' => config('services.google.client_id')]);
        return response()->json([
            'status' => 'success',
            'google_client' => 'available',
            'client_id' => config('services.google.client_id'),
            'google_client_secret_set' => !empty(config('services.google.client_secret'))
        ]);
    } catch (\Exception $e) {
        return response()->json([
            'status' => 'error',
            'error' => $e->getMessage(),
            'trace' => $e->getTraceAsString()
        ], 500);
    }
});

// Debug Google Token Verification endpoint
Route::post('/debug/google-token', function(\Illuminate\Http\Request $request) {
    try {
        \Log::info('Debug Google Token Request:', [
            'id_token' => $request->id_token ? 'present' : 'missing',
            'token_length' => $request->id_token ? strlen($request->id_token) : 0
        ]);
        
        $client = new \Google\Client(['client_id' => config('services.google.client_id')]);
        $payload = $client->verifyIdToken($request->id_token);
        
        if ($payload) {
            \Log::info('Google Token Verification Success:', ['payload' => $payload]);
            return response()->json([
                'status' => 'success',
                'payload' => $payload,
                'user_email' => $payload['email'] ?? 'not found'
            ]);
        } else {
            \Log::warning('Google Token Verification Failed: Invalid token');
            return response()->json([
                'status' => 'failed',
                'error' => 'Token verification returned null'
            ], 401);
        }
    } catch (\Exception $e) {
        \Log::error('Google Token Debug Error:', [
            'error' => $e->getMessage(),
            'file' => $e->getFile(),
            'line' => $e->getLine()
        ]);
        
        return response()->json([
            'status' => 'error',
            'error' => $e->getMessage(),
            'file' => $e->getFile(),
            'line' => $e->getLine()
        ], 500);
    }
});

// Debug route to show all registered routes
Route::get('/debug/routes', function() {
    $routes = collect(\Route::getRoutes())->map(function ($route) {
        return [
            'methods' => $route->methods(),
            'uri' => $route->uri(),
            'name' => $route->getName(),
            'action' => $route->getActionName(),
        ];
    });

    $apiRoutes = $routes->filter(function ($route) {
        return strpos($route['uri'], 'api/') === 0;
    });

    return response()->json([
        'message' => 'Available API routes',
        'total_api_routes' => $apiRoutes->count(),
        'routes' => $apiRoutes->values()->all(),
    ]);
});

// Test route (can remain outside auth)
Route::get('/outfits/test', [OutfitController::class, 'test']);

// Protected routes
Route::middleware('auth:sanctum')->group(function () {
    // Auth routes
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    Route::post('/auth/change-password', [AuthController::class, 'changePassword']);
    
    // User profile routes
    Route::get('/user/profile', [UserController::class, 'profile']);
    Route::put('/user/profile', [UserController::class, 'updateProfile']);
    Route::put('/user/gender', [UserController::class, 'updateGender']);
    
    // User activity route
    Route::get('/user/activity', [UserController::class, 'getUserActivity']);
    Route::get('/user/history', [UserController::class, 'getActivityHistory']);
    
    // Style preferences routes
    Route::get('/user/style-preferences', [UserController::class, 'getStylePreferences']);
    Route::put('/user/style-preferences', [UserController::class, 'updateStylePreferences']);
    
    // Outfit analysis routes (requires authentication)
    Route::post('/outfits/analyze', [OutfitController::class, 'analyze']);
    Route::post('/outfits/analyze-base64', [OutfitController::class, 'analyzeBase64']);
    
    // Other outfit routes (no limits)
    Route::get('/outfits', [OutfitController::class, 'index']);
    Route::get('/outfits/lookbook', [OutfitController::class, 'getLookbook']);
    Route::get('/outfits/{id}', [OutfitController::class, 'show']);
    Route::put('/outfits/{id}', [OutfitController::class, 'update']);
    Route::delete('/outfits/{id}', [OutfitController::class, 'destroy']);
    
    // Subscription routes
    Route::get('/user/subscription', [SubscriptionController::class, 'status']);
    Route::post('/user/subscription', [SubscriptionController::class, 'subscribe']);
    Route::delete('/user/subscription', [SubscriptionController::class, 'cancel']);
    
    // Chat/AI Discussion routes
    Route::post('/chat/discuss', [ChatController::class, 'discussOutfit']);
    Route::get('/chat/starter/{outfitId}', [ChatController::class, 'getConversationStarter']);
    Route::get('/chat/suggestions/{outfitId}', [ChatController::class, 'getQuickSuggestions']);
    
    // Wardrobe routes
    Route::get('/wardrobe', [WardrobeController::class, 'index']);
    Route::get('/wardrobe/stats', [WardrobeController::class, 'getStats']);
    Route::get('/wardrobe/suggestions', [WardrobeController::class, 'getOutfitSuggestions']);
    Route::get('/wardrobe/{id}', [WardrobeController::class, 'show']);
    Route::put('/wardrobe/{id}', [WardrobeController::class, 'update']);
    Route::delete('/wardrobe/{id}', [WardrobeController::class, 'destroy']);
});
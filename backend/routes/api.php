<?php

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;
use App\Http\Controllers\API\AuthController;
use App\Http\Controllers\API\ChatController;
use App\Http\Controllers\API\OutfitController;
use App\Http\Controllers\API\SubscriptionController;
use App\Http\Controllers\API\UserController;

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

// Protected routes
Route::middleware('auth:sanctum')->group(function () {
    // Auth routes
    Route::post('/auth/logout', [AuthController::class, 'logout']);
    
    // User profile routes
    Route::get('/user/profile', [UserController::class, 'profile']);
    Route::put('/user/profile', [UserController::class, 'updateProfile']);
    
    // User activity route
    Route::get('/user/activity', [UserController::class, 'getUserActivity']);
    Route::get('/user/history', [UserController::class, 'getActivityHistory']);
    
    // Style preferences routes
    Route::get('/user/style-preferences', [UserController::class, 'getStylePreferences']);
    Route::put('/user/style-preferences', [UserController::class, 'updateStylePreferences']);
    
    // Routes with subscription limits - temporarily disabled middleware for testing
    // Route::middleware('subscription-limit')->group(function () {
        // Outfit analysis route (limited to 1/day for free users)
        Route::post('/outfits/analyze', [OutfitController::class, 'analyze']);
    // });
    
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
});
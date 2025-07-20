<?php

namespace App\Http\Controllers\API;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\StylePreference;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use App\Http\Requests\RegisterRequest;
use App\Http\Requests\LoginRequest;
use Laravel\Socialite\Facades\Socialite;
use Google\Client as GoogleClient;

class AuthController extends Controller
{
    /**
     * Register a new user
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function register(RegisterRequest $request)
    {
        // Request validation is handled by RegisterRequest
        
        $user = User::create([
            'name' => $request->name,
            'email' => $request->email,
            'password' => Hash::make($request->password),
            'subscription_type' => 'free', // Default to free tier
            'gender' => $request->gender, // Save the gender
        ]);

        // Create empty style preferences for the user
        StylePreference::create([
            'user_id' => $user->id,
        ]);

        // Generate token
        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'success' => true,
            'message' => 'User registered successfully',
            'user' => $user,
            'token' => $token,
        ], 201);
    }

    /**
     * Login user and create token
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function login(LoginRequest $request)
    {
        // Request validation is handled by LoginRequest
        
        if (!Auth::attempt($request->only('email', 'password'))) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid credentials'
            ], 401);
        }

        $user = User::where('email', $request->email)->firstOrFail();
        $token = $user->createToken('auth_token')->plainTextToken;

        return response()->json([
            'success' => true,
            'token' => $token,
            'user' => $user,
        ]);
    }

    /**
     * Logout user (revoke token)
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function logout(Request $request)
    {
        $request->user()->currentAccessToken()->delete();

        return response()->json([
            'success' => true,
            'message' => 'User logged out successfully'
        ]);
    }

    /**
     * Send password reset email
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function forgotPassword(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'email' => 'required|string|email|exists:users,email',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        // Generate a random token
        $token = Str::random(64);
        
        // Delete existing password reset tokens for this email
        DB::table('password_reset_tokens')->where('email', $request->email)->delete();
        
        // Insert new password reset token
        DB::table('password_reset_tokens')->insert([
            'email' => $request->email,
            'token' => Hash::make($token),
            'created_at' => now()
        ]);

        // For demo purposes, we'll just return success without actually sending email
        // In production, you would send an email with the reset link containing the token
        return response()->json([
            'success' => true,
            'message' => 'Password reset email sent successfully',
            'data' => [
                'email' => $request->email
            ]
        ]);
    }

    /**
     * Reset password with token
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function resetPassword(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'email' => 'required|string|email|exists:users,email',
            'token' => 'required|string',
            'password' => 'required|string|min:8|confirmed',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        // Find the password reset token
        $passwordReset = DB::table('password_reset_tokens')
            ->where('email', $request->email)
            ->first();

        if (!$passwordReset) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid reset token'
            ], 400);
        }

        // Check if token matches
        if (!Hash::check($request->token, $passwordReset->token)) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid reset token'
            ], 400);
        }

        // Check if token is not expired (60 minutes)
        if (now()->diffInMinutes($passwordReset->created_at) > 60) {
            return response()->json([
                'success' => false,
                'message' => 'Reset token has expired'
            ], 400);
        }

        // Update user password
        $user = User::where('email', $request->email)->first();
        $user->password = Hash::make($request->password);
        $user->save();

        // Delete the password reset token
        DB::table('password_reset_tokens')->where('email', $request->email)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Password reset successfully'
        ]);
    }

    /**
     * Verify if reset token is valid
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function verifyResetToken(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'token' => 'required|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        // Find the password reset token by email first, then verify token
        $passwordResets = DB::table('password_reset_tokens')
            ->where('email', $request->email)
            ->orderBy('created_at', 'desc')
            ->get();
        
        $validReset = null;
        foreach ($passwordResets as $reset) {
            if (Hash::check($request->token, $reset->token)) {
                $validReset = $reset;
                break;
            }
        }

        if (!$validReset) {
            return response()->json([
                'success' => false,
                'message' => 'Invalid reset token'
            ], 400);
        }

        // Check if token is not expired (60 minutes)
        if (now()->diffInMinutes($validReset->created_at) > 60) {
            return response()->json([
                'success' => false,
                'message' => 'Reset token has expired'
            ], 400);
        }

        return response()->json([
            'success' => true,
            'message' => 'Reset token is valid',
            'data' => [
                'email' => $validReset->email
            ]
        ]);
    }

    /**
     * Redirect to Google OAuth
     *
     * @return \Illuminate\Http\Response
     */
    public function redirectToGoogle()
    {
        try {
            $redirectUrl = Socialite::driver('google')->redirect()->getTargetUrl();
            
            return response()->json([
                'success' => true,
                'redirect_url' => $redirectUrl
            ]);
        } catch (\Exception $e) {
            return response()->json([
                'success' => false,
                'message' => 'Failed to initialize Google OAuth'
            ], 500);
        }
    }

    /**
     * Handle Google OAuth callback and authenticate user
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function handleGoogleCallback(Request $request)
    {
        try {
            // Get the authorization code from the request
            $code = $request->get('code');
            
            if (!$code) {
                return response()->json([
                    'success' => false,
                    'message' => 'Authorization code not provided'
                ], 400);
            }

            // Get user info from Google
            $googleUser = Socialite::driver('google')->stateless()->user();
            
            // Check if user already exists
            $user = User::where('email', $googleUser->getEmail())->first();
            
            if ($user) {
                // Update existing user with Google ID if not set
                if (!$user->google_id) {
                    $user->update([
                        'google_id' => $googleUser->getId(),
                        'avatar' => $googleUser->getAvatar(),
                    ]);
                }
            } else {
                // Create new user
                $user = User::create([
                    'name' => $googleUser->getName(),
                    'email' => $googleUser->getEmail(),
                    'google_id' => $googleUser->getId(),
                    'avatar' => $googleUser->getAvatar(),
                    'email_verified_at' => now(),
                    'subscription_type' => 'free',
                    'password' => Hash::make(Str::random(24)), // Random password for OAuth users
                ]);

                // Create empty style preferences for the user
                StylePreference::create([
                    'user_id' => $user->id,
                ]);
            }

            // Generate token
            $token = $user->createToken('auth_token')->plainTextToken;

            return response()->json([
                'success' => true,
                'message' => 'Successfully authenticated with Google',
                'user' => $user,
                'token' => $token,
            ]);

        } catch (\Exception $e) {
            \Log::error('Google authentication error:', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'token_provided' => !empty($request->id_token)
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Google authentication failed: ' . $e->getMessage()
            ], 500);
        }
    }

    /**
     * Change user password
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function changePassword(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'current_password' => 'required|string',
            'password' => 'required|string|min:8|confirmed',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        $user = $request->user();

        // Check if current password is correct
        if (!Hash::check($request->current_password, $user->password)) {
            return response()->json([
                'success' => false,
                'message' => 'Current password is incorrect',
                'errors' => [
                    'current_password' => ['The current password is incorrect.']
                ]
            ], 422);
        }

        // Update password
        $user->password = Hash::make($request->password);
        $user->save();

        return response()->json([
            'success' => true,
            'message' => 'Password changed successfully'
        ]);
    }

    /**
     * Handle mobile Google OAuth login with ID token
     *
     * @param  \Illuminate\Http\Request  $request
     * @return \Illuminate\Http\Response
     */
    public function googleLogin(Request $request)
    {
        $validator = Validator::make($request->all(), [
            'id_token' => 'required|string',
        ]);

        if ($validator->fails()) {
            return response()->json([
                'success' => false,
                'message' => 'Validation error',
                'errors' => $validator->errors()
            ], 422);
        }

        try {
            \Log::info('Starting Google OAuth verification', [
                'client_id' => config('services.google.client_id'),
                'token_length' => strlen($request->id_token)
            ]);
            
            // Verify the ID token with Google
            $client = new GoogleClient(['client_id' => config('services.google.client_id')]);
            \Log::info('Google Client created successfully');
            
            $payload = $client->verifyIdToken($request->id_token);
            \Log::info('Token verification completed', ['payload_exists' => !empty($payload)]);
            
            if (!$payload) {
                return response()->json([
                    'success' => false,
                    'message' => 'Invalid Google ID token'
                ], 401);
            }

            // Log the full payload to understand available fields
            \Log::info('Google Token Payload Fields', ['available_fields' => array_keys($payload)]);
            \Log::info('Google Token Payload Data', $payload);
            
            // Extract user information from the verified token
            $googleId = $payload['sub'];
            $email = $payload['email'];
            $name = $payload['name'];
            $emailVerified = $payload['email_verified'] ?? false;
            
            // Check for gender information (rarely available in ID tokens)
            $gender = $payload['gender'] ?? null;
            
            // Check if user already exists
            $user = User::where('email', $email)->first();
            
            if ($user) {
                // Update existing user with Google ID if not set
                if (!$user->google_id) {
                    $updateData = [
                        'google_id' => $googleId,
                        'email_verified_at' => $emailVerified ? now() : null,
                    ];
                    
                    // Only set gender if provided and user doesn't have one
                    if ($gender && !$user->gender) {
                        $updateData['gender'] = $gender;
                    }
                    
                    $user->update($updateData);
                }
            } else {
                // Create new user
                $userData = [
                    'name' => $name,
                    'email' => $email,
                    'google_id' => $googleId,
                    'email_verified_at' => $emailVerified ? now() : null,
                    'subscription_type' => 'free',
                    'password' => Hash::make(Str::random(24)), // Random password for OAuth users
                ];
                
                // Add gender if available from Google
                if ($gender) {
                    $userData['gender'] = $gender;
                }
                
                $user = User::create($userData);

                // Create empty style preferences for the new user
                StylePreference::create([
                    'user_id' => $user->id,
                ]);
            }

            // Generate authentication token
            $token = $user->createToken('auth_token')->plainTextToken;

            return response()->json([
                'success' => true,
                'message' => 'Successfully authenticated with Google',
                'user' => $user,
                'token' => $token,
                'needs_gender_selection' => empty($user->gender), // Flag to indicate if gender selection is needed
            ]);

        } catch (\Exception $e) {
            \Log::error('Google authentication error:', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'line' => $e->getLine(),
                'file' => $e->getFile(),
            ]);
            
            return response()->json([
                'success' => false,
                'message' => 'Google authentication failed: ' . $e->getMessage(),
                'error_details' => [
                    'file' => $e->getFile(),
                    'line' => $e->getLine(),
                    'trace' => $e->getTraceAsString()
                ],
                'debug_token' => substr($request->id_token, 0, 50) . '...'
            ], 500);
        }
    }
}

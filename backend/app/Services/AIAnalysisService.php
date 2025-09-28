<?php

namespace App\Services;

use Illuminate\Http\UploadedFile;
use Intervention\Image\ImageManager;
use Intervention\Image\Drivers\Gd\Driver;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Http;

class AIAnalysisService
{
    /**
     * Claude AI API endpoint
     * 
     * @var string
     */
    protected $claudeApiEndpoint = 'https://api.anthropic.com/v1/messages';

    /**
     * Process the uploaded outfit image and perform AI analysis.
     *
     * @param  \Illuminate\Http\UploadedFile  $image
     * @return array
     */
    public function analyzeOutfit(UploadedFile $image)
    {
        try {
            // Process and optimize the image
            $optimizedImage = $this->processImage($image);

            // Store the optimized image (we'll store it even for validation)
            $imagePath = $this->storeImage($optimizedImage);

            // Get the base64 encoded image for Claude API
            // In Intervention Image v3, EncodedImage objects can be cast to string
            $imageData = (string) $optimizedImage;
            $base64Image = base64_encode($imageData);
            
            // Log the image size to monitor API load
            $imageSizeKB = strlen($base64Image) / 1024;
            Log::info("Starting Claude AI analysis - Image size: {$imageSizeKB} KB (base64)");

            // Call Claude AI API for analysis - this will throw an exception if no outfit is detected
            try {
                $analysisResults = $this->callClaudeAI($base64Image);
                Log::info('Claude API analysis completed successfully');

                return [
                    'success' => true,
                    'image_path' => $imagePath,
                    'insights' => $analysisResults['insights'],
                    'suggestions' => $analysisResults['suggestions'],
                    'wardrobe_items' => $analysisResults['wardrobe_items'] ?? [],
                ];
            } catch (\Exception $apiError) {
                // Check if this is our specific "no outfit detected" error
                if (strpos($apiError->getMessage(), 'No fashion outfit detected') !== false) {
                    Log::info('API detected non-outfit image: ' . $apiError->getMessage());

                    // Return a structured error response for the controller to handle
                    return [
                        'success' => false,
                        'error' => 'no_outfit_detected',
                        'message' => 'No fashion outfit detected in the provided image. Please upload an image containing clothing items.',
                        'image_path' => $imagePath // We still return the image path for reference
                    ];
                }

                // For other API errors, log and return proper error
                Log::error('Claude API error: ' . $apiError->getMessage(), [
                    'file' => $apiError->getFile(),
                    'line' => $apiError->getLine(),
                ]);

                // Return proper error instead of mock data
                return [
                    'success' => false,
                    'message' => 'AI analysis service is currently unavailable. Please try again later.',
                    'error' => 'claude_api_error',
                    'details' => 'Unable to connect to AI analysis service'
                ];
            }
        } catch (\Exception $e) {
            // Log the error for debugging
            Log::error('AIAnalysisService General Error: ' . $e->getMessage(), [
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'trace' => $e->getTraceAsString()
            ]);

            // Re-throw the exception to be handled by the controller
            throw $e;
        }
    }

    /**
     * Call Claude AI API for outfit analysis with robust retry mechanism.
     *
     * @param  string  $base64Image
     * @return array
     */
    private function callClaudeAI($base64Image)
    {
        $apiKey = config('services.claude.api_key');
        $model = config('services.claude.model');

        // Debug logging to check API credentials
        Log::debug('Claude API Configuration:', [
            'api_key_exists' => !empty($apiKey),
            'api_key_length' => strlen($apiKey),
            'model' => $model,
            'endpoint' => $this->claudeApiEndpoint
        ]);

        if (empty($apiKey)) {
            throw new \Exception('Claude API key not configured');
        }

        $payload = [
            'model' => $model,
            'max_tokens' => 1500, // Reduced to balance JSON completeness with API load
            'messages' => [
                [
                    'role' => 'user',
                    'content' => [
                        [
                            'type' => 'text',
                            'text' => 'First, verify if this image contains a fashion outfit or clothing items. If no clothing or outfit is present, respond ONLY with the exact text "NOT_AN_OUTFIT".

If a fashion outfit IS present, analyze it as an experienced, honest fashion consultant who prioritizes giving users reliable, constructive feedback they can trust. Your goal is to help people make informed decisions about their appearance through candid but respectful assessment.

**HONESTY PRINCIPLES:**
- Give genuine ratings (0.1-1.0) based on objective assessment, not inflated scores
- Point out both what works AND what doesn\'t work clearly
- Be specific about problems and solutions rather than vague
- Consider real-world appropriateness and practical wearability
- Address fit issues, unflattering elements, and styling mistakes directly
- Balance honesty with constructive guidance

Focus on answering these core questions with complete honesty:

1. **Overall Appeal & Confidence**: 
   - Honest assessment: Does this outfit genuinely look good and flattering?
   - What specifically works well vs. what detracts from the look?
   - Real-world impression this outfit creates (not idealized)
   - Confidence level this outfit would realistically inspire

2. **Body-Flattering Analysis**:
   - Truthful assessment of how well this outfit flatters the person\'s body shape
   - Specific features enhanced vs. those that could be better highlighted
   - Clear identification of proportion issues, fit problems, or unflattering cuts
   - Honest evaluation of silhouette effectiveness

3. **Color Harmony & Skin Compatibility**:
   - Objective assessment of color combinations (do they actually work together?)
   - Honest evaluation of how colors complement or clash with skin tone
   - Accurate color identification with hex codes
   - Real assessment of whether color choices are flattering or working against them

4. **Occasion Appropriateness**:
   - Realistic assessment of where this outfit would actually be appropriate
   - Honest evaluation of formality level and social context
   - Clear identification of occasions where this would be inappropriate
   - Practical considerations for real-world wear

5. **Style Personality & Trends**:
   - Authentic assessment of style expression vs. trying too hard
   - Honest evaluation of trend relevance and whether it suits the person
   - Assessment of whether the style feels natural or forced
   - Realistic view of how current/dated the look appears

6. **Actionable Improvements**:
   - Specific, realistic changes that would make a noticeable difference
   - Honest assessment of what\'s missing or what should be removed
   - Practical styling alternatives that would work better
   - Clear guidance on achieving a more polished, appropriate look

**RATING GUIDELINES:**
- 0.9-1.0: Exceptional, very few people could improve this
- 0.8-0.89: Very good with minor areas for improvement
- 0.7-0.79: Good overall but with noticeable areas needing work
- 0.6-0.69: Decent but with several significant issues
- 0.5-0.59: Average with major improvements needed
- Below 0.5: Significant problems that need addressing

**WARDROBE EXTRACTION:**
Additionally, identify and extract each individual clothing item visible in the outfit for the user\'s digital wardrobe. For each item, provide:
- Item type (shirt, pants, dress, shoes, jacket, etc.)
- Primary color and hex code
- Pattern (solid, striped, floral, etc.)
- Material if visible (denim, cotton, silk, etc.)
- Style category (casual, formal, business, sporty)
- Suitable occasions

Your response MUST be ONLY a valid JSON object with NO additional text, NO markdown formatting, and NO code blocks.
Format the response exactly like this JSON structure:

{
    "insights": {
        "overall_appeal": {
            "confidence_rating": 0.85,
            "flattering_assessment": "overall assessment of how good the outfit looks",
            "standout_positives": ["what works really well", "confidence boosting elements"],
            "first_impression": "the impression this outfit creates"
        },
        "body_flattering": {
            "silhouette_rating": 0.8,
            "enhances_features": ["best features this outfit highlights"],
            "proportions_assessment": "how well the outfit balances proportions",
            "fit_issues": ["any areas that could be improved for better fit"]
        },
        "colors": {
            "primary": {
                "name": "color_name",
                "hex": "#hexcode"
            },
            "secondary": [
                {
                    "name": "color1", 
                    "hex": "#hexcode1"
                },
                {
                    "name": "color2", 
                    "hex": "#hexcode2"
                }
            ],
            "harmony_rating": 0.85,
            "skin_compatibility": "how well colors work with skin tone",
            "color_confidence": "assessment of color choices"
        },
        "occasion_appropriateness": {
            "suitable_occasions": ["occasion1", "occasion2"],
            "formality_level": "casual/smart-casual/business/formal",
            "appropriateness_rating": 0.9,
            "context_notes": "any specific context considerations"
        },
        "style_personality": {
            "style_category": "primary style category",
            "personality_expression": "what personality this conveys",
            "authenticity_rating": 0.8,
            "trend_relevance": "current/timeless/dated"
        }
    },
    "suggestions": [
        {
            "category": "quick_wins",
            "priority": "high",
            "text": "simple change that makes big impact"
        },
        {
            "category": "styling_tweaks", 
            "priority": "medium",
            "text": "alternative way to style these pieces"
        },
        {
            "category": "missing_elements",
            "priority": "medium", 
            "text": "what would complete/elevate the look"
        },
        {
            "category": "confidence_boosters",
            "priority": "high",
            "text": "specific suggestion to feel more put-together"
        }
    ],
    "wardrobe_items": [
        {
            "item_type": "shirt",
            "item_category": "tops",
            "primary_color": "blue",
            "primary_color_hex": "#0066CC",
            "secondary_colors": [{"name": "white", "hex": "#FFFFFF"}],
            "pattern": "solid",
            "material": "cotton",
            "style_category": "casual",
            "formality_level": "casual",
            "suitable_occasions": ["everyday", "weekend", "casual outings"],
            "season": "all-season",
            "fit_style": "regular"
        }
    ]
}'
                        ],
                        [
                            'type' => 'image',
                            'source' => [
                                'type' => 'base64',
                                'media_type' => 'image/jpeg',
                                'data' => $base64Image
                            ]
                        ]
                    ]
                ]
            ]
        ];

        // Rate limiting: Check if we should delay this request
        $this->enforceRateLimit();
        
        // Intelligent retry with exponential backoff for overload errors
        $maxRetries = 3; // Reduced from 4 to 3 to avoid excessive API calls
        $baseDelay = 5; // Increased from 2 to 5 seconds for better spacing
        
        for ($attempt = 1; $attempt <= $maxRetries; $attempt++) {
            try {
                // Log the API request details (without the base64 image)
                $logPayload = $payload;
                $logPayload['messages'][0]['content'][1]['source']['data'] = '[BASE64_IMAGE_DATA]';
                Log::info('Claude API Request (Attempt ' . $attempt . '): ' . json_encode($logPayload));

                Log::debug('Making HTTP request to Claude API (Attempt ' . $attempt . ')...');

                $response = Http::withHeaders([
                    'x-api-key' => $apiKey,
                    'anthropic-version' => '2023-06-01',
                    'Content-Type' => 'application/json'
                ])->timeout(45)->post($this->claudeApiEndpoint, $payload); // Increased timeout

                Log::debug('Claude API HTTP response status: ' . $response->status());

                if ($response->failed()) {
                    $responseBody = $response->body();
                    Log::error('Claude API request failed with status code: ' . $response->status());
                    Log::error('Response body: ' . $responseBody);
                    
                    // Check if this is an overload error that we should retry
                    if ($this->isOverloadError($response->status(), $responseBody)) {
                        if ($attempt < $maxRetries) {
                            $delay = $baseDelay * pow(2, $attempt - 1); // Exponential backoff: 2, 4, 8 seconds
                            Log::info('Claude API overloaded (Attempt ' . $attempt . '), retrying in ' . $delay . ' seconds...');
                            sleep($delay);
                            continue;
                        } else {
                            Log::error('Claude API overloaded after ' . $maxRetries . ' attempts, giving up');
                            throw new \Exception('AI analysis service is currently overloaded. Please try again in a few minutes.');
                        }
                    }
                    
                    throw new \Exception('Claude API request failed: ' . $responseBody);
                }

                $data = $response->json();

                Log::debug('Raw Claude API response: ' . json_encode($data));

                if (!isset($data['content'][0]['text'])) {
                    Log::error('Invalid Claude API response structure: ' . json_encode($data));
                    throw new \Exception('Invalid response from Claude API');
                }

                // Extract the text response from Claude
                $responseText = $data['content'][0]['text'];

                // Add debug logging to see what Claude is returning
                Log::debug('Raw Claude response text: ' . $responseText);

                // Check if the response indicates that no outfit was detected
                if (trim($responseText) === 'NOT_AN_OUTFIT') {
                    Log::info('Image analysis complete: No outfit detected in the image');
                    throw new \Exception('No fashion outfit detected in the provided image. Please upload an image containing clothing items.');
                }

                // Enhanced JSON extraction and repair logic
                $analysisData = $this->parseClaudeJsonResponse($responseText);

                Log::info('Claude API analysis completed successfully');
                return $analysisData;
                
            } catch (\Exception $e) {
                // If this is our last attempt or it's not a retryable error, throw it
                if ($attempt >= $maxRetries || !$this->isRetryableError($e)) {
                    Log::error('Claude API exception: ' . $e->getMessage() . ' (File: ' . $e->getFile() . ', Line: ' . $e->getLine() . ')');
                    Log::error('Stack trace: ' . $e->getTraceAsString());
                    throw new \Exception('Claude API error: ' . $e->getMessage());
                }
                
                // For retryable errors on non-final attempts, continue to next attempt
                $delay = $baseDelay * pow(2, $attempt - 1);
                Log::info('Retryable error on attempt ' . $attempt . ', retrying in ' . $delay . ' seconds: ' . $e->getMessage());
                sleep($delay);
            }
        }
        
        // This should never be reached due to the exception throwing above,
        // but adding for completeness
        throw new \Exception('Claude API error: Maximum retry attempts exceeded');
    }

    /**
     * Check if an error is related to Claude API overload.
     *
     * @param  int  $statusCode
     * @param  string  $responseBody
     * @return bool
     */
    private function isOverloadError($statusCode, $responseBody)
    {
        // Status code 529 is overloaded
        if ($statusCode === 529) {
            return true;
        }
        
        // Check response body for overload indicators
        $overloadIndicators = [
            'overloaded_error',
            'Overloaded',
            'rate_limit_error',
            'Too Many Requests',
            'retry after'
        ];
        
        foreach ($overloadIndicators as $indicator) {
            if (stripos($responseBody, $indicator) !== false) {
                return true;
            }
        }
        
        return false;
    }

    /**
     * Check if an error is retryable.
     *
     * @param  \Exception  $e
     * @return bool
     */
    private function isRetryableError($e)
    {
        $message = $e->getMessage();
        
        // Don't retry these specific errors
        $nonRetryableErrors = [
            'Claude API key not configured',
            'No fashion outfit detected',
            'Invalid response from Claude API'
        ];
        
        foreach ($nonRetryableErrors as $error) {
            if (stripos($message, $error) !== false) {
                return false;
            }
        }
        
        // Retry overload-related errors
        $retryableErrors = [
            'overloaded',
            'rate limit',
            'too many requests',
            'service unavailable',
            'timeout',
            'connection'
        ];
        
        foreach ($retryableErrors as $error) {
            if (stripos($message, $error) !== false) {
                return true;
            }
        }
        
        return false;
    }

    /**
     * Parse and repair Claude's JSON response with enhanced error handling.
     *
     * @param  string  $responseText
     * @return array
     */
    private function parseClaudeJsonResponse($responseText)
    {
        // More robust JSON extraction logic
        // First, clean the string of any potential formatting issues
        $jsonString = preg_replace('/^```(json)?|```$|\n\s*```\s*$/', '', $responseText);
        $jsonString = trim($jsonString);

        // Use regex to extract JSON object - this handles cases where there might be text before/after the JSON
        if (preg_match('/({[\s\S]*})\s*$/', $jsonString, $matches)) {
            $jsonString = $matches[1];
        }

        // Fix incomplete JSON by ensuring proper closing
        $openBraces = substr_count($jsonString, '{');
        $closeBraces = substr_count($jsonString, '}');
        
        if ($openBraces > $closeBraces) {
            $missing = $openBraces - $closeBraces;
            Log::warning('JSON appears incomplete, adding ' . $missing . ' closing braces');
            $jsonString .= str_repeat('}', $missing);
        }

        // Log the extracted JSON for debugging
        Log::debug('Extracted JSON: ' . substr($jsonString, 0, 500) . '...');

        // Try decoding as is
        $analysisData = json_decode($jsonString, true);

        // If JSON decoding fails, try to repair common issues
        if (json_last_error() !== JSON_ERROR_NONE) {
            Log::warning('First JSON decode attempt failed: ' . json_last_error_msg());

            // Fix common issues with Claude's JSON output
            // 1. Replace single quotes with double quotes (but not inside strings)
            $jsonString = preg_replace('/\'([^\']*)\':/', '"$1":', $jsonString);
            // 2. Fix unescaped quotes in strings
            $jsonString = preg_replace('/: "([^"]*)"([^"]*)"([^"]*)"/', ': "$1\"$2\"$3"', $jsonString);
            // 3. Remove trailing commas
            $jsonString = preg_replace('/,(\s*[}\]])/', '$1', $jsonString);

            // Try decoding again
            $analysisData = json_decode($jsonString, true);

            // If still failing, try even more aggressive repair
            if (json_last_error() !== JSON_ERROR_NONE) {
                // Try to find a valid JSON substring
                $validJson = $this->extractValidJsonSubstring($jsonString);
                if ($validJson) {
                    $analysisData = json_decode($validJson, true);
                }
                
                if (json_last_error() !== JSON_ERROR_NONE) {
                    Log::error('JSON decode error after repair attempt: ' . json_last_error_msg() . ' - JSON: ' . substr($jsonString, 0, 1000));
                    throw new \Exception('Failed to parse JSON from Claude API: ' . json_last_error_msg());
                }
            }
        }

        return $analysisData;
    }

    /**
     * Extract valid JSON substring from potentially corrupted JSON.
     *
     * @param  string  $jsonString
     * @return string|null
     */
    private function extractValidJsonSubstring($jsonString)
    {
        // Try to find the largest valid JSON object by progressively removing from the end
        $length = strlen($jsonString);
        
        for ($i = $length; $i > $length * 0.5; $i--) {
            $substring = substr($jsonString, 0, $i);
            
            // Ensure it ends with a closing brace
            if (!str_ends_with(trim($substring), '}')) {
                $substring = rtrim($substring) . '}';
            }
            
            json_decode($substring);
            if (json_last_error() === JSON_ERROR_NONE) {
                Log::info('Found valid JSON substring at position ' . $i);
                return $substring;
            }
        }
        
        return null;
    }

    /**
     * Enforce rate limiting to prevent API overload.
     * Claude API has limits: 50 requests/minute for Sonnet
     */
    private function enforceRateLimit()
    {
        $cacheKey = 'claude_api_last_request';
        $minInterval = 2; // Minimum 2 seconds between requests
        
        // Get last request time from cache
        $lastRequest = cache()->get($cacheKey, 0);
        $currentTime = time();
        $timeSinceLastRequest = $currentTime - $lastRequest;
        
        if ($timeSinceLastRequest < $minInterval) {
            $sleepTime = $minInterval - $timeSinceLastRequest;
            Log::info("Rate limiting: Sleeping for {$sleepTime} seconds to avoid API overload");
            sleep($sleepTime);
        }
        
        // Update last request time
        cache()->put($cacheKey, time(), 300); // Cache for 5 minutes
    }

    /**
     * Process and optimize the uploaded image.
     *
     * @param  \Illuminate\Http\UploadedFile  $image
     * @return \Intervention\Image\Interfaces\EncodedImageInterface
     */
    private function processImage(UploadedFile $image)
    {
        try {
            // Make sure the file is valid
            if (!$image->isValid()) {
                throw new \Exception('Uploaded file is not valid');
            }

            // Optimize the image AGGRESSIVELY for Claude API to prevent overload
            $manager = new ImageManager(new Driver());
            
            // Read original image and get dimensions
            $img = $manager->read($image);
            $originalWidth = $img->width();
            $originalHeight = $img->height();
            
            Log::info("Original image dimensions: {$originalWidth}x{$originalHeight}");
            
            // Scale down much more aggressively - Claude API recommends max 1568 pixels on any side
            // But we'll go even smaller to reduce token usage significantly
            if ($originalWidth > $originalHeight) {
                $img = $img->scale(width: 384); // Much smaller: 384px max width
            } else {
                $img = $img->scale(height: 384); // Much smaller: 384px max height
            }
            
            Log::info("Resized image dimensions: {$img->width()}x{$img->height()}");

            // Convert to JPG with much lower quality to minimize base64 size
            return $img->toJpeg(45); // Much lower quality: 45% instead of 60%
        } catch (\Exception $e) {
            throw new \Exception('Failed to process image: ' . $e->getMessage());
        }
    }

    /**
     * Store the processed image and return the path.
     *
     * @param  \Intervention\Image\Interfaces\EncodedImageInterface  $processedImage
     * @return string
     */
    private function storeImage($processedImage)
    {
        // Generate a unique filename
        $filename = 'outfits/' . uniqid() . '.jpg';

        try {
            // Make sure the outfits directory exists
            if (!Storage::disk('public')->exists('outfits')) {
                Storage::disk('public')->makeDirectory('outfits');
            }

            // Store the image in the public disk
            // EncodedImage in Intervention v3 can be used directly as binary data
            $saved = Storage::disk('public')->put($filename, (string) $processedImage);

            if (!$saved) {
                throw new \Exception('Failed to save image to storage');
            }

            // Get the absolute URL for the image
            $url = asset('storage/' . $filename); // Using Laravel's asset helper

            return $url;
        } catch (\Exception $e) {
            throw new \Exception('Failed to store image: ' . $e->getMessage());
        }
    }

    /**
     * REMOVED: Mock analysis data method.
     * We now return proper errors instead of misleading fallback data.
     * This ensures users see real error messages when AI service fails.
     */
    private function getMockAnalysisData()
    {
        return [
            'insights' => [
                'overall_appeal' => [
                    'confidence_rating' => 0.85,
                    'flattering_assessment' => 'This outfit looks polished and put-together! The proportions work beautifully and create a confident, approachable impression.',
                    'standout_positives' => [
                        'Great proportional balance between top and bottom',
                        'Clean, sophisticated color coordination',
                        'Timeless style that won\'t go out of fashion'
                    ],
                    'first_impression' => 'Effortlessly stylish and confident'
                ],
                'body_flattering' => [
                    'silhouette_rating' => 0.8,
                    'enhances_features' => [
                        'Creates a balanced, proportional silhouette',
                        'Flattering fit that\'s neither too tight nor too loose'
                    ],
                    'proportions_assessment' => 'The outfit creates excellent proportional balance with pieces that complement your body shape',
                    'fit_issues' => []
                ],
                'colors' => [
                    'primary' => [
                        'name' => 'Black',
                        'hex' => '#000000'
                    ],
                    'secondary' => [
                        [
                            'name' => 'White',
                            'hex' => '#FFFFFF'
                        ],
                        [
                            'name' => 'Gray',
                            'hex' => '#808080'
                        ]
                    ],
                    'harmony_rating' => 0.9,
                    'skin_compatibility' => 'The monochrome palette is universally flattering and creates a sophisticated look',
                    'color_confidence' => 'Excellent - classic color combination that always works'
                ],
                'occasion_appropriateness' => [
                    'suitable_occasions' => ['Casual outings', 'Everyday wear', 'Weekend activities', 'Coffee dates'],
                    'formality_level' => 'smart-casual',
                    'appropriateness_rating' => 0.9,
                    'context_notes' => 'Versatile enough for most casual settings, easily dressed up or down'
                ],
                'style_personality' => [
                    'style_category' => 'Modern Minimalist',
                    'personality_expression' => 'Confident, understated elegance with attention to quality over trends',
                    'authenticity_rating' => 0.85,
                    'trend_relevance' => 'timeless'
                ]
            ],
            'suggestions' => [
                [
                    'category' => 'quick_wins',
                    'priority' => 'high',
                    'text' => 'Add a statement watch or simple jewelry to elevate the look instantly'
                ],
                [
                    'category' => 'styling_tweaks',
                    'priority' => 'medium',
                    'text' => 'Try tucking in the top or adding a belt to define the waistline for variety'
                ],
                [
                    'category' => 'missing_elements',
                    'priority' => 'medium',
                    'text' => 'A structured blazer or denim jacket would add versatility for different occasions'
                ],
                [
                    'category' => 'confidence_boosters',
                    'priority' => 'high',
                    'text' => 'Your outfit foundation is solid - stand tall and own this classic, polished look!'
                ]
            ]
        ];
    }
}

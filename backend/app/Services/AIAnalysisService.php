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

            Log::info('Starting Claude AI analysis for outfit image');

            // Call Claude AI API for analysis - this will throw an exception if no outfit is detected
            try {
                $analysisResults = $this->callClaudeAI($base64Image);
                Log::info('Claude API analysis completed successfully');

                return [
                    'success' => true,
                    'image_path' => $imagePath,
                    'insights' => $analysisResults['insights'],
                    'suggestions' => $analysisResults['suggestions'],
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

                // For other API errors, log and fall back to mock data
                Log::error('Claude API error: ' . $apiError->getMessage(), [
                    'file' => $apiError->getFile(),
                    'line' => $apiError->getLine(),
                ]);

                Log::warning('Falling back to mock data due to Claude API error');
                $mockData = $this->getMockAnalysisData();
                return [
                    'success' => true, // Still mark as success since we're returning mock data
                    'image_path' => $imagePath ?? url('/images/placeholder.jpg'),
                    'insights' => $mockData['insights'],
                    'suggestions' => $mockData['suggestions'],
                    'is_mock_data' => true // Flag to indicate this is mock data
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
     * Call Claude AI API for outfit analysis.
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
            'max_tokens' => 1024,
            'messages' => [
                [
                    'role' => 'user',
                    'content' => [
                        [
                            'type' => 'text',
                            'text' => 'First, verify if this image contains a fashion outfit or clothing items. If no clothing or outfit is present, respond ONLY with the exact text "NOT_AN_OUTFIT".
        
        If a fashion outfit IS present in the image, analyze it as a fashion designer and fashion advocate.
                            
        Please provide:
        
        1. Fit Analysis:
           - How well the clothes fit the person
           - Any issues with tightness, looseness, length, etc.
           - Suggestions for better fit if needed
        
        2. Color Matching Assessment:
           - Evaluate if the colors in the outfit complement each other
           - Identify the primary and secondary colors
           - Comment on the harmony and contrast of the color palette
           - Suggest alternative color combinations if appropriate
        
        3. Style Evaluation:
           - Identify the style category (casual, formal, business, etc.)
           - Assess the formality level and suitable occasions
           - Identify notable fashion elements or trends present
        
        4. Improvement Suggestions:
           - Specific actionable recommendations to enhance the outfit
           - Potential accessories that could complement the look
           - Alternative styling options using the same pieces
        
        Your response MUST be ONLY a valid JSON object with NO additional text, NO markdown formatting, and NO code blocks.
        Format the response exactly like this JSON structure:
        {
            "insights": {
                "fit": {
                    "overall_assessment": "brief overall fit assessment",
                    "details": [
                        "specific observation about fit of item 1",
                        "specific observation about fit of item 2"
                    ]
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
                    "palette": "color_palette_description",
                    "harmony_rating": 0.85,
                    "harmony_assessment": "brief assessment of color harmony"
                },
                "style": {
                    "category": "style_category",
                    "formality": "formality_level",
                    "occasion": "suitable_occasion",
                    "elements": ["element1", "element2"]
                },
                "trends": [
                    {
                        "name": "trend_name",
                        "match": 0.8,
                        "seasonality": "current/upcoming/past"
                    }
                ]
            },
            "suggestions": [
                {
                    "type": "fit_improvement",
                    "text": "detailed suggestion about improving fit"
                },
                {
                    "type": "color_improvement",
                    "text": "detailed suggestion about improving color coordination"
                },
                {
                    "type": "accessory_recommendation",
                    "text": "detailed suggestion about accessories to add"
                },
                {
                    "type": "alternative_styling",
                    "text": "suggestion on alternative ways to style these pieces"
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

        try {
            // Log the API request details (without the base64 image)
            $logPayload = $payload;
            $logPayload['messages'][0]['content'][1]['source']['data'] = '[BASE64_IMAGE_DATA]';
            Log::info('Claude API Request: ' . json_encode($logPayload));

            Log::debug('Making HTTP request to Claude API...');

            $response = Http::withHeaders([
                'x-api-key' => $apiKey,
                'anthropic-version' => '2023-06-01',
                'Content-Type' => 'application/json'
            ])->timeout(30)->post($this->claudeApiEndpoint, $payload);

            Log::debug('Claude API HTTP response status: ' . $response->status());

            if ($response->failed()) {
                Log::error('Claude API request failed with status code: ' . $response->status());
                Log::error('Response body: ' . $response->body());
                throw new \Exception('Claude API request failed: ' . $response->body());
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

            // More robust JSON extraction logic
            // First, clean the string of any potential formatting issues
            $jsonString = preg_replace('/^```(json)?|```$|\n\s*```\s*$/', '', $responseText);
            $jsonString = trim($jsonString);

            // Use regex to extract JSON object - this handles cases where there might be text before/after the JSON
            if (preg_match('/({[\s\S]*})/', $jsonString, $matches)) {
                $jsonString = $matches[1];
            }

            // Log the extracted JSON for debugging
            Log::debug('Extracted JSON: ' . $jsonString);

            // Try decoding as is
            $analysisData = json_decode($jsonString, true);

            // If JSON decoding fails, try to repair common issues
            if (json_last_error() !== JSON_ERROR_NONE) {
                Log::warning('First JSON decode attempt failed: ' . json_last_error_msg());

                // Fix common issues with Claude's JSON output
                // 1. Replace single quotes with double quotes
                $jsonString = str_replace("'", '"', $jsonString);
                // 2. Ensure property names are quoted properly
                $jsonString = preg_replace('/([{,])\s*(\w+)\s*:/', '$1"$2":', $jsonString);

                // Try decoding again
                $analysisData = json_decode($jsonString, true);

                // If still failing, use a fallback
                if (json_last_error() !== JSON_ERROR_NONE) {
                    Log::error('JSON decode error after repair attempt: ' . json_last_error_msg() . ' - JSON: ' . $jsonString);
                    throw new \Exception('Failed to parse JSON from Claude API: ' . json_last_error_msg());
                }
            }

            Log::info('Claude API analysis completed successfully');
            return $analysisData;
        } catch (\Exception $e) {
            Log::error('Claude API exception: ' . $e->getMessage() . ' (File: ' . $e->getFile() . ', Line: ' . $e->getLine() . ')');
            Log::error('Stack trace: ' . $e->getTraceAsString());
            throw new \Exception('Claude API error: ' . $e->getMessage());
        }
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

            // Optimize the image using Intervention Image
            $manager = new ImageManager(new Driver());
            $img = $manager->read($image)
                ->scale(width: 1024);

            // In Intervention Image v3, we need to use encoder objects
            return $img->toJpeg(80); // Convert to JPG and set quality to 80%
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
     * Get mock analysis data for fallback when API fails.
     *
     * @return array
     */
    private function getMockAnalysisData()
    {
        return [
            'insights' => [
                'fit' => [
                    'overall_assessment' => 'The outfit demonstrates good proportional fit with clothes that complement your body shape. The pieces sit well and create a flattering silhouette.',
                    'details' => [
                        'The top fits comfortably across the shoulders and chest',
                        'The pants have appropriate length and waist placement',
                        'Overall proportions work well together'
                    ]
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
                    'palette' => 'Monochrome',
                    'harmony' => 0.9
                ],
                'style' => [
                    'category' => 'Casual',
                    'formality' => 'Relaxed',
                    'occasion' => 'Everyday wear',
                    'vibe' => 'Modern minimalist',
                    'elements' => [
                        'T-shirt',
                        'Jeans',
                        'Minimal accessories'
                    ]
                ],
                'trends' => [
                    [
                        'name' => 'Minimalist aesthetic',
                        'match' => 0.85,
                        'seasonality' => 'current'
                    ],
                    [
                        'name' => 'Monochrome styling',
                        'match' => 0.9,
                        'seasonality' => 'current'
                    ]
                ]
            ],
            'suggestions' => [
                [
                    'type' => 'fit_improvement',
                    'text' => 'The current fit looks great! Consider tailoring for an even more polished appearance if needed.'
                ],
                [
                    'type' => 'improvement',
                    'text' => 'Consider adding a statement accessory like a bright-colored bag or bold jewelry for a pop of color.'
                ],
                [
                    'type' => 'improvement',
                    'text' => 'Layering with different textures would add visual interest to this monochrome outfit.'
                ],
                [
                    'type' => 'improvement',
                    'text' => 'Try pairing with chunky boots or fashionable sneakers to complete the look.'
                ]
            ]
        ];
    }
}

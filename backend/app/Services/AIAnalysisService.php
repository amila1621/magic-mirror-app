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
            
            // Store the optimized image
            $imagePath = $this->storeImage($optimizedImage);
            
            // Get the base64 encoded image for Claude API
            $base64Image = base64_encode($optimizedImage->toString());
            
            Log::info('Starting Claude AI analysis for outfit image');
            
            // Call Claude AI API for analysis
            try {
                $analysisResults = $this->callClaudeAI($base64Image);
                Log::info('Claude API analysis completed successfully');
                
                return [
                    'image_path' => $imagePath,
                    'insights' => $analysisResults['insights'],
                    'suggestions' => $analysisResults['suggestions'],
                ];
            } catch (\Exception $apiError) {
                // Specifically log Claude API errors
                Log::error('Claude API error: ' . $apiError->getMessage(), [
                    'file' => $apiError->getFile(),
                    'line' => $apiError->getLine(),
                ]);
                
                // If Claude API fails, fall back to mock data
                Log::warning('Falling back to mock data due to Claude API error');
                $mockData = $this->getMockAnalysisData();
                return [
                    'image_path' => $imagePath ?? url('/images/placeholder.jpg'),
                    'insights' => $mockData['insights'],
                    'suggestions' => $mockData['suggestions'],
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
                            'text' => 'Analyze this outfit image and provide detailed fashion insights. Include: 
    1. Color analysis (primary color, secondary colors, color harmony)
    2. Style categorization (casual, formal, business, etc.)
    3. Trend analysis (current trends matched)
    4. Style elements identification
    5. Improvement suggestions
    
    Your response MUST be ONLY a valid JSON object with NO additional text, NO markdown formatting, and NO code blocks.
    Format the response exactly like this JSON structure:
    {
        "insights": {
            "colors": {
                "primary": "color_name",
                "secondary": ["color1", "color2"],
                "palette": "season_palette",
                "harmony": 0.85
            },
            "style": {
                "category": "style_category",
                "formality": "formality_level",
                "occasion": "suitable_occasion",
                "vibe": "outfit_vibe",
                "elements": ["element1", "element2"]
            },
            "trends": [
                {
                    "name": "trend_name",
                    "match": 0.8,
                    "seasonality": "current"
                }
            ]
        },
        "suggestions": [
            {
                "type": "improvement",
                "text": "suggestion text goes here"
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
            
            // Extract the JSON from the response
            $jsonString = $data['content'][0]['text'];

            // Add debug logging to see what Claude is returning
            Log::debug('Raw Claude response text: ' . $jsonString);

            // More robust JSON extraction logic
            // First, clean the string of any potential formatting issues
            $jsonString = preg_replace('/^```(json)?|```$|\n\s*```\s*$/', '', $jsonString);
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
     * @return \Intervention\Image\Interfaces\ImageInterface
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
     * @param  \Intervention\Image\Interfaces\ImageInterface  $processedImage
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
            $saved = Storage::disk('public')->put($filename, $processedImage->toString());
            
            if (!$saved) {
                throw new \Exception('Failed to save image to storage');
            }
            
            // Get the absolute URL for the image
            $url = url(Storage::disk('public')->url($filename));
            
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
                'colors' => [
                    'primary' => 'Black',
                    'secondary' => ['White', 'Gray'],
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
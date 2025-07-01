<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Cache;

class AIChatService
{
    protected $claudeApiEndpoint = 'https://api.anthropic.com/v1/messages';
    protected $apiKey;
    protected $model;

    public function __construct()
    {
        $this->apiKey = config('services.claude.api_key', env('CLAUDE_API_KEY'));
        $this->model = config('services.claude.model', env('CLAUDE_MODEL'));
    }

    /**
     * Discuss outfit analysis with AI
     *
     * @param array $outfitData
     * @param string $userMessage
     * @param array $conversationHistory
     * @return array
     */
    public function discussAnalysis($outfitData, $userMessage, $conversationHistory = [])
    {
        // Validate outfit data structure
        if (empty($outfitData)) {
            Log::warning('Empty outfit data provided to discussAnalysis');
            return [
                'success' => false,
                'message' => 'No outfit data available for analysis discussion.'
            ];
        }

        $context = $this->buildFashionContext($outfitData);
        
        // Build conversation messages
        $messages = [];
        
        // Add conversation history
        foreach ($conversationHistory as $msg) {
            $messages[] = [
                'role' => $msg['role'],
                'content' => $msg['content']
            ];
        }
        
        // Add current user message with context
        $messages[] = [
            'role' => 'user',
            'content' => $context . "\n\nUser question: " . $userMessage
        ];

        $payload = [
            'model' => $this->model,
            'max_tokens' => 600,
            'messages' => $messages,
            'system' => $this->getFashionExpertPrompt()
        ];

        try {
            Log::info('AI Chat request initiated', [
                'user_message' => $userMessage,
                'conversation_length' => count($conversationHistory),
                'outfit_data_structure' => [
                    'has_insights' => !empty($outfitData['insights']),
                    'has_suggestions' => !empty($outfitData['suggestions']),
                    'data_keys' => array_keys($outfitData)
                ]
            ]);

            $response = Http::withHeaders([
                'x-api-key' => $this->apiKey,
                'anthropic-version' => '2023-06-01',
                'Content-Type' => 'application/json'
            ])->timeout(30)->post($this->claudeApiEndpoint, $payload);

            Log::info('Claude API response status', [
                'status' => $response->status(),
                'success' => $response->successful()
            ]);

            if ($response->successful()) {
                $data = $response->json();
                
                if (!isset($data['content'][0]['text'])) {
                    Log::error('Invalid Claude API response structure', [
                        'response_keys' => array_keys($data),
                        'content_exists' => isset($data['content'])
                    ]);
                    throw new \Exception('Invalid response structure from Claude API');
                }
                
                Log::info('AI Chat response received successfully');
                
                return [
                    'success' => true,
                    'message' => $data['content'][0]['text'],
                    'usage' => $data['usage'] ?? null
                ];
            }

            Log::error('Claude API request failed', [
                'status' => $response->status(),
                'body' => $response->body()
            ]);
            
            throw new \Exception('Claude API request failed: ' . $response->body());
        } catch (\Exception $e) {
            Log::error('AI Chat error', [
                'error' => $e->getMessage(),
                'file' => $e->getFile(),
                'line' => $e->getLine(),
                'api_key_length' => strlen($this->apiKey ?? ''),
                'model' => $this->model
            ]);
            
            return [
                'success' => false,
                'message' => 'I apologize, but I\'m having trouble processing your question right now. Please try again in a moment.'
            ];
        }
    }

    /**
     * Build fashion context from outfit data
     *
     * @param array $outfitData
     * @return string
     */
    private function buildFashionContext($outfitData)
    {
        $context = "FASHION ANALYSIS CONTEXT:\n";
        
        if (isset($outfitData['insights'])) {
            $insights = $outfitData['insights'];
            
            // Style information
            if (isset($insights['style'])) {
                $context .= "Style Category: " . ($insights['style']['category'] ?? 'Unknown') . "\n";
                $context .= "Style Elements: " . implode(', ', $insights['style']['elements'] ?? []) . "\n";
                $context .= "Formality Level: " . ($insights['style']['formality'] ?? 'Unknown') . "\n";
                $context .= "Best Occasions: " . ($insights['style']['occasion'] ?? 'Unknown') . "\n";
            }
            
            // Color analysis
            if (isset($insights['colors'])) {
                $context .= "Primary Color: " . ($insights['colors']['primary'] ?? 'Unknown') . "\n";
                $context .= "Color Palette: " . implode(', ', $insights['colors']['secondary'] ?? []) . "\n";
                $context .= "Color Harmony: " . (($insights['colors']['harmony_rating'] ?? 0) * 100) . "%\n";
            }
            
            // Fit assessment
            if (isset($insights['fit'])) {
                $context .= "Fit Assessment: " . ($insights['fit']['overall_assessment'] ?? 'Not assessed') . "\n";
                if (isset($insights['fit']['details']) && is_array($insights['fit']['details'])) {
                    $context .= "Fit Details: " . implode('; ', $insights['fit']['details']) . "\n";
                }
            }
            
            // Trends
            if (isset($insights['trends']) && is_array($insights['trends'])) {
                $trendNames = array_map(function($trend) {
                    return $trend['name'] . ' (' . ($trend['match'] * 100) . '% match)';
                }, $insights['trends']);
                $context .= "Current Trends: " . implode(', ', $trendNames) . "\n";
            }
        }
        
        // Add suggestions
        if (isset($outfitData['suggestions']) && is_array($outfitData['suggestions'])) {
            $suggestions = array_map(function($suggestion) {
                return is_array($suggestion) ? ($suggestion['text'] ?? $suggestion) : $suggestion;
            }, $outfitData['suggestions']);
            $context .= "Previous Suggestions: " . implode('; ', $suggestions) . "\n";
        }

        // Add additional context
        if (isset($outfitData['tags']) && is_array($outfitData['tags'])) {
            $context .= "Tags: " . implode(', ', $outfitData['tags']) . "\n";
        }

        if (isset($outfitData['occasion'])) {
            $context .= "Occasion: " . $outfitData['occasion'] . "\n";
        }

        if (isset($outfitData['is_favorite']) && $outfitData['is_favorite']) {
            $context .= "This is one of the user's favorite outfits.\n";
        }
        
        return $context;
    }

    /**
     * Get fashion expert system prompt
     *
     * @return string
     */
    private function getFashionExpertPrompt()
    {
        return "You are an expert fashion consultant and stylist with deep knowledge of color theory, style principles, body types, current trends, and fashion history. 

Your role is to help users understand their outfit analysis and provide personalized fashion advice. Be conversational, encouraging, and specific in your recommendations.

Guidelines:
- Reference the provided analysis context in your responses
- Explain fashion concepts in accessible terms
- Provide actionable, specific advice
- Be positive and constructive
- Consider different body types, occasions, and personal style preferences
- Suggest specific items, colors, or styling techniques when appropriate
- Keep responses concise but informative (under 500 words)
- Ask follow-up questions to better understand their style goals
- Use a friendly, professional tone
- Focus on helping users feel confident and stylish

Always start your response by acknowledging what you've observed about their outfit, then provide helpful insights and suggestions.";
    }

    /**
     * Generate quick suggestion prompts
     *
     * @param array $outfitData
     * @return array
     */
    public function generateQuickSuggestions($outfitData)
    {
        $suggestions = [
            "What specific improvements would work best for my body type?",
            "How can I style this outfit for different occasions?",
            "What accessories would complement this look?",
            "Are there alternative color combinations I should try?",
            "How does this outfit reflect current fashion trends?"
        ];

        // Add context-specific suggestions based on outfit data
        if (isset($outfitData['insights']['style']['category'])) {
            $category = $outfitData['insights']['style']['category'];
            if (strtolower($category) === 'casual') {
                $suggestions[] = "How can I dress up this casual look?";
            } elseif (strtolower($category) === 'formal') {
                $suggestions[] = "How can I make this formal outfit more versatile?";
            }
        }

        if (isset($outfitData['insights']['colors']['harmony_rating']) && $outfitData['insights']['colors']['harmony_rating'] < 0.7) {
            $suggestions[] = "How can I improve the color coordination?";
        }

        if (isset($outfitData['insights']['fit']['overall_assessment'])) {
            $suggestions[] = "Any tips for better fit and proportions?";
        }

        return array_slice($suggestions, 0, 5); // Return max 5 suggestions
    }

    /**
     * Generate conversation starter
     *
     * @param array $outfitData
     * @return string
     */
    public function generateConversationStarter($outfitData)
    {
        $insights = $outfitData['insights'] ?? [];
        
        $starters = [
            "Hi! I've analyzed your outfit and I'm here to help with any questions you have about style, colors, or fit.",
            "Hello! Your outfit analysis is complete. What would you like to discuss about your look?",
            "Hey there! I can help you understand your style analysis better. What catches your interest most?"
        ];

        // Add context-specific starters
        if (isset($insights['style']['category'])) {
            $category = $insights['style']['category'];
            $starters[] = "I see you're going for a {$category} look! What questions do you have about this style?";
        }

        if (isset($insights['colors']['harmony_rating']) && $insights['colors']['harmony_rating'] > 0.8) {
            $starters[] = "Your color coordination looks great! Want to explore more about color theory or styling tips?";
        }

        return $starters[array_rand($starters)];
    }
}

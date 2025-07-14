# AI Discussion Feature - Testing Guide

## Testing Steps

### 1. Backend API Testing

Test the chat endpoints using the backend test.html file:

**URL:** `http://localhost:8000/test`

#### Test Chat Discussion:
```javascript
// After login and outfit analysis, test chat
async function testChat() {
    const outfitId = "YOUR_OUTFIT_ID"; // Replace with actual outfit ID
    
    const response = await fetch(`${API_BASE_URL}/chat/discuss`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${authToken}`,
            'Accept': 'application/json'
        },
        body: JSON.stringify({
            outfit_id: outfitId,
            message: "What do you think about this outfit?",
            conversation_history: []
        }),
    });
    
    const data = await response.json();
    console.log('Chat Response:', data);
}
```

#### Test Conversation Starter:
```javascript
async function testConversationStarter() {
    const outfitId = "YOUR_OUTFIT_ID";
    
    const response = await fetch(`${API_BASE_URL}/chat/starter/${outfitId}`, {
        headers: {
            'Authorization': `Bearer ${authToken}`,
            'Accept': 'application/json'
        }
    });
    
    const data = await response.json();
    console.log('Starter Response:', data);
}
```

### 2. Frontend Testing

#### In OutfitDetailsScreen:
1. Navigate to any outfit details
2. Look for the chat icon (💬) in the action buttons overlay
3. Tap the chat icon
4. Verify the AI Chat Modal opens
5. Try sending a message about the outfit

#### In InsightsScreen:
1. Take a photo and analyze an outfit
2. On the insights/results screen, look for "Discuss with AI" button
3. Tap the button
4. Verify the AI Chat Modal opens
5. Try asking questions about the analysis

### 3. Expected Behavior

#### Chat Modal Features:
- ✅ Modal opens with a welcome message
- ✅ Quick suggestion buttons appear
- ✅ Users can type custom messages
- ✅ AI responds with contextual fashion advice
- ✅ Conversation history is maintained
- ✅ Modal can be closed and reopened

#### AI Responses Should Include:
- Fashion advice based on the outfit analysis
- Color coordination suggestions
- Style recommendations
- Occasion-appropriate feedback
- Fit and styling tips

### 4. Troubleshooting

#### Common Issues:
1. **Chat modal doesn't open:** Check console for import errors
2. **API errors:** Verify backend routes are properly set up
3. **No AI response:** Check Claude API key configuration
4. **Missing outfit data:** Ensure outfit ID is being passed correctly

#### Debug Commands:
```javascript
// Check if chat API is working
console.log('Testing chat API...');
import { chatApi } from '../api';
chatApi.discussOutfit(outfitId, "Hello", [])
  .then(response => console.log('Success:', response))
  .catch(error => console.error('Error:', error));
```

### 5. Configuration Check

Ensure these environment variables are set in your Laravel backend:
```
CLAUDE_API_KEY=your_claude_api_key
CLAUDE_MODEL=claude-3-haiku-20240307
```

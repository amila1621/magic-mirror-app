# Migration from Redux to Zustand: Documentation

## Overview
This document outlines the migration from Redux to Zustand for state management in the Fashion Insight App. The migration was completed on April 23, 2025.

## Why Zustand?
Zustand offers several advantages over Redux:
- Simpler API with less boilerplate
- No need for provider components
- Better performance with automatic memoization
- Easier to maintain and scale
- Smaller bundle size
- Better TypeScript support

## Stores Structure
The application now uses the following Zustand stores:

### Auth Store
Located at: `/src/store/zustand/authStore.js`
Manages:
- User authentication state
- Login/registration
- User profile data
- Token management

Usage example:
```javascript
import { useAuthStore } from '../store/zustand';

const MyComponent = () => {
  const { user, isLoggedIn, loginStart, loginSuccess, logout } = useAuthStore();
  
  // Use these values and functions in your component
};
```

### Outfit Store
Located at: `/src/store/zustand/outfitStore.js`
Manages:
- User's outfits collection
- Saved outfits (lookbook)
- Outfit-related operations

Usage example:
```javascript
import { useOutfitStore } from '../store/zustand';

const MyComponent = () => {
  const { outfits, savedOutfits, addOutfit, saveOutfit } = useOutfitStore();
  
  // Use these values and functions in your component
};
```

### Insights Store
Located at: `/src/store/zustand/insightsStore.js`
Manages:
- Fashion insights and analysis
- Style recommendations
- Analysis history

Usage example:
```javascript
import { useInsightsStore } from '../store/zustand';

const MyComponent = () => {
  const { insights, currentInsight, addInsight } = useInsightsStore();
  
  // Use these values and functions in your component
};
```

## Persistence
All stores use AsyncStorage for persistence, ensuring that user data is preserved between app sessions.

## Best Practices

### Accessing Store Values
Use destructuring to only access what you need:
```javascript
// Good practice
const { user } = useAuthStore();

// Avoid excessive reads
const authStore = useAuthStore();
```

### Updating Store State
Always use the store actions to update state:
```javascript
// Good - use the action
const { updateUser } = useAuthStore();
updateUser({ name: 'New Name' });

// Bad - don't manipulate state directly
const authStore = useAuthStore();
authStore.user.name = 'New Name';
```

### Using Selectors
For performance optimization, use selectors when you need specific parts of state:
```javascript
const isLoggedIn = useAuthStore(state => state.isLoggedIn);
```

### Managing Side Effects
For API calls or other side effects, create functions outside the store that use the store actions:
```javascript
const fetchUserData = async (userId) => {
  const { setLoading, updateUser, setError } = useAuthStore.getState();
  
  setLoading(true);
  try {
    const response = await api.getUserData(userId);
    updateUser(response.data);
  } catch (error) {
    setError(error.message);
  } finally {
    setLoading(false);
  }
};
```

## Adding New Stores
To add a new store:
1. Create a new file in the `/src/store/zustand/` directory
2. Export the store from the index file
3. Use the persist middleware if you need persistence
4. Follow the pattern of state + actions

## Testing
For testing components that use Zustand stores:
- Create test utilities that provide mock store values
- Reset store state between tests
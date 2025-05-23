# AppHeader Component

A reusable header component that provides consistent styling and behavior across the app.

## Features

- Consistent header design across all screens
- Customizable back button
- Flexible right-side actions
- Consistent typography and spacing
- Safe area handling
- Theme support with customizable colors

## Basic Usage

```jsx
import { AppHeader } from '../../components/common';

// Basic header with title and back button
<AppHeader
  title="Screen Title"
  onBackPress={() => navigation.goBack()}
/>
```

## Props

| Prop | Type | Default | Description |
|------|------|---------|-------------|
| `title` | string | required | The title text displayed in the center |
| `onBackPress` | function | required | Callback function when back button is pressed |
| `showBackButton` | boolean | `true` | Whether to show the back button |
| `rightComponent` | React.ReactNode | `null` | Optional component to display on the right side |
| `backgroundColor` | string | `COLORS.primary` | Background color of the header |
| `titleColor` | string | `COLORS.white` | Color of the title text |
| `backButtonColor` | string | `COLORS.white` | Color of the back button icon |
| `style` | object | `{}` | Additional styles for the header container |
| `safeAreaStyle` | object | `{}` | Additional styles for the safe area container |

## Examples

### Basic Header
```jsx
<AppHeader
  title="Change Password"
  onBackPress={() => navigation.goBack()}
/>
```

### Header with Right Action
```jsx
<AppHeader
  title="Your History"
  onBackPress={() => navigation.goBack()}
  rightComponent={
    <TouchableOpacity onPress={handleFilter}>
      <FilterIcon size={24} color={COLORS.white} />
    </TouchableOpacity>
  }
/>
```

### Header without Back Button
```jsx
<AppHeader
  title="Main Screen"
  showBackButton={false}
  rightComponent={
    <TouchableOpacity onPress={handleSettings}>
      <SettingsIcon size={24} color={COLORS.white} />
    </TouchableOpacity>
  }
/>
```

### Custom Styled Header
```jsx
<AppHeader
  title="Special Screen"
  onBackPress={() => navigation.goBack()}
  backgroundColor={COLORS.secondary}
  titleColor={COLORS.text.primary}
  backButtonColor={COLORS.text.primary}
  style={{ paddingBottom: 30 }}
/>
```

## Implementation Notes

- The component uses SafeAreaView to handle status bar spacing
- The header has a fixed height structure with flexible left, center, and right sections
- The back button area and right component area have consistent widths (60px) for balanced layout
- The center section (title) uses flex: 1 to take up remaining space
- All touch targets are at least 40x40px for accessibility

## Migration from Old Headers

Replace this pattern:
```jsx
<SafeAreaView style={styles.container}>
  <View style={styles.header}>
    <TouchableOpacity 
      style={styles.backButton}
      onPress={() => navigation.goBack()}
    >
      <BackIcon size={24} color={COLORS.white} />
    </TouchableOpacity>
    <Text style={styles.headerTitle}>Screen Title</Text>
    <View style={{ width: 30 }} />
  </View>
  {/* rest of content */}
</SafeAreaView>
```

With this:
```jsx
<View style={styles.container}>
  <AppHeader
    title="Screen Title"
    onBackPress={() => navigation.goBack()}
  />
  {/* rest of content */}
</View>
```

And remove these styles:
- `header`
- `backButton`
- `headerTitle`
- SafeAreaView container styles related to header

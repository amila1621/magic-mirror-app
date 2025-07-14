import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { AppHeader } from '../common/AppHeader';

// Mock navigation
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({
    navigate: mockNavigate,
    goBack: mockGoBack,
  }),
}));

describe('AppHeader', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders with title correctly', () => {
    const { getByText } = render(
      <AppHeader title="Test Title" />
    );

    expect(getByText('Test Title')).toBeTruthy();
  });

  it('renders back button when showBackButton is true', () => {
    const { getByTestId } = render(
      <AppHeader title="Test Title" showBackButton={true} />
    );

    expect(getByTestId('back-button')).toBeTruthy();
  });

  it('calls goBack when back button is pressed', () => {
    const { getByTestId } = render(
      <AppHeader title="Test Title" showBackButton={true} />
    );

    fireEvent.press(getByTestId('back-button'));
    expect(mockGoBack).toHaveBeenCalled();
  });

  it('renders custom right component', () => {
    const CustomRightComponent = () => <Text testID="custom-right">Custom</Text>;
    
    const { getByTestId } = render(
      <AppHeader 
        title="Test Title" 
        rightComponent={<CustomRightComponent />}
      />
    );

    expect(getByTestId('custom-right')).toBeTruthy();
  });

  it('applies custom background color', () => {
    const { getByTestId } = render(
      <AppHeader 
        title="Test Title" 
        backgroundColor="#FF0000"
        testID="header-container"
      />
    );

    const headerContainer = getByTestId('header-container');
    expect(headerContainer.props.style).toEqual(
      expect.objectContaining({
        backgroundColor: '#FF0000',
      })
    );
  });

  it('applies custom title color', () => {
    const { getByText } = render(
      <AppHeader 
        title="Test Title" 
        titleColor="#00FF00"
      />
    );

    const titleElement = getByText('Test Title');
    expect(titleElement.props.style).toEqual(
      expect.objectContaining({
        color: '#00FF00',
      })
    );
  });

  it('handles custom onBackPress', () => {
    const mockOnBackPress = jest.fn();
    
    const { getByTestId } = render(
      <AppHeader 
        title="Test Title" 
        showBackButton={true}
        onBackPress={mockOnBackPress}
      />
    );

    fireEvent.press(getByTestId('back-button'));
    expect(mockOnBackPress).toHaveBeenCalled();
    expect(mockGoBack).not.toHaveBeenCalled();
  });

  it('does not render back button when showBackButton is false', () => {
    const { queryByTestId } = render(
      <AppHeader title="Test Title" showBackButton={false} />
    );

    expect(queryByTestId('back-button')).toBeNull();
  });
});
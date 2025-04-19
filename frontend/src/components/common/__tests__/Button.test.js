// frontend/src/components/common/__tests__/Button.test.js
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import Button from '../Button';

describe('Button Component', () => {
  test('renders correctly with text', () => {
    const { getByText } = render(<Button text="Test Button" />);
    expect(getByText('Test Button')).toBeTruthy();
  });

  test('calls onPress when pressed', () => {
    const onPressMock = jest.fn();
    const { getByText } = render(
      <Button text="Press Me" onPress={onPressMock} />
    );
    
    fireEvent.press(getByText('Press Me'));
    expect(onPressMock).toHaveBeenCalledTimes(1);
  });

  test('handles disabled state', () => {
    const onPressMock = jest.fn();
    const { getByText } = render(
      <Button text="Disabled Button" onPress={onPressMock} disabled={true} />
    );
    
    fireEvent.press(getByText('Disabled Button'));
    expect(onPressMock).not.toHaveBeenCalled();
  });

  test('shows loading indicator when loading', () => {
    const { getByTestId, queryByText } = render(
      <Button text="Loading Button" loading={true} />
    );
    
    // There should be an ActivityIndicator
    expect(getByTestId('loading-indicator')).toBeTruthy();
    // The text should not be visible
    expect(queryByText('Loading Button')).toBeNull();
  });
});
import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { COLORS } from '../constants/colors';
import errorLogger from '../utils/errorLogger';
import Logger from '../utils/logger';
import i18n from '../i18n';

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    // Update state so the next render will show the fallback UI.
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    // Only log in development
    if (__DEV__) {
      Logger.error('Error Boundary caught an error:', error, errorInfo);
    }
    
    this.setState({
      error: error,
      errorInfo: errorInfo
    });

    // Log to error logger (sanitize sensitive data)
    errorLogger.logComponentError(
      error,
      this.props.name || 'ErrorBoundary',
      this.props.componentProps || null,
      errorInfo
    );
  }

  handleRetry = () => {
    // Reset the error state
    this.setState({ hasError: false, error: null, errorInfo: null });
    
    // Call optional retry callback
    if (this.props.onRetry) {
      this.props.onRetry();
    }
  };

  handleReportError = () => {
    // Handle error reporting
    if (this.props.onReportError) {
      this.props.onReportError(this.state.error, this.state.errorInfo);
    } else {
      // Default behavior - you could send to crash reporting service
      Logger.log('Error reported:', this.state.error);
    }
  };

  render() {
    if (this.state.hasError) {
      // Custom fallback UI
      if (this.props.fallback) {
        return this.props.fallback(this.state.error, this.state.errorInfo, this.handleRetry);
      }

      // Default fallback UI
      return (
        <View style={styles.container}>
          <View style={styles.errorContainer}>
            <Text style={styles.errorTitle}>{i18n.t('common.error')}</Text>
            <Text style={styles.errorMessage}>
              {this.props.showDetails && this.state.error
                ? this.state.error.toString()
                : i18n.t('common.error')}
            </Text>
            
            <View style={styles.buttonContainer}>
              <TouchableOpacity
                style={[styles.button, styles.primaryButton]}
                onPress={this.handleRetry}
              >
                <Text style={styles.primaryButtonText}>{i18n.t('common.retry')}</Text>
              </TouchableOpacity>
              
              <TouchableOpacity
                style={[styles.button, styles.secondaryButton]}
                onPress={this.handleReportError}
              >
                <Text style={styles.secondaryButtonText}>Report Error</Text>
              </TouchableOpacity>
            </View>

            {this.props.showDetails && __DEV__ && (
              <View style={styles.detailsContainer}>
                <Text style={styles.detailsTitle}>Error Details (Development Only):</Text>
                <Text style={styles.detailsText}>{this.state.error && this.state.error.toString()}</Text>
                <Text style={styles.detailsText}>
                  {this.state.errorInfo && this.state.errorInfo.componentStack}
                </Text>
              </View>
            )}
          </View>
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.background,
    padding: 20,
  },
  errorContainer: {
    backgroundColor: COLORS.white,
    padding: 20,
    maxWidth: '90%',
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(0,0,0,0.10)',
  },
  errorTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: COLORS.error,
    marginBottom: 10,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  errorMessage: {
    fontSize: 14,
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 22,
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 20,
  },
  button: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 20,
    marginHorizontal: 5,
    alignItems: 'center',
  },
  primaryButton: {
    backgroundColor: COLORS.primary,
  },
  secondaryButton: {
    backgroundColor: 'transparent',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: COLORS.primary,
  },
  primaryButtonText: {
    color: COLORS.white,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  secondaryButtonText: {
    color: COLORS.primary,
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'uppercase',
  },
  detailsContainer: {
    marginTop: 20,
    padding: 15,
    backgroundColor: COLORS.lightGray,
    maxWidth: '100%',
  },
  detailsTitle: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 2,
    color: COLORS.text,
    marginBottom: 10,
    textTransform: 'uppercase',
  },
  detailsText: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 5,
  },
});

export default ErrorBoundary;
import React, { useState, useRef, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  StyleSheet,
  Image,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { chatApi } from '../../api';
import { useTheme } from '../../utils/ThemeContext';

const AIChatModal = ({
  visible,
  onClose,
  outfitId,
  outfitData = null,
  photoBase64 = null,
  photoUri = null,
  onAnalyse = null,   // optional callback — shows "Analyse Outfit" button in photo mode
}) => {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [quickSuggestions, setQuickSuggestions] = useState([]);
  const [isInitializing, setIsInitializing] = useState(false);
  const [initFailed, setInitFailed] = useState(false);
  const scrollViewRef = useRef();

  // Photo preview mode: no outfit_id, using raw base64 image instead
  const isPhotoMode = !outfitId && !!photoBase64;
  // Data-only mode: no outfit_id and no photo — use outfitData for context (e.g. DetailedAnalysisScreen)
  const isDataMode = !outfitId && !photoBase64 && !!outfitData;

  useEffect(() => {
    if (visible && (outfitId || isPhotoMode || isDataMode)) {
      initializeChat();
    } else if (!visible) {
      setMessages([]);
      setInputText('');
      setQuickSuggestions([]);
      setInitFailed(false);
    }
  }, [visible, outfitId, isPhotoMode, isDataMode]);

  const initializeChat = async () => {
    setIsInitializing(true);
    setInitFailed(false);
    try {
      if (isPhotoMode) {
        // When outfitData is also provided (e.g. DetailedAnalysisScreen), use analysis-aware welcome
        if (outfitData) {
          const score = outfitData?.overall_score ?? outfitData?.vibe_score ?? null;
          const welcome = score != null && score < 7
            ? "I've reviewed your outfit analysis and I can see your photo. Not happy with the score? Ask me about your colors, fit, or how to elevate this look."
            : "I've reviewed your full analysis and I can see your photo. Looking great! Ask me anything — styling tips, occasions, or how to build on this look.";
          setMessages([{ role: 'assistant', content: welcome, timestamp: new Date() }]);
          setQuickSuggestions(chatApi.generateQuickSuggestions(outfitData));
        } else {
          setMessages([{
            role: 'assistant',
            content: t('chat.welcome.photo'),
            timestamp: new Date()
          }]);
          setQuickSuggestions([
            t('chat.photoSuggestions.suit'),
            t('chat.photoSuggestions.occasion'),
            t('chat.photoSuggestions.improve'),
            t('chat.photoSuggestions.accessories'),
          ]);
        }
        return;
      }

      if (isDataMode) {
        const score = outfitData?.overall_score ?? outfitData?.vibe_score ?? null;
        const welcome = score != null && score < 7
          ? "I've looked over your detailed analysis. Not where you want to be yet? Let's work on it — ask me about your colors, fit, or how to elevate this look."
          : "I've reviewed your full style breakdown. Your outfit is looking great! Ask me anything — styling tips, occasions, or how to build on this look.";
        setMessages([{
          role: 'assistant',
          content: welcome,
          timestamp: new Date()
        }]);
        setQuickSuggestions(chatApi.generateQuickSuggestions(outfitData));
        return;
      }

      const [starterResponse, suggestionsResponse] = await Promise.all([
        chatApi.getConversationStarter(outfitId),
        chatApi.getQuickSuggestions(outfitId)
      ]);

      if (starterResponse?.success) {
        setMessages([{
          role: 'assistant',
          content: starterResponse.message,
          timestamp: new Date()
        }]);
      }

      if (suggestionsResponse?.success) {
        setQuickSuggestions(suggestionsResponse.suggestions || []);
      }
    } catch (error) {
      console.error('Failed to initialize chat:', error);
      setInitFailed(true);
      setMessages([]);
    } finally {
      setIsInitializing(false);
    }
  };

  const sendMessage = async (messageText = inputText) => {
    if (!messageText.trim() || loading) return;

    const userMessage = {
      role: 'user',
      content: messageText.trim(),
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputText('');
    setLoading(true);

    try {
      // Prepare conversation history for API - filter out empty messages
      const conversationHistory = messages
        .filter(msg => msg.content && msg.content.trim().length > 0)
        .map(msg => ({
          role: msg.role,
          content: msg.content.trim()
        }));

      const response = await chatApi.discussOutfit(
        isPhotoMode ? null : outfitId,
        messageText.trim(),
        conversationHistory,
        outfitData,
        isPhotoMode ? photoBase64 : null
      );

      if (response?.success) {
        const aiMessage = {
          role: 'assistant',
          content: processMirrorResponse(response.response),
          timestamp: new Date()
        };
        setMessages(prev => [...prev, aiMessage]);

        // Update quick suggestions if provided
        if (response.suggestions) {
          setQuickSuggestions(response.suggestions);
        }
      } else {
        // Handle backend error responses
        const errorMsg = response?.message || 'Failed to get AI response';
        console.log('Backend error response:', response);
        throw new Error(errorMsg);
      }
    } catch (error) {
      console.error('Chat error:', error);
      console.log('API Error:', error.responseData || error.message);
      console.log('Error response data:', error.responseData);
      console.log('Error response status:', error.status);
      console.log('Request was sent to:', `/chat/discuss with outfit_id: ${outfitId}`);
      
      let errorContent = t('chat.errors.generic');

      if (error.status === 422) {
        errorContent = t('chat.errors.validation');
      } else if (error.status === 500) {
        errorContent = t('chat.errors.server');
      } else if (error.status === 401) {
        errorContent = t('chat.errors.auth');
      } else if (!error.response && !error.responseData) {
        errorContent = t('chat.errors.network');
      }

      const errorMessage = {
        role: 'assistant',
        content: errorContent,
        timestamp: new Date(),
        isError: true
      };
      setMessages(prev => [...prev, errorMessage]);

      Alert.alert(
        t('chat.errors.connectionTitle'),
        t('chat.errors.connectionBody')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleQuickSuggestion = (suggestion) => {
    sendMessage(suggestion);
  };

  const formatTime = (timestamp) => {
    return timestamp.toLocaleTimeString([], { 
      hour: '2-digit', 
      minute: '2-digit' 
    });
  };

  // Process Mirror's response — strip markdown asterisks, keep line breaks for structure
  const processMirrorResponse = (response) => {
    if (!response) return response;

    return response
      // Strip bold and italic asterisks but keep the text
      .replace(/\*\*(.+?)\*\*/gs, '$1')
      .replace(/__(.+?)__/gs, '$1')
      .replace(/\*(.+?)\*/gs, '$1')
      .replace(/_(.+?)_/gs, '$1')
      // Collapse 3+ newlines to 2 (keep paragraph spacing, avoid huge gaps)
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  };

  const resetChat = () => {
    setInputText('');
    setQuickSuggestions([]);
    if (initFailed || isDataMode || isPhotoMode) {
      initializeChat();
    } else {
      setMessages([{
        role: 'assistant',
        content: t('chat.welcome.reset'),
        timestamp: new Date()
      }]);
    }
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={[styles.container, { backgroundColor: theme.surface }]}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'android' ? 30 : 0}
      >
        {/* Header */}
        <View style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
          <View style={styles.headerLeft}>
            <View style={[styles.aiIndicator, { backgroundColor: theme.primary }]}>
              <Text style={[styles.aiAvatar, { color: theme.white }]}>M</Text>
            </View>
            <Text style={[styles.headerTitle, { color: theme.text.primary }]}>Mirror </Text>
          </View>
          <View style={styles.headerRight}>
            {isPhotoMode && onAnalyse && (
              <TouchableOpacity
                style={[styles.analyseButton, { backgroundColor: theme.primary }]}
                onPress={() => { onClose(); onAnalyse(); }}
              >
                <MaterialCommunityIcons name="magnify-scan" size={15} color={theme.white} style={{ marginRight: 5 }} />
                <Text style={[styles.analyseButtonText, { color: theme.white }]}>{t('chat.quickScore')}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={resetChat}
              style={styles.headerButton}
            >
              <MaterialCommunityIcons name="refresh" size={20} color={theme.text.secondary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onClose}
              style={styles.headerButton}
            >
              <MaterialCommunityIcons name="close" size={24} color={theme.text.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Messages */}
        <ScrollView
          ref={scrollViewRef}
          style={[styles.messagesContainer, { backgroundColor: theme.background }]}
          contentContainerStyle={styles.messagesContent}
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
          onLayout={() => scrollViewRef.current?.scrollToEnd({ animated: false })}
        >
          {/* Photo thumbnail shown in chat when in photo preview mode */}
          {isPhotoMode && photoUri && (
            <View style={styles.photoPreviewContainer}>
              <Image
                source={{ uri: photoUri }}
                style={styles.photoPreviewImage}
                resizeMode="cover"
              />
              <Text style={[styles.photoPreviewLabel, { color: theme.text.secondary, backgroundColor: theme.surface }]}>{t('chat.yourOutfit')}</Text>
            </View>
          )}

          {isInitializing ? (
            <View style={styles.initializingContainer}>
              <ActivityIndicator size="small" color={theme.primary} />
              <Text style={[styles.initializingText, { color: theme.text.secondary }]}>{t('chat.initializing')}</Text>
            </View>
          ) : initFailed ? (
            <View style={styles.initializingContainer}>
              <MaterialCommunityIcons name="wifi-off" size={24} color={theme.error} />
              <Text style={[styles.initializingText, { color: theme.error, marginTop: 8 }]}>
                {t('chat.errors.initFailed')}
              </Text>
            </View>
          ) : (
            messages.map((message, index) => (
              <View 
                key={index} 
                style={[
                  styles.messageContainer,
                  message.role === 'user' ? styles.userMessage : styles.aiMessage
                ]}
              >
                <View style={[
                  styles.messageBubble,
                  message.role === 'user'
                    ? [styles.userBubble, { backgroundColor: theme.primary }]
                    : [styles.aiBubble, { backgroundColor: theme.background, borderColor: theme.border }],
                  message.isError && styles.errorBubble
                ]}>
                  <Text style={[
                    styles.messageText,
                    message.role === 'user'
                      ? [styles.userText, { color: theme.white }]
                      : [styles.aiText, { color: theme.text.primary }],
                    message.isError && { color: theme.error }
                  ]}>
                    {message.content}
                  </Text>
                  <Text style={[
                    styles.messageTime,
                    message.role === 'user'
                      ? [styles.userTimeText, { color: theme.white }]
                      : [styles.aiTimeText, { color: theme.text.secondary }]
                  ]}>
                    {formatTime(message.timestamp)}
                  </Text>
                </View>
              </View>
            ))
          )}

          {loading && (
            <View style={[styles.messageContainer, styles.aiMessage]}>
              <View style={[styles.messageBubble, styles.aiBubble, styles.loadingBubble, { backgroundColor: theme.background, borderColor: theme.border }]}>
                <ActivityIndicator size="small" color={theme.primary} />
                <Text style={[styles.loadingText, { color: theme.text.secondary }]}>{t('chat.typing')}</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Quick Suggestions */}
        {quickSuggestions.length > 0 && messages.length <= 2 && !loading && (
          <View style={[styles.suggestionsContainer, { borderTopColor: theme.border, backgroundColor: theme.surface }]}>
            <Text style={[styles.suggestionsTitle, { color: theme.text.secondary }]}>{t('chat.suggestionsTitle')}</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {quickSuggestions.map((suggestion, index) => (
                <TouchableOpacity
                  key={index}
                  style={[styles.suggestionChip, { backgroundColor: theme.primary + '10', borderColor: theme.primary + '20' }]}
                  onPress={() => handleQuickSuggestion(suggestion)}
                >
                  <Text style={[styles.suggestionText, { color: theme.primary }]} numberOfLines={2}>
                    {suggestion}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Input */}
        <View style={[styles.inputContainer, { borderTopColor: theme.border, backgroundColor: theme.surface }]}>
          <View style={[styles.inputWrapper, { backgroundColor: theme.border }]}>
            <TextInput
              style={[styles.textInput, { color: theme.text.primary }]}
              value={inputText}
              onChangeText={setInputText}
              placeholder={t('chat.placeholder')}
              placeholderTextColor={theme.text.secondary}
              multiline
              maxLength={1000}
              editable={!loading}
              returnKeyType="send"
              onSubmitEditing={() => sendMessage()}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                { backgroundColor: theme.primary },
                (!inputText.trim() || loading) && [styles.sendButtonDisabled, { backgroundColor: theme.muted }]
              ]}
              onPress={() => sendMessage()}
              disabled={!inputText.trim() || loading}
            >
              <MaterialCommunityIcons
                name="send"
                size={20}
                color={(!inputText.trim() || loading) ? theme.text.secondary : theme.white}
              />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: Platform.OS === 'ios' ? 50 : 12,
    borderBottomWidth: 1,
    minHeight: Platform.OS === 'ios' ? 94 : 56,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  aiIndicator: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    borderRadius: 12,
  },
  aiAvatar: {
    fontSize: 16,
    fontWeight: '800',
  },
  headerTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  headerButton: {
    padding: 8,
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 8,
  },
  photoPreviewContainer: {
    alignSelf: 'center',
    marginBottom: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderRadius: 12,
  },
  photoPreviewImage: {
    width: 200,
    height: 240,
  },
  photoPreviewLabel: {
    fontSize: 12,
    textAlign: 'center',
    paddingVertical: 6,
  },
  initializingContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 24,
  },
  initializingText: {
    marginTop: 12,
    fontSize: 14,
    textAlign: 'center',
  },
  messageContainer: {
    marginBottom: 16,
  },
  userMessage: {
    alignItems: 'flex-end',
  },
  aiMessage: {
    alignItems: 'flex-start',
  },
  messageBubble: {
    maxWidth: '85%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
  },
  userBubble: {
    borderRadius: 12,
  },
  aiBubble: {
    borderWidth: 1,
    borderRadius: 12,
  },
  errorBubble: {
    backgroundColor: '#FFE5E5',
    borderWidth: 1,
    borderRadius: 12,
  },
  loadingBubble: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  messageText: {
    fontSize: 16,
    lineHeight: 22,
    marginBottom: 4,
  },
  userText: {},
  aiText: {},
  errorText: {},
  messageTime: {
    fontSize: 12,
    opacity: 0.7,
  },
  userTimeText: {},
  aiTimeText: {},
  loadingText: {
    marginLeft: 8,
    fontSize: 14,
  },
  suggestionsContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  suggestionsTitle: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  suggestionChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
    maxWidth: 200,
    borderRadius: 20,
  },
  suggestionText: {
    fontSize: 14,
    fontWeight: '500',
  },
  inputContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 44,
    borderRadius: 8,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    maxHeight: 100,
    paddingVertical: 8,
  },
  sendButton: {
    width: 36,
    height: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
    borderRadius: 8,
  },
  sendButtonDisabled: {},
  analyseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 6,
    borderRadius: 8,
  },
  analyseButtonText: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
    textTransform: 'uppercase',
  },
});

export default AIChatModal;
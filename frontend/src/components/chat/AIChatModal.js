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
import { COLORS } from '../../constants/colors';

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
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [quickSuggestions, setQuickSuggestions] = useState([]);
  const [isInitializing, setIsInitializing] = useState(false);
  const scrollViewRef = useRef();

  // Photo preview mode: no outfit_id, using raw base64 image instead
  const isPhotoMode = !outfitId && !!photoBase64;

  useEffect(() => {
    if (visible && (outfitId || isPhotoMode)) {
      initializeChat();
    } else if (!visible) {
      // Reset chat when modal closes
      setMessages([]);
      setInputText('');
      setQuickSuggestions([]);
    }
  }, [visible, outfitId, isPhotoMode]);

  const initializeChat = async () => {
    setIsInitializing(true);
    try {
      if (isPhotoMode) {
        // Photo preview mode — no outfit_id yet, use friendly defaults
        setMessages([{
          role: 'assistant',
          content: "Hey! I'm Mirror, your style advisor. I can see your photo. What would you like to know about this outfit?",
          timestamp: new Date()
        }]);
        setQuickSuggestions([
          "Does this outfit suit me?",
          "What occasion is this for?",
          "How can I improve this look?",
          "What accessories would work here?",
        ]);
        return;
      }

      // Outfit mode — load personalized starter + suggestions from API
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
      console.log('Error response data:', error.responseData);
      console.log('Error response status:', error.status);
      // Set default welcome message with persona
      setMessages([{
        role: 'assistant',
        content: "Hey! I'm Mirror, your personal style advisor. I've just finished analyzing your outfit. What would you like to know?",
        timestamp: new Date()
      }]);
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
      
      let errorContent = 'Something went wrong. Please try again.';

      if (error.status === 422) {
        errorContent = 'Something seems off with that request. Try refreshing and asking again.';
      } else if (error.status === 500) {
        errorContent = 'Having some technical issues right now. Give me a moment and try again.';
      } else if (error.status === 401) {
        errorContent = 'You need to be logged in to chat. Please log in and try again.';
      } else if (!error.response && !error.responseData) {
        errorContent = 'Cannot reach the server right now. Check your connection and try again.';
      }
      
      const errorMessage = {
        role: 'assistant',
        content: errorContent,
        timestamp: new Date(),
        isError: true
      };
      setMessages(prev => [...prev, errorMessage]);
      
      Alert.alert(
        'Mirror Cannot Connect',
        'Mirror is having trouble connecting right now. Check your internet and we will get back to chatting about your style!'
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
    setMessages([{
      role: 'assistant',
      content: "Hey! Mirror here again. What would you like to know about your style?",
      timestamp: new Date()
    }]);
    setInputText('');
    setQuickSuggestions([]);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.container}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'android' ? 30 : 0}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.aiIndicator}>
              <Text style={styles.aiAvatar}>M</Text>
            </View>
            <Text style={styles.headerTitle}>Mirror </Text>
          </View>
          <View style={styles.headerRight}>
            {isPhotoMode && onAnalyse && (
              <TouchableOpacity
                style={styles.analyseButton}
                onPress={() => { onClose(); onAnalyse(); }}
              >
                <MaterialCommunityIcons name="magnify-scan" size={15} color={COLORS.white} style={{ marginRight: 5 }} />
                <Text style={styles.analyseButtonText}>Quick Score</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              onPress={resetChat}
              style={styles.headerButton}
            >
              <MaterialCommunityIcons name="refresh" size={20} color={COLORS.text.secondary} />
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onClose}
              style={styles.headerButton}
            >
              <MaterialCommunityIcons name="close" size={24} color={COLORS.text.secondary} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Messages */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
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
              <Text style={styles.photoPreviewLabel}>Your outfit</Text>
            </View>
          )}

          {isInitializing ? (
            <View style={styles.initializingContainer}>
              <ActivityIndicator size="small" color={COLORS.primary} />
              <Text style={styles.initializingText}>Mirror is getting familiar with your style...</Text>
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
                  message.role === 'user' ? styles.userBubble : styles.aiBubble,
                  message.isError && styles.errorBubble
                ]}>
                  <Text style={[
                    styles.messageText,
                    message.role === 'user' ? styles.userText : styles.aiText,
                    message.isError && styles.errorText
                  ]}>
                    {message.content}
                  </Text>
                  <Text style={[
                    styles.messageTime,
                    message.role === 'user' ? styles.userTimeText : styles.aiTimeText
                  ]}>
                    {formatTime(message.timestamp)}
                  </Text>
                </View>
              </View>
            ))
          )}
          
          {loading && (
            <View style={[styles.messageContainer, styles.aiMessage]}>
              <View style={[styles.messageBubble, styles.aiBubble, styles.loadingBubble]}>
                <ActivityIndicator size="small" color={COLORS.primary} />
                <Text style={styles.loadingText}>Mirror is thinking...</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Quick Suggestions */}
        {quickSuggestions.length > 0 && messages.length <= 2 && !loading && (
          <View style={styles.suggestionsContainer}>
            <Text style={styles.suggestionsTitle}>Mirror suggests asking:</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {quickSuggestions.map((suggestion, index) => (
                <TouchableOpacity
                  key={index}
                  style={styles.suggestionChip}
                  onPress={() => handleQuickSuggestion(suggestion)}
                >
                  <Text style={styles.suggestionText} numberOfLines={2}>
                    {suggestion}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* Input */}
        <View style={styles.inputContainer}>
          <View style={styles.inputWrapper}>
            <TextInput
              style={styles.textInput}
              value={inputText}
              onChangeText={setInputText}
              placeholder="Ask Mirror anything about your style..."
              placeholderTextColor={COLORS.text.secondary}
              multiline
              maxLength={1000}
              editable={!loading}
              returnKeyType="send"
              onSubmitEditing={() => sendMessage()}
            />
            <TouchableOpacity
              style={[
                styles.sendButton,
                (!inputText.trim() || loading) && styles.sendButtonDisabled
              ]}
              onPress={() => sendMessage()}
              disabled={!inputText.trim() || loading}
            >
              <MaterialCommunityIcons 
                name="send" 
                size={20} 
                color={(!inputText.trim() || loading) ? COLORS.text.secondary : COLORS.white} 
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
    backgroundColor: COLORS.white,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
    paddingTop: Platform.OS === 'ios' ? 50 : 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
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
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  aiAvatar: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: COLORS.text.primary,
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
    backgroundColor: COLORS.background,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 8,
  },
  photoPreviewContainer: {
    alignSelf: 'center',
    marginBottom: 16,
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  photoPreviewImage: {
    width: 200,
    height: 240,
  },
  photoPreviewLabel: {
    fontSize: 12,
    color: COLORS.text.secondary,
    textAlign: 'center',
    paddingVertical: 6,
    backgroundColor: COLORS.white,
  },
  initializingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
  },
  initializingText: {
    marginLeft: 12,
    fontSize: 14,
    color: COLORS.text.secondary,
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
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 12,
    shadowColor: COLORS.black,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  userBubble: {
    backgroundColor: COLORS.primary,
  },
  aiBubble: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.lightGray,
  },
  errorBubble: {
    backgroundColor: '#FFE5E5',
    borderColor: COLORS.error,
    borderWidth: 1,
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
  userText: {
    color: COLORS.white,
  },
  aiText: {
    color: COLORS.text.primary,
  },
  errorText: {
    color: COLORS.error,
  },
  messageTime: {
    fontSize: 12,
    opacity: 0.7,
  },
  userTimeText: {
    color: COLORS.white,
  },
  aiTimeText: {
    color: COLORS.text.secondary,
  },
  loadingText: {
    marginLeft: 8,
    color: COLORS.text.secondary,
    fontSize: 14,
  },
  suggestionsContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
  },
  suggestionsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text.secondary,
    marginBottom: 8,
  },
  suggestionChip: {
    backgroundColor: COLORS.primary + '10',
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginRight: 8,
    borderWidth: 1,
    borderColor: COLORS.primary + '20',
    maxWidth: 200,
  },
  suggestionText: {
    fontSize: 14,
    color: COLORS.primary,
    fontWeight: '500',
  },
  inputContainer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.lightGray,
    backgroundColor: COLORS.white,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    backgroundColor: COLORS.lightGray,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 8,
    minHeight: 44,
  },
  textInput: {
    flex: 1,
    fontSize: 16,
    color: COLORS.text.primary,
    maxHeight: 100,
    paddingVertical: 8,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginLeft: 8,
  },
  sendButtonDisabled: {
    backgroundColor: COLORS.gray,
  },
  analyseButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginRight: 6,
  },
  analyseButtonText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '600',
  },
});

export default AIChatModal;
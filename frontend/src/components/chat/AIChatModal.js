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
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { chatApi } from '../../api';
import { COLORS } from '../../constants/colors';

const AIChatModal = ({ 
  visible, 
  onClose, 
  outfitId, 
  outfitData = null 
}) => {
  const [messages, setMessages] = useState([]);
  const [inputText, setInputText] = useState('');
  const [loading, setLoading] = useState(false);
  const [quickSuggestions, setQuickSuggestions] = useState([]);
  const [isInitializing, setIsInitializing] = useState(false);
  const scrollViewRef = useRef();

  useEffect(() => {
    if (visible && outfitId) {
      initializeChat();
    } else if (!visible) {
      // Reset chat when modal closes
      setMessages([]);
      setInputText('');
      setQuickSuggestions([]);
    }
  }, [visible, outfitId]);

  const initializeChat = async () => {
    setIsInitializing(true);
    try {
      // Load conversation starter and quick suggestions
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
        content: "Hey there! 👋 I'm Maya, your personal style advisor. I've just finished analyzing your outfit and I have to say, there are some really interesting style choices here! What caught your eye about this look?",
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
        outfitId,
        messageText.trim(),
        conversationHistory,
        outfitData
      );

      if (response?.success) {
        const aiMessage = {
          role: 'assistant',
          content: processMayaResponse(response.response),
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
      
      let errorContent = 'Oops! 😅 I seem to be having a moment here. Mind giving me a second to collect my thoughts?';
      
      // Handle different types of errors with personality
      if (error.status === 422) {
        errorContent = 'Hmm, something seems off with that request. Could you try refreshing and asking again?';
      } else if (error.status === 500) {
        errorContent = 'Ugh, I\'m having some technical hiccups right now! 🤦‍♀️ Give me a moment and try again?';
      } else if (error.status === 401) {
        errorContent = 'It looks like you\'ll need to log in first before we can chat about your fabulous style! 💫';
      } else if (!error.response && !error.responseData) {
        errorContent = 'I can\'t seem to reach my style database right now. Check your connection and let\'s try again! 📱';
      }
      
      const errorMessage = {
        role: 'assistant',
        content: errorContent,
        timestamp: new Date(),
        isError: true
      };
      setMessages(prev => [...prev, errorMessage]);
      
      Alert.alert(
        'Maya Cannot Connect',
        'Maya is having trouble connecting right now. Check your internet and we will get back to chatting about your style!'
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

  // Process Maya's response to ensure it's conversational and focused
  const processMayaResponse = (response) => {
    if (!response) return response;
    
    // Count question marks to detect multiple questions
    const questionMarks = (response.match(/\?/g) || []).length;
    
    // If response has more than 2 questions, focus on the first one
    if (questionMarks > 2) {
      // Split by sentences and find the first question
      const sentences = response.split(/[.!]/);
      const firstQuestion = sentences.find(sentence => sentence.includes('?'));
      
      if (firstQuestion) {
        const cleanQuestion = firstQuestion.trim();
        return cleanQuestion + " Let's start with that - I'd love to hear your thoughts! 😊";
      }
    }
    
    // If response has bullet points or lists, focus on the main message
    if (response.includes('\\n-') || response.includes('\\n1.') || response.includes('\\n•')) {
      const mainMessage = response.split(/\\n[-1•]/)[0].trim();
      if (mainMessage.includes('?')) {
        return mainMessage + " What do you think about that? 🤔";
      }
      return mainMessage + " What's your take on this? 😊";
    }
    
    return response;
  };

  const resetChat = () => {
    setMessages([{
      role: 'assistant',
      content: "Hey! 👋 Maya here again. I'm always excited to talk style with you! What's on your fashion mind today?",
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
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <View style={styles.aiIndicator}>
              <Text style={styles.aiAvatar}>M</Text>
            </View>
            <Text style={styles.headerTitle}>Maya - Your Style Advisor</Text>
          </View>
          <View style={styles.headerRight}>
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
          onContentSizeChange={() => scrollViewRef.current?.scrollToEnd()}
        >
          {isInitializing ? (
            <View style={styles.initializingContainer}>
              <ActivityIndicator size="small" color={COLORS.primary} />
              <Text style={styles.initializingText}>Maya is getting familiar with your style...</Text>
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
                <Text style={styles.loadingText}>Maya is thinking...</Text>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Quick Suggestions */}
        {quickSuggestions.length > 0 && messages.length <= 2 && !loading && (
          <View style={styles.suggestionsContainer}>
            <Text style={styles.suggestionsTitle}>Maya suggests asking:</Text>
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
              placeholder="What's on your style mind? 💭"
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
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.lightGray,
    paddingTop: Platform.OS === 'ios' ? 50 : 12,
    backgroundColor: COLORS.white,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  aiIndicator: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  aiAvatar: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: 'bold',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: COLORS.text.primary,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerButton: {
    padding: 8,
    marginLeft: 8,
  },
  messagesContainer: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 8,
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
});

export default AIChatModal;
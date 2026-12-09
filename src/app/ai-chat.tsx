import Constants from 'expo-constants';
import * as Crypto from 'expo-crypto';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  TextInput,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppIcon, AppText, IconOnlyButton, Notice, ScreenFrame } from '@/components/ui';
import { CHAT_STORAGE_KEY } from '@/constants/config';
import {
  appVersionMeetsMinimum,
  ChatApiError,
  deleteChat,
  getChatConfig,
  getChatErrorMessage,
  getChatMessages,
  getOrCreateChat,
  sendChatMessage as postChatMessage,
  type ChatHistoryPage,
  type ChatMessage as ApiChatMessage,
  type PendingChatMessage,
  type SendChatMessageResult,
} from '@/features/chat/api';
import { MarkdownMessage } from '@/features/chat/components/markdown-message';
import { ChatSparkleIcon } from '@/features/chat/components/chat-sparkle-icon';
import { getStoredValue, removeStoredValue, setStoredValue } from '@/lib/session-storage';
import { useApp } from '@/providers/app-provider';
import { aiChatScreenStyles as styles } from '@/theme/styles/screens';
import { Palette, Spacing } from '@/theme';

type DisplayMessage = {
  id: string;
  role: 'assistant' | 'user';
  content: string;
  createdAt?: string;
  clientMessageId?: string;
  status?: 'sending' | 'failed';
  error?: string;
  retryable?: boolean;
};

type StoredChatState = {
  chatId: string;
  pendingMessage?: PendingChatMessage;
};

function isStoredChatState(value: unknown): value is StoredChatState {
  if (typeof value !== 'object' || value === null || !('chatId' in value)) return false;
  const candidate = value as { chatId?: unknown; pendingMessage?: unknown };
  if (typeof candidate.chatId !== 'string' || !candidate.chatId) return false;
  if (candidate.pendingMessage === undefined) return true;
  if (typeof candidate.pendingMessage !== 'object' || candidate.pendingMessage === null) return false;
  const pending = candidate.pendingMessage as { content?: unknown; clientMessageId?: unknown };
  return typeof pending.content === 'string' && typeof pending.clientMessageId === 'string';
}

function toDisplayMessage(message: ApiChatMessage): DisplayMessage {
  return {
    id: String(message.id),
    role: message.role,
    content: message.content,
    createdAt: message.created_at,
    clientMessageId: message.client_message_id,
  };
}

function currentTimeMs() {
  return Date.now();
}

function isNotFound(cause: unknown): cause is ChatApiError {
  return cause instanceof ChatApiError
    && (cause.status === 404 || cause.code === 'not_found');
}

function getRetryDelayMs(cause: unknown): number | undefined {
  if (!(cause instanceof ChatApiError)) return undefined;
  if (cause.retryAfterMs !== undefined) return cause.retryAfterMs;
  return cause.code === 'request_in_progress' ? 3000 : undefined;
}

async function logoutForExpiredSession(
  cause: unknown,
  logout: () => Promise<void>,
): Promise<boolean> {
  if (!(cause instanceof ChatApiError) || (cause.code !== 'unauthorized' && cause.status !== 401)) return false;
  await logout();
  router.replace('/');
  return true;
}

export default function AiChatScreen() {
  const { session, logout } = useApp();
  const insets = useSafeAreaInsets();
  const messagesRef = useRef<ScrollViewInstance>(null);
  const sendingRef = useRef(false);
  const initIdRef = useRef(0);
  const accountIdRef = useRef<number | null>(null);
  const pendingMessageRef = useRef<PendingChatMessage | null>(null);
  const loadingMoreRef = useRef(false);
  const topLoadArmedRef = useRef(false);
  const scrollToLatestRef = useRef(false);
  const [chatId, setChatId] = useState<string | null>(null);
  const [chatOwnerId, setChatOwnerId] = useState<number | null>(null);
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [maxMessageChars, setMaxMessageChars] = useState(2000);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [isConnecting, setIsConnecting] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isComposerFocused, setIsComposerFocused] = useState(false);
  const [chatEnabled, setChatEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connectionStep, setConnectionStep] = useState('Connecting to your chat…');
  const [canRetryInitialization, setCanRetryInitialization] = useState(false);
  const [retryInitialization, setRetryInitialization] = useState(0);
  const [retryWaitUntil, setRetryWaitUntil] = useState<number | null>(null);
  const [now, setNow] = useState(0);

  const appVersion = Constants.expoConfig?.version;
  const accountId = session?.user.userId ?? null;
  const storageKey = accountId === null ? null : `${CHAT_STORAGE_KEY}.${accountId}`;
  const visibleMessages = chatOwnerId === accountId ? messages : [];
  const visibleChatId = chatOwnerId === accountId ? chatId : null;
  const retryWaitSeconds = retryWaitUntil
    ? Math.max(0, Math.ceil((retryWaitUntil - now) / 1000))
    : 0;
  const newestMessageId = visibleMessages[visibleMessages.length - 1]?.id;

  const scheduleScrollToLatest = useCallback(() => {
    if (!scrollToLatestRef.current) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (!scrollToLatestRef.current || !messagesRef.current) return;
        messagesRef.current.scrollToEnd({ animated: true });
        scrollToLatestRef.current = false;
      });
    });
  }, []);

  useEffect(() => {
    if (!retryWaitUntil) return;
    const timer = setInterval(() => setNow(currentTimeMs()), 500);
    return () => clearInterval(timer);
  }, [retryWaitUntil]);

  useEffect(() => {
    if (newestMessageId === undefined) return;
    scheduleScrollToLatest();
  }, [newestMessageId, scheduleScrollToLatest]);

  useFocusEffect(useCallback(() => {
    const initId = ++initIdRef.current;
    const requestAccountId = accountId;
    let active = true;
    const isCurrent = () => active
      && initIdRef.current === initId
      && accountIdRef.current === requestAccountId;
    accountIdRef.current = requestAccountId;
    sendingRef.current = false;
    pendingMessageRef.current = null;
    loadingMoreRef.current = false;
    topLoadArmedRef.current = false;
    scrollToLatestRef.current = false;
    setChatOwnerId(requestAccountId);
    setChatId(null);
    setMessages([]);
    setDraft('');
    setNextCursor(null);
    setChatEnabled(false);
    setError(null);
    setConnectionStep('Checking chat availability…');
    if (retryInitialization > 0) setCanRetryInitialization(false);
    setRetryWaitUntil(null);
    setIsConnecting(true);
    setIsLoadingMore(false);
    setIsSending(false);
    setIsDeleting(false);

    async function initialize() {
      if (!session?.token || !storageKey) {
        setCanRetryInitialization(false);
        setError('Sign in to use the AI assistant.');
        setIsConnecting(false);
        return;
      }
      if (!appVersion) {
        setCanRetryInitialization(false);
        setError('Could not determine the installed app version.');
        setIsConnecting(false);
        return;
      }

      try {
        setConnectionStep('Checking chat availability…');
        const config = await getChatConfig(session.token, appVersion);
        if (!isCurrent()) return;
        if (!config.chatbot_enabled) {
          setCanRetryInitialization(false);
          setError('The AI assistant is currently unavailable.');
          return;
        }
        if (!appVersionMeetsMinimum(appVersion, config.min_app_version)) {
          setCanRetryInitialization(false);
          setError(`Update the app to version ${config.min_app_version} or later to use the AI assistant.`);
          return;
        }

        setMaxMessageChars(config.max_message_chars);
        setConnectionStep('Finding your conversation…');
        let activeChatId = await getOrCreateChat(session.token, appVersion);
        if (!isCurrent()) return;
        let page: ChatHistoryPage;
        try {
          setConnectionStep('Loading messages…');
          page = await getChatMessages(session.token, appVersion, activeChatId);
        } catch (cause) {
          if (!isNotFound(cause)) throw cause;
          setConnectionStep('Restoring your conversation…');
          activeChatId = await getOrCreateChat(session.token, appVersion);
          if (!isCurrent()) return;
          page = await getChatMessages(session.token, appVersion, activeChatId);
        }
        if (!isCurrent()) return;

        let storedState: StoredChatState | null = null;
        const savedValue = await getStoredValue(storageKey);
        if (!isCurrent()) return;
        if (savedValue) {
          try {
            const parsed: unknown = JSON.parse(savedValue);
            if (isStoredChatState(parsed)) storedState = parsed;
          } catch {
            storedState = null;
          }
        }

        const pending = storedState?.chatId === activeChatId
          ? storedState.pendingMessage
          : undefined;
        const initialMessages = page.items.map(toDisplayMessage);
        if (pending) {
          const matchingMessage = initialMessages.find(
            (message) => message.clientMessageId === pending.clientMessageId,
          );
          if (matchingMessage) {
            matchingMessage.status = 'failed';
            matchingMessage.error = 'The previous send did not finish. Retry safely.';
            matchingMessage.retryable = true;
          } else {
            initialMessages.push({
              id: pending.clientMessageId,
              role: 'user',
              content: pending.content,
              clientMessageId: pending.clientMessageId,
              status: 'failed',
              error: 'The previous send did not finish. Retry safely.',
              retryable: true,
            });
          }
        }
        pendingMessageRef.current = pending ?? null;
        await setStoredValue(storageKey, JSON.stringify({
          chatId: activeChatId,
          ...(pending ? { pendingMessage: pending } : {}),
        }));
        if (!isCurrent()) return;
        setChatId(activeChatId);
        setMessages(initialMessages);
        setNextCursor(page.next_cursor);
        setChatEnabled(true);
        setCanRetryInitialization(false);
        scrollToLatestRef.current = true;
      } catch (cause) {
        if (!isCurrent()) return;
        if (!(await logoutForExpiredSession(cause, logout))) {
          setError(getChatErrorMessage(cause));
          const terminalError = cause instanceof ChatApiError
            && (
              cause.status === 401
              || cause.status === 426
              || cause.code === 'app_update_required'
              || cause.code === 'chatbot_disabled'
            );
          setCanRetryInitialization(!terminalError);
          const retryDelay = getRetryDelayMs(cause);
          if (retryDelay !== undefined) {
            setNow(currentTimeMs());
            setRetryWaitUntil(currentTimeMs() + retryDelay);
          }
        }
      } finally {
        if (isCurrent()) setIsConnecting(false);
      }
    }

    void initialize();
    return () => {
      active = false;
      if (initIdRef.current === initId) initIdRef.current += 1;
    };
  }, [accountId, appVersion, logout, retryInitialization, session, storageKey]));

  function setMessageFailed(
    clientMessageId: string,
    message: string,
    retryable: boolean,
  ) {
    setMessages((current) => current.map((item) => item.clientMessageId === clientMessageId
      ? { ...item, status: 'failed', error: message, retryable }
      : item));
  }

  async function submitMessage(existing?: PendingChatMessage) {
    if (
      sendingRef.current
      || !visibleChatId
      || chatOwnerId !== accountId
      || !session?.token
      || !appVersion
      || !storageKey
    ) return;
    const content = existing?.content ?? draft.trim();
    if (!content || content.length > maxMessageChars) return;

    const pending: PendingChatMessage = existing ?? {
      content,
      clientMessageId: Crypto.randomUUID(),
    };
    const requestAccountId = accountId;
    const requestInitId = initIdRef.current;
    const isCurrent = () => initIdRef.current === requestInitId
      && accountIdRef.current === requestAccountId;
    sendingRef.current = true;
    pendingMessageRef.current = pending;
    setIsSending(true);
    setError(null);
    setRetryWaitUntil(null);
    scrollToLatestRef.current = true;

    if (!existing) {
      setMessages((current) => [...current, {
          id: pending.clientMessageId,
          role: 'user',
          content: pending.content,
          clientMessageId: pending.clientMessageId,
          status: 'sending',
        }]);
      setDraft('');
    } else {
      setMessages((current) => current.map((message) => message.clientMessageId === pending.clientMessageId
        ? { ...message, status: 'sending', error: undefined }
        : message));
    }

    try {
      await setStoredValue(storageKey, JSON.stringify({
        chatId: visibleChatId,
        pendingMessage: pending,
      }));
      if (!isCurrent()) return;
      let targetChatId = visibleChatId;
      let result: SendChatMessageResult;
      try {
        result = await postChatMessage(session.token, appVersion, targetChatId, pending);
      } catch (cause) {
        if (!isNotFound(cause)) throw cause;
        targetChatId = await getOrCreateChat(session.token, appVersion);
        if (!isCurrent()) return;
        await setStoredValue(storageKey, JSON.stringify({
          chatId: targetChatId,
          pendingMessage: pending,
        }));
        result = await postChatMessage(session.token, appVersion, targetChatId, pending);
      }
      await setStoredValue(storageKey, JSON.stringify({ chatId: targetChatId }));
      if (!isCurrent()) return;
      pendingMessageRef.current = null;
      setChatId(targetChatId);
      scrollToLatestRef.current = true;
      setMessages((current) => {
        const resolvedUserMessage = {
          ...toDisplayMessage(result.user_message),
          clientMessageId: pending.clientMessageId,
        };
        const userMessage = [
          ...current.filter((message) => (
            message.clientMessageId !== pending.clientMessageId
            && message.id !== resolvedUserMessage.id
          )),
          resolvedUserMessage,
        ];
        return userMessage.some((message) => message.id === String(result.assistant_message.id))
          ? userMessage
          : [...userMessage, toDisplayMessage(result.assistant_message)];
      });
    } catch (cause) {
      if (!isCurrent()) return;
      if (await logoutForExpiredSession(cause, logout)) return;
      const retryable = !(cause instanceof ChatApiError)
        || (
          !['unauthorized', 'app_update_required', 'validation_error', 'chatbot_disabled'].includes(cause.code ?? '')
          && ![401, 422, 426].includes(cause.status ?? 0)
        );
      setMessageFailed(pending.clientMessageId, getChatErrorMessage(cause), retryable);
      const retryDelay = getRetryDelayMs(cause);
      if (retryDelay !== undefined) {
        setNow(currentTimeMs());
        setRetryWaitUntil(currentTimeMs() + retryDelay);
      }
    } finally {
      if (isCurrent()) {
        sendingRef.current = false;
        setIsSending(false);
      }
    }
  }

  async function loadMoreMessages() {
    if (
      !nextCursor
      || !visibleChatId
      || chatOwnerId !== accountId
      || !session?.token
      || !appVersion
      || !storageKey
      || loadingMoreRef.current
    ) return;
    loadingMoreRef.current = true;
    setIsLoadingMore(true);
    setError(null);
    const requestAccountId = accountId;
    const requestInitId = initIdRef.current;
    const isCurrent = () => initIdRef.current === requestInitId
      && accountIdRef.current === requestAccountId;
    try {
      let activeChatId = visibleChatId;
      let page: ChatHistoryPage;
      try {
        page = await getChatMessages(session.token, appVersion, activeChatId, nextCursor);
      } catch (cause) {
        if (!isNotFound(cause)) throw cause;
        activeChatId = await getOrCreateChat(session.token, appVersion);
        if (!isCurrent()) return;
        page = await getChatMessages(session.token, appVersion, activeChatId);
        if (!isCurrent()) return;
        await setStoredValue(storageKey, JSON.stringify({
          chatId: activeChatId,
          ...(pendingMessageRef.current ? { pendingMessage: pendingMessageRef.current } : {}),
        }));
        if (!isCurrent()) return;
        setChatId(activeChatId);
      }
      if (!isCurrent()) return;
      setMessages((current) => {
        const currentIds = new Set(current.map((message) => message.id));
        const olderMessages = page.items
          .map(toDisplayMessage)
          .filter((message) => !currentIds.has(message.id));
        return [...olderMessages, ...current];
      });
      setNextCursor(page.next_cursor);
    } catch (cause) {
      if (!isCurrent()) return;
      if (!(await logoutForExpiredSession(cause, logout))) {
        setError(getChatErrorMessage(cause));
        setCanRetryInitialization(true);
        const retryDelay = getRetryDelayMs(cause);
        if (retryDelay !== undefined) {
          setNow(currentTimeMs());
          setRetryWaitUntil(currentTimeMs() + retryDelay);
        }
      }
    } finally {
      if (isCurrent()) {
        loadingMoreRef.current = false;
        setIsLoadingMore(false);
      }
    }
  }

  async function removeConversation() {
    if (!visibleChatId || !session?.token || !appVersion || !storageKey || isDeleting || isSending) return;
    const requestAccountId = accountId;
    const requestInitId = initIdRef.current;
    const isCurrent = () => initIdRef.current === requestInitId
      && accountIdRef.current === requestAccountId;
    setIsDeleting(true);
    setError(null);
    try {
      await deleteChat(session.token, appVersion, visibleChatId);
      if (!isCurrent()) return;
      await removeStoredValue(storageKey);
      if (!isCurrent()) return;
      pendingMessageRef.current = null;
      setChatId(null);
      setMessages([]);
      setNextCursor(null);
      setChatEnabled(false);
      setIsConnecting(true);
      setRetryInitialization((current) => current + 1);
    } catch (cause) {
      if (isCurrent() && !(await logoutForExpiredSession(cause, logout))) {
        setError(getChatErrorMessage(cause));
      }
    } finally {
      if (isCurrent()) setIsDeleting(false);
    }
  }

  function confirmDeleteConversation() {
    if (!visibleChatId || isDeleting || isSending) return;
    Alert.alert('Delete conversation?', 'This permanently deletes this chat and its messages.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removeConversation() },
    ]);
  }

  const canSend = chatEnabled && !isConnecting && !isSending && !isDeleting
    && retryWaitSeconds === 0 && Boolean(visibleChatId) && Boolean(draft.trim())
    && draft.trim().length <= maxMessageChars;

  return (
    <ScreenFrame style={styles.screen}>
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.header}>
          <IconOnlyButton name="close" accessibilityLabel="Close AI chat" onPress={() => router.back()} />
          <ChatSparkleIcon size={38} />
          <View style={styles.headerTitle}>
            <AppText variant="section">AI assistant</AppText>
            <AppText variant="caption" color={isConnecting ? Palette.muted : chatEnabled ? Palette.green : Palette.red}>
              {isConnecting ? 'Connecting…' : chatEnabled ? 'Connected' : 'Unavailable'}
            </AppText>
          </View>
          <View style={styles.headerActions}>
            <IconOnlyButton
              name="delete"
              accessibilityLabel="Delete conversation"
              onPress={confirmDeleteConversation}
              color={Palette.red}
            />
          </View>
        </View>

        {error ? (
          <View style={styles.chatNotice}>
            <Notice message={error} />
            {canRetryInitialization ? (
              <Pressable
                accessibilityRole="button"
                disabled={retryWaitSeconds > 0}
                onPress={() => setRetryInitialization((current) => current + 1)}
                style={styles.loadMore}
              >
                <AppText variant="small" color={Palette.orangeDark}>
                  {retryWaitSeconds ? `Try again in ${retryWaitSeconds}s` : 'Try again'}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {isConnecting ? (
          <View style={styles.connecting}>
            <ActivityIndicator color={Palette.aiPurple} />
            <AppText variant="small" color={Palette.muted}>{connectionStep}</AppText>
          </View>
        ) : null}

        <ScrollView
          ref={messagesRef}
          contentContainerStyle={styles.messages}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={scheduleScrollToLatest}
          onScroll={(event) => {
            const offset = event.nativeEvent.contentOffset.y;
            if (offset > 48) {
              topLoadArmedRef.current = true;
            } else if (nextCursor && topLoadArmedRef.current) {
              topLoadArmedRef.current = false;
              void loadMoreMessages();
            }
          }}
          scrollEventThrottle={300}
          showsVerticalScrollIndicator={false}
        >
          {nextCursor ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Load older messages"
              disabled={isLoadingMore}
              onPress={() => void loadMoreMessages()}
              style={styles.loadMore}
            >
              {isLoadingMore
                ? <ActivityIndicator color={Palette.aiPurple} />
                : <AppText variant="small" color={Palette.aiPurple}>Load older messages</AppText>}
            </Pressable>
          ) : null}
          {!isConnecting && !error && visibleChatId && visibleMessages.length === 0 ? (
            <View style={styles.emptyChat}>
              <ChatSparkleIcon size={68} />
              <AppText variant="section">How can we help?</AppText>
              <AppText variant="small" color={Palette.muted} style={styles.emptyCopy}>
                Send a message to start your support conversation.
              </AppText>
            </View>
          ) : null}
          {visibleMessages.map((message) => {
            const bubbleContent = (
              <>
                {message.role === 'assistant'
                  ? <MarkdownMessage content={message.content} />
                  : (
                    <AppText variant="small" color={Palette.surface}>
                      {message.content}
                    </AppText>
                  )}
                {message.status === 'sending' ? (
                  <View style={styles.messageStatus}>
                    <ActivityIndicator
                      color={message.role === 'user' ? Palette.surface : Palette.muted}
                      size="small"
                    />
                    <AppText
                      variant="caption"
                      color={message.role === 'user' ? Palette.surface : Palette.muted}
                    >
                      Sending…
                    </AppText>
                  </View>
                ) : null}
                {message.error ? (
                  <View style={styles.messageError}>
                    <AppText variant="caption" color={message.role === 'user' ? Palette.surface : Palette.red}>{message.error}</AppText>
                    {message.retryable ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Retry sending message"
                        disabled={isSending || retryWaitSeconds > 0}
                        onPress={() => void submitMessage({
                          content: message.content,
                          clientMessageId: message.clientMessageId ?? message.id,
                        })}
                      >
                        <AppText variant="caption" color={message.role === 'user' ? Palette.surface : Palette.aiPurple}>
                          {retryWaitSeconds ? `Retry in ${retryWaitSeconds}s` : 'Retry'}
                        </AppText>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </>
            );
            return (
              <View
                key={message.id}
                style={[styles.messageRow, message.role === 'user' && styles.userMessageRow]}
              >
                {message.role === 'assistant' ? <ChatSparkleIcon size={30} /> : null}
                {message.role === 'user' ? (
                  <LinearGradient
                    colors={[Palette.aiPurple, Palette.aiPink, Palette.aiGreen]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={[styles.botMessage, styles.userMessage]}
                  >
                    {bubbleContent}
                  </LinearGradient>
                ) : (
                  <View style={styles.botMessage}>{bubbleContent}</View>
                )}
              </View>
            );
          })}
        </ScrollView>

        <View style={[styles.composerArea, { paddingBottom: Math.max(insets.bottom, Spacing.two) }]}>
          <View style={[styles.composer, isComposerFocused && styles.composerFocused]}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              onSubmitEditing={() => void submitMessage()}
              onFocus={() => setIsComposerFocused(true)}
              onBlur={() => setIsComposerFocused(false)}
              placeholder={chatEnabled ? 'Message the AI assistant' : 'Chat is unavailable'}
              placeholderTextColor={Palette.muted}
              accessibilityLabel="Message the AI assistant"
              returnKeyType="send"
              selectionColor={Palette.orange}
              maxLength={maxMessageChars}
              editable={chatEnabled && !isConnecting && !isSending && !isDeleting}
              style={styles.composerInput}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Send message"
              accessibilityState={{ disabled: !canSend }}
              disabled={!canSend}
              onPress={() => void submitMessage()}
              style={[styles.sendButton, !canSend && !isSending && styles.sendButtonDisabled]}
            >
              {isSending
                ? <ActivityIndicator color={Palette.surface} size="small" />
                : <AppIcon name="send" color={canSend ? Palette.surface : Palette.stone} size={18} />}
            </Pressable>
          </View>
          <AppText variant="caption" color={Palette.muted} style={styles.replyNotice}>
            {chatEnabled ? `Messages are limited to ${maxMessageChars} characters.` : 'AI replies are unavailable.'}
          </AppText>
        </View>
      </KeyboardAvoidingView>
    </ScreenFrame>
  );
}

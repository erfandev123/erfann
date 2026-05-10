import React, { useState, useRef, useEffect } from "react";
import {
  Search,
  Video,
  Phone,
  MoreVertical,
  Image as ImageIcon,
  Mic,
  Smile,
  Plus,
  ArrowLeft,
  Check,
  CheckCheck,
  Info,
  ChevronDown,
  Send,
  X,
  Heart,
  Type,
  Music,
  MoreHorizontal,
  UserPlus,
  Bell,
  MessageCircle,
  Play,
  Reply,
  Trash2,
  UserSquare,
  Palette,
  ChevronRight,
  EyeOff,
  Shield,
  Camera,
  Settings2,
  UserX,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import {
  collection,
  query,
  orderBy,
  onSnapshot,
  doc,
} from "firebase/firestore";
import { db } from "../firebase";
import { subscribeNotifications } from "../services/notificationService";

import { useAppStore } from "../store";
import { safeFile, formatTime } from "../utils";
import {
  subscribeConversations,
  subscribeMessages,
  sendMessage,
  createConversation,
} from "../services/chatService";
import {
  subscribePresence,
  setTyping,
  subscribeTyping,
} from "../services/presenceService";
import { followUser } from "../services/followService";
import { subscribeStories, Story } from "../services/storyService";
import { Conversation, Message as AppMessage, Notification } from "../types";

const GroupAvatar = ({ members, sizeClass = "w-14 h-14" }: { members: string[], sizeClass?: string }) => {
  if (members.length === 0) return <div className={`${sizeClass} rounded-full bg-gray-200`}></div>;
  if (members.length === 1) return <img src={members[0]} className={`${sizeClass} rounded-full object-cover`} />;
  if (members.length === 2) return (
    <div className={`${sizeClass} rounded-full overflow-hidden bg-gray-100 border border-gray-200 relative`}>
      <img src={members[0]} className="absolute w-1/2 h-full left-0 object-cover" />
      <img src={members[1]} className="absolute w-1/2 h-full right-0 object-cover" />
    </div>
  );
  return (
    <div className={`${sizeClass} rounded-full overflow-hidden bg-gray-100 border border-gray-200 relative`}>
      <img src={members[0]} className="absolute w-1/2 h-full left-0 object-cover" />
      <img src={members[1]} className="absolute w-1/2 h-1/2 right-0 top-0 object-cover" />
      <img src={members[2]} className="absolute w-1/2 h-1/2 right-0 bottom-0 object-cover" />
    </div>
  );
};

const FollowerItem = React.memo(
  ({
    follower,
    currentUser,
    onFollowBack,
  }: {
    follower: any;
    currentUser: any;
    onFollowBack: (f: any) => void;
  }) => {
    const [isFollowing, setIsFollowing] = useState(false);
    const [realtimeUser, setRealtimeUser] = useState<any>(follower);
    // They are in our followers list, so they follow us by definition
    const followsMe = true;
    const { setViewingUser, pushPage } = useAppStore();

    useEffect(() => {
      // Fetch latest user data for real-time avatar and name
      let unsubUser: (() => void) | undefined;
      import('firebase/firestore').then(({ doc, onSnapshot }) => {
        unsubUser = onSnapshot(doc(db, "users", follower.id), (docSnap) => {
          if (docSnap.exists()) {
             setRealtimeUser((prev: any) => ({ ...prev, ...docSnap.data() }));
          }
        });
      });
      
      if (currentUser && follower.id) {
        import('firebase/firestore').then(({ doc, onSnapshot }) => {
          const followRef = doc(db, "users", currentUser.uid, "following", follower.id);
          onSnapshot(followRef, (d) => setIsFollowing(d.exists()));
        });
      }
      
      return () => {
        if (unsubUser) unsubUser();
      };
    }, [currentUser, follower.id]);

    const isFriend = isFollowing && followsMe;

    return (
      <div
        className="flex items-center justify-between p-3 hover:bg-gray-50 rounded-2xl cursor-pointer transition-all"
        onClick={() => {
          setViewingUser({
            uid: realtimeUser.id || follower.id,
            name: realtimeUser.name || follower.name || "User",
            avatar: realtimeUser.avatar || follower.avatar,
          });
          pushPage("profile");
        }}
      >
        <div className="flex items-center space-x-3">
          <img
            src={
              realtimeUser.avatar || follower.avatar ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(realtimeUser.name || follower.name || "User")}&background=random`
            }
            className="w-14 h-14 rounded-full object-cover shadow-sm border border-gray-100"
            alt="follower"
            referrerPolicy="no-referrer"
          />
          <div>
            <p className="font-normal text-[15px] text-gray-900">
              {realtimeUser.name || follower.name || "New Follower"}
            </p>
            <p className="text-[12px] text-gray-500">Started following you</p>
          </div>
        </div>
        <button
          onClick={(e) => {
            e.stopPropagation();
            onFollowBack(follower);
          }}
          className={`px-5 py-1.5 rounded-lg text-[13px] font-normal transition-all active:scale-95 shadow-sm ${
            isFriend
              ? "bg-gray-100 text-gray-500 border border-gray-200"
              : isFollowing
                ? "bg-gray-100 text-gray-900 border border-gray-200"
                : "bg-blue-500 hover:bg-blue-600 text-white"
          }`}
        >
          {isFriend ? "Friends" : isFollowing ? "Following" : "Follow back"}
        </button>
      </div>
    );
  },
);

export default function Messages() {
  const {
    chatTheme,
    setChatTheme,
    setViewingUser,
    viewingStory,
    setViewingStory,
    activeChat,
    setActiveChat,
    currentUser,
    pushPage,
    lastCheckedActivity,
    setLastCheckedActivity,
    lastCheckedFollowers,
    setLastCheckedFollowers,
    setViewingReel,
    setViewingReelContext,
    setViewingMedia,
    cachedChatMessages: messagesCache,
    setCachedChatMessages: setMessagesCache
  } = useAppStore();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const messages = (activeChat && messagesCache[activeChat]) || [];
  const [inputText, setInputText] = useState("");
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [presenceData, setPresenceData] = useState<{
    [uid: string]: { isOnline: boolean; lastSeen: number };
  }>({});
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [followers, setFollowers] = useState<any[]>([]);
  const [userDataCache, setUserDataCache] = useState<{
    [uid: string]: { name: string; avatar: string; statusNote?: string };
  }>({});
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const prevScrollHeightRef = useRef<number>(0);
  const shouldAutoScrollRef = useRef<boolean>(true);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    msgId: string;
  } | null>(null);
  const [chatContextMenu, setChatContextMenu] = useState<{
    x: number;
    y: number;
    convId: string;
    otherUid?: string;
  } | null>(null);
  const [showThemeSettings, setShowThemeSettings] = useState(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showPrivacySheet, setShowPrivacySheet] = useState(false);
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [showStatusInput, setShowStatusInput] = useState(false);
  const [privacyMode, setPrivacyMode] = useState<'public' | 'private'>(() => {
    return (localStorage.getItem('privacyMode') as 'public' | 'private') || 'public';
  });
  const [showCreateStory, setShowCreateStory] = useState(false);
  const [inboxStories, setInboxStories] = useState<Story[]>([]);
  const [viewedInboxStories, setViewedInboxStories] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('viewedInboxStories') || '{}');
    } catch {
      return {};
    }
  });
  const [viewingStoryId, setViewingStoryId] = useState<string | null>(null);
  const [storyImage, setStoryImage] = useState<string | null>(null);
  const [storyText, setStoryText] = useState("");
  const storyImageInputRef = useRef<HTMLInputElement>(null);
  const [storyFile, setStoryFile] = useState<File | null>(null);
  const [storyPreview, setStoryPreview] = useState<string | null>(null);
  const [storyUploading, setStoryUploading] = useState(false);
  const [lastSeenFollowers, setLastSeenFollowers] = useState(0);
  const [replyingTo, setReplyingTo] = useState<AppMessage | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [showChatSettings, setShowChatSettings] = useState(false);
  const [isBlocked, setIsBlocked] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const durationIntervalRef = useRef<any>(null);

  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const audioBlob = new Blob(chunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = (event) => {
          const dataUrl = event.target?.result as string;
          if (
            activeChat &&
            activeChat !== "followers" &&
            activeChat !== "activity" &&
            currentUser
          ) {
            sendMessage(
              activeChat,
              currentUser.uid,
              "voice",
              "Sent a voice message",
              dataUrl,
            ).catch(console.error);
          }
        };
        reader.readAsDataURL(audioBlob);
        stream.getTracks().forEach((track) => track.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setRecordingDuration(0);
      durationIntervalRef.current = setInterval(() => {
        setRecordingDuration((prev) => prev + 1);
      }, 1000);
    } catch (err) {
      console.error("Failed to start recording", err);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      if (durationIntervalRef.current)
        clearInterval(durationIntervalRef.current);
    }
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.ondataavailable = null; // Prevent sending
      setIsRecording(false);
      if (durationIntervalRef.current)
        clearInterval(durationIntervalRef.current);
    }
  };

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (
      !file ||
      !activeChat ||
      activeChat === "followers" ||
      activeChat === "activity" ||
      !currentUser
    )
      return;

    // Convert to a downscaled base64 image immediately
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX_WIDTH = 800;
        const scaleSize = MAX_WIDTH / img.width;
        canvas.width = MAX_WIDTH;
        canvas.height = img.height * scaleSize;
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL("image/jpeg", 0.8);

        sendMessage(
          activeChat,
          currentUser.uid,
          "image",
          "Sent an image",
          dataUrl,
        ).catch(console.error);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  useEffect(() => {
    const saved = localStorage.getItem("last_seen_followers");
    if (saved) setLastSeenFollowers(parseInt(saved));
  }, []);

  useEffect(() => {
    if (activeChat === "activity" && currentUser) {
      import("../services/notificationService").then((m) =>
        m.markAllRead(currentUser.uid),
      );
      setLastCheckedActivity(Date.now());
    }
    if (activeChat === "followers" && followers.length > 0) {
      setLastCheckedFollowers(followers.length);
    }
  }, [activeChat, currentUser, followers.length]);

  useEffect(() => {
    if (!currentUser) return;
    const unsubscribe = subscribeConversations(
      currentUser.uid,
      setConversations,
    );
    const unsubscribeNotifs = subscribeNotifications(
      currentUser.uid,
      setNotifications,
    );
    const unsubscribeStories = subscribeStories(
      setInboxStories,
      'inbox'
    );

    // Fetch followers for the followers tab
    const q = query(
      collection(db, "users", currentUser.uid, "followers"),
      orderBy("createdAt", "desc"),
    );
    const unsubscribeFollowers = onSnapshot(q, async (snapshot) => {
      const { getDoc, doc } = await import("firebase/firestore");
      const followerData = await Promise.all(
        snapshot.docs.map(async (docRef) => {
          const data = docRef.data();
          // Always fetch freshest data from users collection to avoid stale avatars
          const userSnap = await getDoc(doc(db, "users", docRef.id));
          if (userSnap.exists()) {
            const upToDateUser = userSnap.data();
            setUserDataCache((prev) => ({
              ...prev,
              [docRef.id]: { name: upToDateUser.name, avatar: upToDateUser.avatar, statusNote: upToDateUser.statusNote }
            }));
            return { id: docRef.id, ...data, ...upToDateUser };
          }
          return { id: docRef.id, ...data };
        }),
      );
      setFollowers(followerData);
    });

    return () => {
      unsubscribe();
      unsubscribeNotifs();
      unsubscribeStories();
      unsubscribeFollowers();
    };
  }, [currentUser]);

  // Fetch missing user data for conversations
  useEffect(() => {
    conversations.forEach(async (conv) => {
      const otherId = conv.participantIds?.find(
        (id) => id !== currentUser?.uid,
      );
      if (
        otherId &&
        (!conv.participantNames?.[otherId] ||
          !conv.participantAvatars?.[otherId])
      ) {
        if (!userDataCache[otherId]) {
          const { getDoc, doc } = await import("firebase/firestore");
          const userDoc = await getDoc(doc(db, "users", otherId));
          if (userDoc.exists()) {
            const data = userDoc.data();
            setUserDataCache((prev) => ({
              ...prev,
              [otherId]: { name: data.name, avatar: data.avatar, statusNote: data.statusNote },
            }));
          }
        }
      }
    });
  }, [conversations, currentUser, userDataCache]);

  const [messageLimit, setMessageLimit] = useState(20);
  const [activityLimit, setActivityLimit] = useState(15);

  useEffect(() => {
    if (!activeChat || activeChat === "followers" || activeChat === "activity")
      return;

    if (currentUser) {
      import("../services/chatService").then((m) =>
        m.markConversationRead(activeChat, currentUser.uid),
      );
    }

    const unsubscribe = subscribeMessages(activeChat, (newMsgs) => {
      setMessagesCache((prev) => ({ ...prev, [activeChat]: newMsgs }));
    }, messageLimit);
    const unsubscribeTyping = subscribeTyping(activeChat, (users) => {
      setTypingUsers(users.filter((uid) => uid !== currentUser?.uid));
    });
    return () => {
      unsubscribe();
      unsubscribeTyping();
    };
  }, [activeChat, currentUser, messageLimit]);

  useEffect(() => {
    setMessageLimit(20); // Reset limit when chat changes
  }, [activeChat]);

  useEffect(() => {
    conversations.forEach((conv) => {
      const otherId = conv.participantIds.find((id) => id !== currentUser?.uid);
      if (otherId && !presenceData[otherId]) {
        subscribePresence(otherId, (data) => {
          setPresenceData((prev) => ({ ...prev, [otherId]: data }));
        });
      }
    });
  }, [conversations, currentUser]);



  const handleLongPress = (e: React.UIEvent, msgId: string) => {
    e.preventDefault();
    const x =
      "touches" in e
        ? (e as React.TouchEvent).touches[0].clientX
        : (e as React.MouseEvent).clientX;
    const y =
      "touches" in e
        ? (e as React.TouchEvent).touches[0].clientY
        : (e as React.MouseEvent).clientY;
    setContextMenu({
      x: Math.min(x, window.innerWidth - 200),
      y: Math.min(y, window.innerHeight - 250),
      msgId,
    });
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !inputText.trim() ||
      !activeChat ||
      activeChat === "followers" ||
      activeChat === "activity" ||
      !currentUser
    )
      return;

    const replyData = replyingTo
      ? {
          id: replyingTo.id,
          content: replyingTo.content,
          senderId: replyingTo.senderId,
          type: replyingTo.type,
          mediaUrl: replyingTo.mediaUrl,
        }
      : undefined;

    try {
      await sendMessage(
        activeChat,
        currentUser.uid,
        "text",
        inputText,
        undefined,
        undefined,
        replyData,
      );
      setInputText("");
      setReplyingTo(null);
      setTyping(activeChat, currentUser.uid, false);
    } catch (error) {
      console.error(error);
    }
  };

  const handleTyping = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);
    if (
      activeChat &&
      activeChat !== "followers" &&
      activeChat !== "activity" &&
      currentUser
    ) {
      setTyping(activeChat, currentUser.uid, e.target.value.length > 0);
    }
  };

  const handleContextMenu = (e: React.MouseEvent, msgId: string) => {
    e.preventDefault();
    let x = e.clientX;
    let y = e.clientY;

    const menuWidth = 200;
    const menuHeight = 240;

    if (x + menuWidth > window.innerWidth)
      x = window.innerWidth - menuWidth - 10;
    if (y + menuHeight > window.innerHeight)
      y = window.innerHeight - menuHeight - 10;

    setContextMenu({ x, y, msgId });
  };

  const touchTimerRef = useRef<NodeJS.Timeout | null>(null);

  const longPressedRef = useRef(false);

  const handleChatTouchStart = (e: React.TouchEvent | React.MouseEvent, convId: string, otherUid?: string) => {
    longPressedRef.current = false;
    const x = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const y = 'touches' in e ? e.touches[0].clientY : e.clientY;
    touchTimerRef.current = setTimeout(() => {
      longPressedRef.current = true;
      setChatContextMenu({ x, y, convId, otherUid });
    }, 500); // 500ms long press
  };

  const handleChatTouchEnd = () => {
    if (touchTimerRef.current) {
      clearTimeout(touchTimerRef.current);
    }
  };

  const closeContextMenu = () => {
    setContextMenu(null);
    setChatContextMenu(null);
  };

  const handleFollowBack = async (follower: any) => {
    if (!currentUser) return;
    try {
      await followUser(currentUser, {
        uid: follower.id,
        name: follower.name,
        avatar: follower.avatar,
      });
    } catch (error) {
      console.error(error);
    }
  };

  const filteredConversations = conversations.filter((conv) => {
    if (!searchQuery.trim()) return true;
    const otherId = conv.participantIds?.find((id) => id !== currentUser?.uid);
    const name =
      (conv.participantNames || {})[otherId || ""] ||
      userDataCache[otherId || ""]?.name ||
      "User";
    return name.toLowerCase().includes(searchQuery.toLowerCase());
  });

  const activeConversation = conversations.find((c) => c.id === activeChat);
  const otherParticipantId = activeConversation?.participantIds?.find(
    (id) => id !== currentUser?.uid,
  );
  const isGroup = activeConversation ? ((activeConversation as any).isGroup || !!(activeConversation as any).groupName || activeConversation.participantIds?.length > 2) : false;
  
  const activeContact = activeConversation
    ? {
        id: activeConversation.id,
        uid: isGroup ? activeConversation.id : otherParticipantId,
        name: isGroup 
          ? ((activeConversation as any).groupName || "Group Chat") 
          : (userDataCache[otherParticipantId || ""]?.name || (activeConversation.participantNames || {})[otherParticipantId || ""] || "User"),
        avatar: isGroup 
          ? ((activeConversation as any).groupAvatar) 
          : (userDataCache[otherParticipantId || ""]?.avatar || (activeConversation.participantAvatars || {})[otherParticipantId || ""] || `https://ui-avatars.com/api/?name=User&background=random`),
        online: isGroup ? false : (presenceData[otherParticipantId || ""]?.isOnline || false),
        lastSeen: isGroup ? 0 : (presenceData[otherParticipantId || ""]?.lastSeen || 0),
        isGroup
      }
    : null;

  const scrollToBottom = (force = false) => {
    if (shouldAutoScrollRef.current || force) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: force ? "auto" : "smooth" });
      }, 50);
    }
  };

  useEffect(() => {
    if (messagesContainerRef.current) {
      const { scrollTop, scrollHeight, clientHeight } = messagesContainerRef.current;
      // If we are somewhat close to the bottom, keep auto-scrolling
      shouldAutoScrollRef.current = scrollHeight - scrollTop - clientHeight < 200;
      
      // Handle pagination scroll adjustment
      if (scrollHeight > prevScrollHeightRef.current && scrollTop < 50) {
        // We loaded more messages at the top
        const diff = scrollHeight - prevScrollHeightRef.current;
        messagesContainerRef.current.scrollTop = scrollTop + diff;
      }
      prevScrollHeightRef.current = scrollHeight;
    }
    scrollToBottom();
  }, [messages, typingUsers, activeChat]);
  
  // reset scroll on chat change
  useEffect(() => {
     shouldAutoScrollRef.current = true;
  }, [activeChat]);

  const isSpecialChat = activeChat === "followers" || activeChat === "activity";

  const isMobile =
    typeof window !== "undefined" ? window.innerWidth < 768 : false;

  const unreadNotifsCount = notifications.filter((n) => !n.isRead).length;

  const renderedMessages = React.useMemo(
    () =>
      messages.map((msg, idx) => {
        const isMe = msg.senderId === currentUser?.uid;
        const prevMsg = messages[idx - 1];
        const nextMsg = messages[idx + 1];
        const isFirstInGroup = !prevMsg || prevMsg.senderId !== msg.senderId;
        const isLastInGroup = !nextMsg || nextMsg.senderId !== msg.senderId;

        let borderRadius = "rounded-3xl";
        if (isMe) {
          if (!isFirstInGroup && !isLastInGroup)
            borderRadius = "rounded-3xl rounded-tr-md rounded-br-md";
          else if (!isFirstInGroup && isLastInGroup)
            borderRadius = "rounded-3xl rounded-tr-md";
          else if (isFirstInGroup && !isLastInGroup)
            borderRadius = "rounded-3xl rounded-br-md";
        } else {
          if (!isFirstInGroup && !isLastInGroup)
            borderRadius = "rounded-3xl rounded-tl-md rounded-bl-md";
          else if (!isFirstInGroup && isLastInGroup)
            borderRadius = "rounded-3xl rounded-tl-md";
          else if (isFirstInGroup && !isLastInGroup)
            borderRadius = "rounded-3xl rounded-bl-md";
        }

        return (
          <motion.div
            key={msg.id}
            id={`msg-${msg.id}`}
            className={`flex ${isMe ? "justify-end" : "justify-start"} ${isFirstInGroup ? "mt-3" : "mt-0.5"} group relative touch-pan-y`}
            drag={!isMe ? "x" : false}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={{ left: 0, right: 0.2 }}
            onDragEnd={(e, info) => {
              if (info.offset.x > 50) {
                setReplyingTo(msg);
              }
            }}
            onContextMenu={(e) => handleLongPress(e, msg.id)}
          >
            {/* Swipe Reply Indicator */}
            {!isMe && (
              <div className="absolute left-[-40px] top-1/2 -translate-y-1/2 opacity-0 group-active:opacity-60 transition-opacity">
                <Reply className="w-5 h-5 text-gray-400" />
              </div>
            )}

            {!isMe && isLastInGroup && (
              <img
                src={activeContact?.isGroup ? (((activeConversation as any)?.participantAvatars || {})[msg.senderId] || userDataCache[msg.senderId]?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(((activeConversation as any)?.participantNames || {})[msg.senderId] || userDataCache[msg.senderId]?.name || "User")}&background=random`) : activeContact?.avatar}
                className="w-7 h-7 rounded-full mr-2 self-end mb-1 shadow-sm object-cover"
                alt="Avatar"
              />
            )}
            {!isMe && !isLastInGroup && <div className="w-9"></div>}

            {isMe && (
              <div className="hidden sm:group-hover:flex items-center opacity-0 group-hover:opacity-100 transition-opacity pr-2">
                <button
                  onClick={() => setReplyingTo(msg as any)}
                  className="p-1.5 hover:bg-black/5 rounded-full"
                >
                  <Reply className="w-4 h-4 text-gray-400 cursor-pointer" />
                </button>
              </div>
            )}

            <div
              className={`flex flex-col max-w-[75%] ${isMe ? "items-end" : "items-start"}`}
            >
              {activeContact?.isGroup && !isMe && isFirstInGroup && (
                <span className="text-[11px] text-gray-500 font-normal ml-1 mb-0.5 mt-1">{((activeConversation as any)?.participantNames?.[msg.senderId] || userDataCache[msg.senderId]?.name || "User")}</span>
              )}
              <div
                onContextMenu={(e) => handleContextMenu(e, msg.id)}
                onDoubleClick={async (e) => {
                  e.stopPropagation();
                  if (activeChat) {
                    try {
                      const { updateDoc, doc } =
                        await import("firebase/firestore");
                      await updateDoc(
                        doc(
                          db,
                          "conversations",
                          activeChat,
                          "messages",
                          msg.id,
                        ),
                        {
                          reaction:
                            (msg as any).reaction === "❤️" ? null : "❤️",
                        },
                      );
                    } catch (err) {}
                  }
                }}
                className={`relative flex flex-col ${isMe ? "items-end" : "items-start"} max-w-full select-none`}
              >
                {/* Reply preview inside message bubble if it's a reply */}
                {msg.replyTo && (
                  <div
                    className={`mb-1 px-2 py-1 rounded-md text-[11px] opacity-80 border-l-[3px] border-blue-400 cursor-pointer hover:opacity-100 transition-opacity max-w-full flex items-center ${isMe ? "bg-black/10 text-white border-white/40" : "bg-black/5 text-gray-800"}`}
                    onClick={() => {
                      const el = document.getElementById(
                        `msg-${msg.replyTo.id}`,
                      );
                      if (el) {
                        el.scrollIntoView({
                          behavior: "smooth",
                          block: "center",
                        });
                        el.style.backgroundColor = "rgba(59, 130, 246, 0.1)";
                        setTimeout(() => (el.style.backgroundColor = ""), 2000);
                      }
                    }}
                  >
                    <div className="flex-1 min-w-0 pr-1">
                      {msg.replyTo.type === "reel" ? (
                        <div className="flex items-center space-x-1.5">
                          <Play
                            className={`w-3 h-3 ${isMe ? "text-white" : "text-gray-500"}`}
                          />
                          <span className="font-normal">Reel</span>
                        </div>
                      ) : (
                        <p className="line-clamp-1 italic text-ellipsis break-words opacity-90 max-w-[250px] leading-tight">
                          "{msg.replyTo.content}"
                        </p>
                      )}
                    </div>
                    {msg.replyTo.type === "reel" && msg.replyTo.mediaUrl && (
                      <div className="w-6 h-8 rounded shrink-0 overflow-hidden ml-1">
                        <video
                          src={`${msg.replyTo.mediaUrl}#t=0.001`}
                          className="w-full h-full object-cover"
                          preload="metadata"
                        />
                      </div>
                    )}
                  </div>
                )}
                <div className="max-w-full relative">
                  {(() => {
                    const emojiRegex = /^[\p{Emoji}\s]+$/u;
                    const isEmojiOnly =
                      emojiRegex.test(msg.content.trim()) &&
                      Array.from(msg.content.trim()).length <= 5;

                    if (msg.type === "reel") {
                      return (
                        <div
                          className="relative w-48 aspect-[9/16] rounded-2xl overflow-hidden cursor-pointer shadow-md bg-black group"
                          onClick={() => {
                            import("../services/postService")
                              .then((s) => s.getPost(msg.postId))
                              .then((reel) => {
                                if (reel) {
                                  setViewingReel({ ...reel, single: true });
                                  setViewingReelContext("chat");
                                }
                              });
                          }}
                        >
                          <video
                            src={`${msg.mediaUrl}#t=0.001`}
                            className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition-transform"
                            preload="metadata"
                          />
                          <div className="absolute inset-0 flex flex-col items-center justify-center p-2 text-center pointer-events-none z-10">
                            <div className="bg-black/60 p-3 rounded-full mb-3">
                              <Play className="w-8 h-8 text-white fill-white drop-shadow-md" />
                            </div>
                            <span className="text-white font-normal text-[13px] drop-shadow-md bg-black/60 px-3 py-1.5 rounded-xl border border-white/10 line-clamp-2">
                              {msg.content}
                            </span>
                          </div>
                        </div>
                      );
                    } else if (msg.type === "voice") {
                      return (
                        <div
                          className={`px-4 py-2 flex items-center space-x-3 shadow-sm ${borderRadius} ${isMe ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white" : "bg-gray-100 text-gray-900 border border-gray-100"}`}
                        >
                          <button
                            onClick={() => {
                              const audio = document.getElementById(
                                `audio-${msg.id}`,
                              ) as HTMLAudioElement;
                              if (audio) {
                                if (audio.paused) audio.play();
                                else audio.pause();
                              }
                            }}
                            className={`p-2 rounded-full flex-shrink-0 transition-transform active:scale-95 ${isMe ? "bg-white text-blue-600 hover:bg-gray-50 shadow-sm" : "bg-blue-600 text-white shadow-md"}`}
                          >
                            <Play className="w-3.5 h-3.5 fill-current" />
                          </button>
                          <div className="relative flex-1 w-24 sm:w-32 h-1.5 bg-black/10 rounded-full overflow-hidden">
                            <div
                              id={`audio-progress-${msg.id}`}
                              className={`absolute top-0 left-0 h-full transition-all duration-75 ${isMe ? "bg-white" : "bg-blue-600"}`}
                              style={{ width: "0%" }}
                            ></div>
                          </div>
                          <span className="text-[11px] font-normal tracking-tighter opacity-90">
                            {msg.replyTo?.duration
                              ? `0:${msg.replyTo.duration.toString().padStart(2, "0")}`
                              : "0:03"}
                          </span>
                          <audio
                            id={`audio-${msg.id}`}
                            src={msg.mediaUrl}
                            className="hidden"
                            onTimeUpdate={(e) => {
                              const audio = e.target as HTMLAudioElement;
                              const progress =
                                (audio.currentTime / (audio.duration || 1)) *
                                100;
                              const bar = document.getElementById(
                                `audio-progress-${msg.id}`,
                              );
                              if (bar) bar.style.width = `${progress}%`;
                            }}
                            onEnded={() => {
                              const bar = document.getElementById(
                                `audio-progress-${msg.id}`,
                              );
                              if (bar) bar.style.width = "0%";
                            }}
                          />
                        </div>
                      );
                    } else if (msg.type === "audio") {
                      return (
                        <div
                          className={`px-4 py-3 shadow-sm ${borderRadius} ${isMe ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white" : "bg-gray-100 text-gray-900 border border-gray-100"}`}
                        >
                          <audio
                            controls
                            src={msg.mediaUrl}
                            className={`h-8 ${isMe ? "invert filter grayscale" : ""}`}
                            style={{ maxWidth: "200px" }}
                          ></audio>
                        </div>
                      );
                    } else if (msg.type === "image") {
                      return (
                        <div
                          className={`relative group cursor-pointer rounded-2xl overflow-hidden shadow-sm max-w-[240px] border ${isMe ? "border-blue-400" : "border-gray-100"}`}
                          onClick={() =>
                            setViewingMedia({
                              type: "image",
                              url: msg.mediaUrl!,
                              user: {
                                name: activeContact?.name || "",
                                avatar: activeContact?.avatar || "",
                              },
                            })
                          }
                        >
                          <img
                            src={msg.mediaUrl}
                            alt="Sent image"
                            className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-black/10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center pointer-events-none">
                            <div className="bg-black/60 text-white text-[11px] font-normal px-3 py-1.5 rounded-full backdrop-blur-sm">
                              View Full Screen
                            </div>
                          </div>
                        </div>
                      );
                    } else if (isEmojiOnly) {
                      return (
                        <div className="text-[44px] leading-none drop-shadow-sm px-2 py-1">
                          {msg.content}
                        </div>
                      );
                    } else {
                      return (
                        <div
                          className={`px-4 py-2.5 text-[15px] shadow-sm whitespace-pre-wrap break-words inline-block ${borderRadius} ${isMe ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white" : "bg-gray-100 text-gray-900 border border-gray-100"}`}
                        >
                          {msg.content}
                        </div>
                      );
                    }
                  })()}
                </div>
                {(msg as any).reaction && (
                  <div
                    className={`absolute -bottom-3 ${isMe ? "right-2" : "left-2"} bg-white border border-gray-100 rounded-full px-1.5 py-0.5 text-sm shadow-sm z-10`}
                  >
                    {(msg as any).reaction}
                  </div>
                )}
              </div>
              {isLastInGroup && (
                <div
                  className={`flex items-center mt-1 space-x-1 ${isMe ? "justify-end" : "justify-start"}`}
                >
                  <span className="text-[11px] text-gray-500 font-normal">
                    {(() => {
                      try {
                        const d = msg.createdAt?.toDate
                          ? msg.createdAt.toDate()
                          : new Date(msg.createdAt);
                        if (!isNaN(d.getTime())) {
                          const diff = Math.floor((new Date().getTime() - d.getTime()) / 1000);
                          if (diff < 60) return "Just now";
                          return d.toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          });
                        }
                      } catch (e) {}
                      return "Just now";
                    })()}
                  </span>
                  {isMe && <CheckCheck className="w-3.5 h-3.5 text-blue-500" />}
                </div>
              )}
            </div>

            {!isMe && (
              <div className="hidden sm:group-hover:flex items-center opacity-0 group-hover:opacity-100 transition-opacity pl-2">
                <button
                  onClick={() => setReplyingTo(msg as any)}
                  className="p-1.5 hover:bg-black/5 rounded-full"
                >
                  <Reply className="w-4 h-4 text-gray-400 cursor-pointer" />
                </button>
              </div>
            )}
          </motion.div>
        );
      }),
    [messages, currentUser, activeContact, chatTheme, activeChat],
  );

  return (
    <div
      className="h-full w-full flex bg-white overflow-hidden relative"
      onClick={closeContextMenu}
    >
      {/* Left Sidebar (Contacts) */}
      <div
        className={`w-full md:w-[350px] flex-shrink-0 border-r border-gray-100 flex-col h-full bg-white z-10 ${activeChat ? "hidden md:flex" : "flex"}`}
      >
        {/* Header */}
        <div className="px-4 py-3 flex items-center justify-between sticky top-0 bg-white z-10 w-full min-h-[60px]">
          {isSearchExpanded ? (
            <div className="relative flex items-center flex-1 animate-in fade-in slide-in-from-right-2">
              <Search className="w-5 h-5 absolute left-3 text-gray-400" />
              <input 
                type="text" 
                placeholder="Search friends..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-gray-100 rounded-full pl-10 pr-8 py-2 text-[14px] focus:outline-none focus:ring-2 focus:ring-blue-100 transition-all font-normal text-gray-900"
                autoFocus
              />
              <button onClick={() => { setIsSearchExpanded(false); setSearchQuery(''); }} className="absolute right-3 p-1 text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>
          ) : (
            <>
              <button
                className="p-1 hover:bg-gray-100 rounded-full transition-colors relative"
                onClick={() => setShowCreateGroup(true)}
              >
                <UserPlus
                  className="w-[26px] h-[26px] text-gray-900"
                  strokeWidth={2}
                />
              </button>
              <div 
                className="flex items-center space-x-1 cursor-pointer absolute left-1/2 -translate-x-1/2 select-none"
                onClick={() => setShowPrivacySheet(true)}
              >
                <h1 className="text-[17px] font-normal text-gray-900 tracking-tight">
                  Inbox
                </h1>
                <ChevronDown
                  className="w-4 h-4 text-gray-900 mt-[2px]"
                  strokeWidth={2.5}
                />
                {privacyMode === 'private' && (
                  <div className="absolute -right-3 top-[-2px]">
                    <EyeOff className="w-3 h-3 text-gray-500" strokeWidth={3} />
                  </div>
                )}
              </div>
              <button
                className="p-1 hover:bg-gray-100 rounded-full transition-colors"
                onClick={() => setIsSearchExpanded(true)}
              >
                <Search
                  className="w-[26px] h-[26px] text-gray-900"
                  strokeWidth={2}
                />
              </button>
            </>
          )}
        </div>

        {/* Scrollable Area (Stories + Contacts) */}
        <div className="flex-1 overflow-y-auto scrollbar-hide pb-[80px]">
          {/* Small Stories with Notes block */}
          {!searchQuery.trim() && (
          <div className="pb-2">
            <div className="flex space-x-2 overflow-x-auto scrollbar-hide px-4">
              <div
                className="flex flex-col items-center flex-shrink-0 cursor-pointer pt-[20px]"
              >
                <div className="relative">
                  {/* Tooltip bubble */}
                  <div 
                    onClick={() => setShowStatusInput(true)}
                    className="absolute top-1/4 -translate-y-[120%] left-1/2 -translate-x-1/2 bg-white drop-shadow-md shadow-[0_2px_8px_rgba(0,0,0,0.06)] border border-gray-100 rounded-xl px-2.5 py-1.5 z-20 w-auto max-w-[90px] cursor-pointer hover:bg-gray-50 transition-colors"
                  >
                    <span className="text-[11px] font-medium text-gray-800 leading-tight block text-center truncate">
                      {(currentUser as any)?.statusNote || "Note+"}
                    </span>
                    <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-white border-b border-r border-gray-100 rotate-45"></div>
                  </div>
                  <div onClick={() => setShowCreateStory(true)} className="cursor-pointer transition-transform active:scale-95">
                    <img
                      src={
                        currentUser?.avatar ||
                        `https://ui-avatars.com/api/?name=${currentUser?.name || "Me"}&background=random`
                      }
                      className="w-[84px] h-[84px] rounded-full object-cover border border-gray-100"
                      alt="Me"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute bottom-0 right-0 w-7 h-7 bg-[#20D5EC] rounded-full border-[3px] border-white flex items-center justify-center">
                      <Plus className="w-5 h-5 text-white" strokeWidth={3} />
                    </div>
                  </div>
                </div>
                <span className="text-[13px] font-normal text-gray-800 mt-2">
                  Create
                </span>
              </div>



              {followers.filter(f => inboxStories.some(s => s.authorId === f.id)).map(follower => {
                  const authorId = follower.id;
                  const authorStories = inboxStories.filter(s => s.authorId === authorId);
                  const firstStory = authorStories[0];
                  
                  const isViewed = viewedInboxStories[authorId as string];
                  const hasStory = !!firstStory;
                  
                  // Use follower info directly, fallback to cache
                  const authorInfo = { 
                    name: userDataCache[authorId]?.name || follower.name, 
                    avatar: userDataCache[authorId]?.avatar || follower.avatar as string, 
                    statusNote: follower.statusNote || userDataCache[authorId]?.statusNote 
                  };
                  
                  return (
                    <div 
                      key={authorId} 
                      className="flex flex-col items-center flex-shrink-0 cursor-pointer pt-[20px] relative" 
                      onClick={() => {
                        if (hasStory) {
                          setViewingStoryId(firstStory.id);
                          const newViewed = {...viewedInboxStories, [authorId as string]: true};
                          setViewedInboxStories(newViewed);
                          localStorage.setItem('viewedInboxStories', JSON.stringify(newViewed));
                        } else {
                          // Find conversation and open chat
                          const conv = conversations.find(c => c.participantIds?.includes(authorId as string) && c.participantIds?.length === 2);
                          if (conv) setActiveChat(conv.id);
                        }
                      }}
                    >
                      {authorInfo.statusNote && (
                        <div className="absolute top-1/4 -translate-y-[120%] left-1/2 -translate-x-1/2 bg-white drop-shadow-md shadow-[0_2px_8px_rgba(0,0,0,0.06)] border border-gray-100 rounded-xl px-2.5 py-1.5 z-20 w-auto max-w-[90px]">
                          <span className="text-[11px] font-medium text-gray-800 leading-tight block text-center truncate">
                            {authorInfo.statusNote}
                          </span>
                          <div className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 bg-white border-b border-r border-gray-100 rotate-45"></div>
                        </div>
                      )}
                      <div className={`w-[84px] h-[84px] rounded-full p-[3px] transition-transform active:scale-95 ${!hasStory ? '' : isViewed ? 'bg-gray-200' : 'bg-gradient-to-tr from-yellow-400 via-red-500 to-purple-500'}`}>
                        <div className="w-full h-full rounded-full border-[3px] border-white overflow-hidden bg-gray-100 relative">
                          <img src={authorInfo.avatar} alt={authorInfo.name} className="w-full h-full object-cover" />
                        </div>
                      </div>
                      <span className="text-[13px] font-normal text-gray-800 mt-2 truncate w-[84px] text-center">{authorInfo.name.split(' ')[0]}</span>
                    </div>
                  );
              })}
            </div>
          </div>
          )}

          {/* Contacts List */}
          <div className="pt-2">
            {!searchQuery.trim() && (
              <>
                <div
                  onClick={() => setActiveChat("followers")}
                  className="flex items-center justify-between px-4 py-3 cursor-pointer active:bg-gray-50 transition-colors"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="relative flex-shrink-0 w-14 h-14 bg-[#1DA1F2] rounded-full flex items-center justify-center">
                      <UserPlus className="w-7 h-7 text-white" strokeWidth={2} />
                    </div>
                    <div className="flex flex-col min-w-0 pr-2">
                      <h3 className="font-normal text-[16px] text-gray-900 tracking-tight">
                        New followers
                      </h3>
                      <p className={`text-[14px] truncate ${followers.length > lastCheckedFollowers ? "text-gray-900 font-normal" : "text-gray-500"}`}>
                        {followers.length > 0
                          ? `${followers[0].name || "Someone"} started followin...`
                          : "No new followers"}
                      </p>
                    </div>
                  </div>
                  {followers.length > lastCheckedFollowers && (
                    <div className="flex-shrink-0 bg-[#FE2C55] text-white text-[12px] font-normal rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center">
                      {followers.length - lastCheckedFollowers > 99
                        ? "99+"
                        : followers.length - lastCheckedFollowers}
                    </div>
                  )}
                </div>

                <div
                  onClick={() => setActiveChat("activity")}
                  className="flex items-center justify-between px-4 py-3 cursor-pointer active:bg-gray-50 transition-colors"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="relative flex-shrink-0 w-14 h-14 bg-[#FE2C55] rounded-full flex items-center justify-center">
                      <Heart
                        className="w-6 h-6 text-white fill-white mt-0.5"
                        strokeWidth={2.5}
                      />
                    </div>
                    <div className="flex flex-col min-w-0 pr-2">
                      <h3 className="font-normal text-[16px] text-gray-900 tracking-tight">
                        Activity
                      </h3>
                      <p className={`text-[14px] truncate ${unreadNotifsCount > 0 ? 'text-gray-900 font-normal' : 'text-gray-500'}`}>
                        {notifications.length > 0
                          ? (() => {
                              const notif = notifications[0];
                              switch(notif?.type) {
                                  case 'like': return `${notif.actorName || "Someone"} liked your post.`;
                                  case 'comment': return `${notif.actorName || "Someone"} left a comment.`;
                                  case 'follow': return `${notif.actorName || "Someone"} started following you.`;
                                  default: return `${notif?.actorName || "Someone"} interacted with you.`;
                              }
                          })()
                          : "No new activity"}
                      </p>
                    </div>
                  </div>
                  {unreadNotifsCount > 0 && (
                    <div className="flex-shrink-0 bg-[#FE2C55] text-white text-[12px] font-normal rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center">
                      {unreadNotifsCount > 99 ? "99+" : unreadNotifsCount}
                    </div>
                  )}
                </div>
              </>
            )}

            {filteredConversations.map((conv, idx) => {
              const isGroup = (conv as any).isGroup || !!(conv as any).groupName || (conv.participantIds ? conv.participantIds.length > 2 : false);
              const otherId = isGroup ? undefined : conv.participantIds?.find(
                (id) => id !== currentUser?.uid,
              );
              const name = isGroup
                ? (conv as any).groupName || "Group Chat"
                : userDataCache[otherId || ""]?.name ||
                  (conv.participantNames || {})[otherId || ""] ||
                  "User";
              const avatar = isGroup
                ? (conv as any).groupAvatar
                : userDataCache[otherId || ""]?.avatar ||
                  (conv.participantAvatars || {})[otherId || ""] ||
                  `https://ui-avatars.com/api/?name=${name}&background=random`;
              const unreadMessages =
                currentUser &&
                conv.unreadCount &&
                conv.unreadCount[currentUser.uid]
                  ? conv.unreadCount[currentUser.uid]
                  : 0;

              let timeStr = "Just now";
              if (conv.lastMessageTime) {
                const d =
                  (conv.lastMessageTime as any)?.toDate?.() ||
                  new Date(conv.lastMessageTime);
                if (!isNaN(d.getTime())) {
                  const diff = Math.floor(
                    (new Date().getTime() - d.getTime()) / 1000,
                  );
                  if (diff < 60) {
                    timeStr = "Just now";
                  } else if (diff < 86400) {
                    timeStr = `${d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`;
                  } else timeStr = `${Math.floor(diff / 86400)}d`;
                }
              }

              const hasStory = otherId && inboxStories.some(s => s.authorId === otherId);

              const otherMembers = isGroup ? conv.participantIds.filter(id => id !== currentUser?.uid) : [];

              return (
                <React.Fragment key={conv.id}>
                  <div
                    onClick={(e) => {
                      if (longPressedRef.current) {
                        e.preventDefault();
                        e.stopPropagation();
                        return;
                      }
                      if (document.querySelector('.fixed.bg-white.rounded-2xl.shadow-2xl.border.border-gray-100.py-2.w-48.z-50')) return;
                      setActiveChat(conv.id)
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      setChatContextMenu({ x: e.clientX, y: e.clientY, convId: conv.id, otherUid: !isGroup ? otherId : undefined });
                    }}
                    onTouchStart={(e) => handleChatTouchStart(e, conv.id, !isGroup ? otherId : undefined)}
                    onTouchEnd={handleChatTouchEnd}
                    onTouchMove={handleChatTouchEnd}
                    onMouseDown={(e) => handleChatTouchStart(e, conv.id, !isGroup ? otherId : undefined)}
                    onMouseUp={handleChatTouchEnd}
                    onMouseMove={handleChatTouchEnd}
                    className="flex items-center justify-between px-4 py-3 cursor-pointer active:bg-gray-50 transition-colors group"
                  >
                    <div className="flex items-center space-x-3 min-w-0">
                      <div
                        className="relative flex-shrink-0"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (isGroup) {
                            setActiveChat(conv.id);
                            setShowChatSettings(true);
                          } else {
                            setViewingUser({ uid: otherId || "", name, avatar: avatar as string });
                            pushPage("profile");
                          }
                        }}
                      >
                        {isGroup && !avatar ? (
                          <div className="group-hover:opacity-90 transition-opacity">
                            <GroupAvatar members={otherMembers.slice(0, 3).map(id => (conv.participantAvatars || {})[id] || userDataCache[id]?.avatar || `https://ui-avatars.com/api/?name=User`)} sizeClass="w-14 h-14" />
                          </div>
                        ) : (
                          <img
                            src={avatar as string}
                            alt={name}
                            loading="lazy"
                            className="w-14 h-14 rounded-full object-cover group-hover:opacity-90 transition-opacity"
                            referrerPolicy="no-referrer"
                          />
                        )}
                      </div>
                      <div className="flex flex-col min-w-0 pr-2 space-y-0.5">
                        <h3
                          className={`text-[16px] truncate ${typeof unreadMessages === "number" && unreadMessages > 0 ? "font-normal text-gray-900" : "font-normal text-gray-900"}`}
                        >
                          {name}
                        </h3>
                        <div className="flex items-center text-[14px]">
                          <p
                            className={`truncate max-w-[150px] md:max-w-[200px] ${typeof unreadMessages === "number" && unreadMessages > 0 ? "text-gray-900 font-normal" : "text-gray-500 font-normal"}`}
                          >
                            {conv.lastMessage || "Sent a message"}
                          </p>
                          <span className="text-gray-500 mx-1">·</span>
                          <span
                            className={`${typeof unreadMessages === "number" && unreadMessages > 0 ? "text-gray-900 font-normal" : "text-gray-500 font-normal"} whitespace-nowrap`}
                          >
                            {timeStr.replace("Sent ", "")}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex-shrink-0 ml-2">
                      {typeof unreadMessages === "number" &&
                      unreadMessages > 0 ? (
                        <div className="bg-[#FE2C55] text-white text-[12px] font-normal rounded-full min-w-[22px] h-[22px] px-1.5 flex items-center justify-center">
                          {unreadMessages > 99 ? "99+" : unreadMessages}
                        </div>
                      ) : (
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveChat(conv.id);
                            setTimeout(
                              () => fileInputRef.current?.click(),
                              100,
                            );
                          }}
                          className="p-1 px-[5px] border-[1.5px] border-gray-300 rounded-full text-gray-800 bg-white shadow-sm active:scale-95 transition-transform"
                        >
                          <Camera
                            className="w-[18px] h-[18px]"
                            strokeWidth={2.5}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>

      {/* Right Chat Area */}
      <AnimatePresence>
        {activeChat ? (
          isSpecialChat ? (
            <motion.div
              key="special"
              initial={isMobile ? { x: "100%" } : { opacity: 1, x: 0 }}
              animate={isMobile ? { x: 0 } : { opacity: 1, x: 0 }}
              exit={isMobile ? { x: "100%" } : { opacity: 0, x: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 300, mass: 0.8 }}
              className="fixed inset-0 z-[100] md:relative md:z-auto flex-1 flex flex-col h-full bg-white will-change-transform"
            >
              <div className="h-[72px] px-4 border-b border-gray-100 flex items-center space-x-4 bg-white/90 backdrop-blur-md sticky top-0 z-20">
                <button
                  className="md:hidden p-2 -ml-2 hover:bg-black/5 rounded-full"
                  onClick={() => setActiveChat(null)}
                >
                  <ArrowLeft className="w-6 h-6 text-gray-900" />
                </button>
                <h2 className="font-normal text-[16px] leading-tight text-gray-900">
                  {activeChat === "followers" ? "New followers" : "Activity"}
                </h2>
              </div>
              <div className="flex-1 overflow-y-auto p-2 md:p-4">
                {activeChat === "followers" ? (
                  <div className="space-y-1">
                    {followers.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-gray-500 space-y-4 py-20">
                        <UserPlus className="w-16 h-16 text-gray-200" />
                        <p className="font-normal text-lg">
                          No new followers yet
                        </p>
                      </div>
                    ) : (
                      followers.slice(0, 50).map((f: any) => (
                        <FollowerItem
                          key={f.id}
                          follower={f}
                          currentUser={currentUser}
                          onFollowBack={handleFollowBack}
                        />
                      ))
                    )}
                  </div>
                ) : (
                  <div 
                    className="space-y-0"
                    onScroll={(e) => {
                      if (e.currentTarget.scrollHeight - e.currentTarget.scrollTop <= e.currentTarget.clientHeight + 50) {
                        setActivityLimit(prev => prev + 15);
                      }
                    }}
                  >
                    {notifications.length === 0 ? (
                      <div className="flex flex-col items-center justify-center h-full text-gray-500 space-y-4 py-20">
                        <Bell className="w-16 h-16 text-gray-200" />
                        <p className="font-normal text-lg">No activity yet</p>
                      </div>
                    ) : (
                      notifications.slice(0, activityLimit || 15).map((n) => (
                        <div
                          key={n.id}
                          className="flex items-center space-x-3 px-4 py-3 border-b border-gray-50 hover:bg-gray-50 cursor-pointer transition-all group"
                          onClick={() => {
                            if (n.postId && n.postMedia) {
                              const {
                                setHighlightedCommentId,
                                setHighlightedPostId,
                                setShowLikesList,
                                setTargetLikesPostId,
                                setViewingReel,
                                setViewingMedia,
                              } = useAppStore.getState();

                              if (n.type === "like") {
                                setTargetLikesPostId(n.postId);
                                setShowLikesList(true);
                              } else if (
                                n.type === "comment" ||
                                n.type === "reply" ||
                                n.type === "mention" ||
                                n.type === "comment_like"
                              ) {
                                setHighlightedCommentId(n.targetId);
                                setHighlightedPostId(n.postId);
                              }

                              const isReel =
                                n.postMedia.includes(".mp4") ||
                                n.postMedia.includes("video");
                              const postAuthor = {
                                name: n.postAuthorName || n.actorName,
                                avatar: n.postAuthorAvatar || n.actorAvatar,
                              };

                              if (isReel) {
                                setViewingReel({
                                  id: n.postId,
                                  authorId: n.actorId,
                                  authorName: postAuthor.name,
                                  authorAvatar: postAuthor.avatar,
                                  media: [n.postMedia],
                                  text: "",
                                  type: "reel",
                                  likesCount: 0,
                                  commentsCount: 0,
                                  single: true,
                                });
                              } else {
                                setViewingMedia({
                                  url: n.postMedia,
                                  type: "post",
                                  user: postAuthor,
                                });
                              }
                            } else {
                              setViewingUser({
                                uid: n.actorId,
                                name: n.actorName,
                                avatar: n.actorAvatar,
                              });
                              pushPage("profile");
                            }
                          }}
                        >
                          <div
                            className="relative flex-shrink-0"
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewingUser({
                                uid: n.actorId,
                                name: n.actorName,
                                avatar: n.actorAvatar,
                              });
                              pushPage("profile");
                            }}
                          >
                            <img
                              src={
                                n.actorAvatar ||
                                `https://ui-avatars.com/api/?name=${encodeURIComponent(n.actorName || "User")}&background=random`
                              }
                              className="w-12 h-12 rounded-full object-cover shadow-sm border border-gray-100"
                              alt="actor"
                              referrerPolicy="no-referrer"
                            />
                            <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-white rounded-full flex items-center justify-center shadow-sm border border-gray-100 scale-90">
                              {n.type === "like" && (
                                <Heart className="w-3 h-3 text-red-500 fill-red-500" />
                              )}
                              {n.type === "comment" && (
                                <MessageCircle className="w-3 h-3 text-blue-500 fill-blue-500" />
                              )}
                              {n.type === "follow" && (
                                <UserPlus className="w-3 h-3 text-purple-500" />
                              )}
                            </div>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-[14px] leading-snug">
                              <span className="font-normal text-gray-900 hover:underline">
                                {n.actorName || "User"}
                              </span>
                              <span className={`${n.type === "follow" ? "text-gray-900 font-normal" : "text-gray-600"} ml-1`}>
                                {n.type === "like" && "liked your post."}
                                {n.type === "comment" &&
                                  `commented: ${n.content}`}
                                {n.type === "follow" &&
                                  "started following you."}
                                {n.type === "mention" && "mentioned you."}
                                {n.type === "favorite" && "saved your post."}
                                {n.type === "reply" &&
                                  `replied to your comment: ${n.content}`}
                                {n.type === "comment_like" &&
                                  "liked your comment."}
                              </span>
                            </p>
                            <p className="text-[10px] text-gray-400 mt-0.5 font-normal uppercase tracking-tight">
                              {(() => {
                                const timestamp = n.createdAt;
                                if (!timestamp) return "Just now";
                                try {
                                  const date = timestamp?.toDate
                                    ? timestamp.toDate()
                                    : timestamp instanceof Date
                                      ? timestamp
                                      : new Date(timestamp);
                                  if (isNaN(date.getTime())) return "Just now";
                                  const now = new Date();
                                  const diff = Math.floor(
                                    (now.getTime() - date.getTime()) / 1000,
                                  );
                                  if (diff < 60) return "Just now";
                                  if (diff < 3600)
                                    return `${Math.floor(diff / 60)}m ago`;
                                  if (diff < 86400)
                                    return `${Math.floor(diff / 3600)}h ago`;
                                  return date.toLocaleDateString();
                                } catch (e) {
                                  return "Just now";
                                }
                              })()}
                            </p>
                          </div>
                          {n.postMedia && (
                            <div className="w-12 h-16 rounded-lg overflow-hidden flex-shrink-0 border border-gray-100 shadow-sm group-hover:opacity-80 transition-opacity bg-gray-50">
                              {n.postMedia.includes(".mp4") ||
                              n.postMedia.includes("video") ? (
                                <div className="relative w-full h-full">
                                  <video
                                    src={n.postMedia}
                                    className="w-full h-full object-cover"
                                  />
                                  <div className="absolute inset-0 flex items-center justify-center bg-black/10">
                                    <Play className="w-4 h-4 text-white fill-white" />
                                  </div>
                                </div>
                              ) : (
                                <img
                                  src={n.postMedia}
                                  className="w-full h-full object-cover"
                                  alt="thumb"
                                  referrerPolicy="no-referrer"
                                />
                              )}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="regular"
              initial={isMobile ? { x: "100%" } : { opacity: 1, x: 0 }}
              animate={isMobile ? { x: 0 } : { opacity: 1, x: 0 }}
              exit={isMobile ? { x: "100%" } : { opacity: 0, x: 0 }}
              transition={{ type: "spring", damping: 30, stiffness: 300, mass: 0.8 }}
              className={`fixed inset-0 z-[100] md:relative md:z-auto flex-1 flex flex-col h-full ${chatTheme} will-change-transform`}
            >
              {/* Chat Header */}
              <div
                className={`h-[72px] px-4 border-b border-gray-100 flex items-center justify-between ${chatTheme === "bg-white" ? "bg-white/90" : "bg-transparent"} backdrop-blur-md sticky top-0 z-20 transition-colors duration-300`}
              >
                <div
                  className="flex items-center space-x-3 cursor-pointer group"
                  onClick={() => setShowChatSettings(true)}
                >
                  <button
                    className="md:hidden p-2 -ml-2 hover:bg-black/5 rounded-full"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveChat(null);
                    }}
                  >
                    <ArrowLeft
                      className={`w-6 h-6 ${chatTheme === "bg-white" ? "text-gray-900" : "text-gray-800"}`}
                    />
                  </button>
                  {activeContact?.isGroup && !activeContact.avatar ? (
                    <div className="cursor-pointer group-hover:opacity-80 transition-opacity mr-3">
                      <GroupAvatar members={activeConversation?.participantIds?.filter(id => id !== currentUser?.uid).slice(0, 3).map(id => (activeConversation?.participantAvatars || {})[id] || userDataCache[id]?.avatar || `https://ui-avatars.com/api/?name=User`) || []} sizeClass="w-11 h-11" />
                    </div>
                  ) : (
                    <img
                      src={activeContact?.avatar as string}
                      alt="Avatar"
                      className="w-11 h-11 rounded-full object-cover shadow-sm border border-gray-100 group-hover:opacity-80 transition-opacity mr-3"
                    />
                  )}
                  <div>
                    <h2
                      className={`font-normal text-[16px] leading-tight ${chatTheme === "bg-white" ? "text-gray-900" : "text-gray-900"}`}
                    >
                      {activeContact?.name}
                    </h2>
                    <p
                      className={`text-[12px] font-normal ${chatTheme === "bg-white" ? "text-gray-500" : "text-gray-700"}`}
                    >
                      {activeContact?.online ? "Active now" : activeContact?.lastSeen ? `Active ${formatTime(activeContact.lastSeen)}` : "Offline"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center space-x-2">
                  <button
                    onClick={() => setShowChatSettings(true)}
                    className="p-2.5 hover:bg-black/5 rounded-full transition-colors"
                  >
                    <Info
                      className={`w-6 h-6 ${chatTheme === "bg-white" ? "text-gray-900" : "text-gray-800"}`}
                      strokeWidth={1.5}
                    />
                  </button>
                </div>
              </div>

              {/* Messages Area */}
              <div 
                ref={messagesContainerRef}
                className="flex-1 overflow-y-auto p-4 space-y-0.5 scrollbar-hide flex flex-col justify-start"
                onScroll={(e) => {
                  if (e.currentTarget.scrollTop < 20) {
                    setMessageLimit((prev: number) => prev + 20);
                  }
                  // Update auto-scroll ref based on regular scrolling
                  const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
                  shouldAutoScrollRef.current = scrollHeight - scrollTop - clientHeight < 200;
                }}
              >
                <div className="flex flex-col items-center justify-center py-8">
                  <img
                    src={activeContact?.avatar}
                    className="w-24 h-24 rounded-full object-cover shadow-md mb-4 cursor-pointer hover:opacity-80 transition-opacity"
                    alt="Profile"
                    onClick={() => {
                      if (activeContact?.uid) {
                        setViewingUser({
                          uid: activeContact.uid,
                          name: activeContact.name,
                          avatar: activeContact.avatar,
                        });
                        pushPage("profile");
                      }
                    }}
                  />
                  <h2
                    className={`text-xl font-normal cursor-pointer hover:underline ${chatTheme === "bg-white" ? "text-gray-900" : "text-gray-900"}`}
                    onClick={() => {
                      if (activeContact?.isGroup) {
                        setShowChatSettings(true);
                      } else if (activeContact?.uid) {
                        setViewingUser({
                          uid: activeContact.uid,
                          name: activeContact.name,
                          avatar: activeContact.avatar,
                        });
                        pushPage("profile");
                      }
                    }}
                  >
                    {activeContact?.name}
                  </h2>
                  {!activeContact?.isGroup && (
                    <button
                      onClick={() => {
                        if (activeContact?.uid) {
                          setViewingUser({
                            uid: activeContact.uid,
                            name: activeContact.name,
                            avatar: activeContact.avatar,
                          });
                          pushPage("profile");
                        }
                      }}
                      className="mt-4 bg-black/5 hover:bg-black/10 text-gray-900 font-normal px-4 py-1.5 rounded-lg transition-colors text-sm"
                    >
                      View Profile
                    </button>
                  )}
                </div>

                {renderedMessages}

                {typingUsers.length > 0 && (
                  <div className="flex justify-start mt-3">
                    <img
                      src={activeContact?.isGroup ? (((activeConversation as any)?.participantAvatars || {})[typingUsers[0]] || userDataCache[typingUsers[0]]?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(((activeConversation as any)?.participantNames || {})[typingUsers[0]] || userDataCache[typingUsers[0]]?.name || "User")}&background=random`) : activeContact?.avatar}
                      className="w-7 h-7 rounded-full mr-2 self-end mb-1 shadow-sm object-cover"
                      alt="Avatar"
                    />
                    <div
                      className={`px-4 py-3 rounded-3xl rounded-bl-md shadow-sm flex items-center space-x-1 ${chatTheme === "bg-white" ? "bg-gray-100" : "bg-white/50 backdrop-blur-sm"}`}
                    >
                      <div
                        className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                        style={{ animationDelay: "0ms" }}
                      ></div>
                      <div
                        className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                        style={{ animationDelay: "150ms" }}
                      ></div>
                      <div
                        className="w-2 h-2 bg-gray-400 rounded-full animate-bounce"
                        style={{ animationDelay: "300ms" }}
                      ></div>
                    </div>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input Area */}
              <div
                className={`p-3 md:p-4 ${chatTheme === "bg-white" ? "bg-white" : "bg-transparent"} z-10 pb-6 transition-colors duration-300 w-full flex flex-col`}
              >
                {replyingTo && (
                  <div className="flex items-center justify-between bg-gray-100/90 rounded-lg px-2 py-1.5 border border-gray-200 mx-1 mb-1 z-0 shadow-sm relative">
                    <div className="flex-1 min-w-0 border-l-[3px] border-blue-500 pl-2 flex items-center">
                      {replyingTo.type === "reel" && replyingTo.mediaUrl && (
                        <div className="w-8 h-10 rounded shrink-0 overflow-hidden mr-2">
                          <video
                            src={`${replyingTo.mediaUrl}#t=0.001`}
                            className="w-full h-full object-cover"
                            preload="metadata"
                          />
                        </div>
                      )}
                      <p className="text-[12px] font-normal text-gray-700 truncate leading-tight">
                        {replyingTo.content || replyingTo.type}
                      </p>
                    </div>
                    <button
                      onClick={() => setReplyingTo(null)}
                      className="p-1 hover:bg-gray-200 rounded-full transition-colors ml-2 shrink-0"
                    >
                      <X className="w-3.5 h-3.5 text-gray-500" />
                    </button>
                  </div>
                )}
                <form
                  onSubmit={handleSend}
                  className="flex items-center space-x-2 md:space-x-3 max-w-full relative z-10"
                >
                  <div
                    className={`flex-1 ${chatTheme === "bg-white" ? "bg-gray-50 hover:bg-gray-100" : "bg-white/80 hover:bg-white"} rounded-[24px] flex items-center px-3 md:px-4 py-1.5 md:py-2 border border-gray-200 focus-within:border-blue-200 focus-within:bg-white transition-all shadow-sm overflow-hidden`}
                  >
                    <button
                      type="button"
                      className="p-1.5 hover:bg-black/5 rounded-full mr-1 md:mr-2 transition-colors shrink-0"
                    >
                      <Smile
                        className="w-5 h-5 md:w-6 md:h-6 text-gray-500"
                        strokeWidth={1.5}
                      />
                    </button>
                    <input
                      type="text"
                      value={inputText}
                      onChange={handleTyping}
                      placeholder="Message..."
                      className="flex-1 bg-transparent focus:outline-none text-[14px] md:text-[15px] py-2 font-normal text-gray-800 placeholder-gray-400 min-w-0"
                    />
                    {!inputText ? (
                      <div className="flex items-center space-x-0.5 md:space-x-1 ml-1 md:ml-2 shrink-0">
                        {isRecording ? (
                          <div className="flex items-center space-x-2 mr-2">
                            <button
                              type="button"
                              onClick={cancelRecording}
                              className="p-1 px-3 hover:bg-gray-200 text-gray-500 rounded-full font-normal text-sm transition-colors text-[13px]"
                            >
                              Cancel
                            </button>
                            <div className="flex items-center mx-1 bg-red-50 px-2 py-1 rounded-full">
                              <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse mr-1"></div>
                              <span className="text-red-500 text-sm font-normal w-9">
                                {Math.floor(recordingDuration / 60)}:
                                {(recordingDuration % 60)
                                  .toString()
                                  .padStart(2, "0")}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={stopRecording}
                              className="p-1.5 px-3 bg-red-500 hover:bg-red-600 text-white rounded-full font-normal text-sm transition-colors shadow-sm text-[13px]"
                            >
                              Send
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={startRecording}
                            className="p-1.5 hover:bg-black/5 rounded-full transition-colors"
                          >
                            <Mic
                              className="w-5 h-5 md:w-6 md:h-6 text-gray-500"
                              strokeWidth={1.5}
                            />
                          </button>
                        )}
                        {!isRecording && (
                          <>
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="p-1.5 hover:bg-black/5 rounded-full transition-colors"
                            >
                              <ImageIcon
                                className="w-5 h-5 md:w-6 md:h-6 text-gray-500"
                                strokeWidth={1.5}
                              />
                            </button>
                            <input
                              type="file"
                              className="hidden"
                              ref={fileInputRef}
                              onChange={handleImageSelect}
                              accept="image/*"
                            />
                          </>
                        )}
                      </div>
                    ) : (
                      <button
                        type="submit"
                        className="text-blue-600 font-normal px-2 md:px-3 py-1 hover:bg-blue-50 rounded-full transition-colors shrink-0"
                      >
                        Send
                      </button>
                    )}
                  </div>
                </form>
              </div>

              {/* Theme Settings Modal */}
              {showThemeSettings && (
                <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
                  <div className="bg-white rounded-3xl w-full max-w-sm flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200">
                    <div className="flex justify-between items-center p-4 border-b border-gray-100">
                      <h3 className="font-normal text-gray-900 text-[16px] text-center flex-1">
                        Customize Chat
                      </h3>
                      <button
                        onClick={() => setShowThemeSettings(false)}
                        className="p-1.5 hover:bg-gray-100 rounded-full transition-colors"
                      >
                        <X className="w-5 h-5 text-gray-500" />
                      </button>
                    </div>
                    <div className="p-6">
                      <h4 className="font-normal text-[14px] text-gray-900 mb-4">
                        Background Theme
                      </h4>
                      <div className="grid grid-cols-3 gap-4">
                        {[
                          { name: "Default", class: "bg-white" },
                          { name: "Sky", class: "bg-blue-50" },
                          { name: "Rose", class: "bg-rose-50" },
                          { name: "Mint", class: "bg-emerald-50" },
                          { name: "Lavender", class: "bg-purple-50" },
                          {
                            name: "Sunset",
                            class:
                              "bg-gradient-to-br from-orange-50 to-rose-50",
                          },
                          {
                            name: "Ocean",
                            class: "bg-gradient-to-br from-cyan-50 to-blue-50",
                          },
                          {
                            name: "Forest",
                            class:
                              "bg-gradient-to-br from-green-50 to-emerald-50",
                          },
                          { name: "Dark", class: "bg-gray-900" },
                        ].map((theme) => (
                          <button
                            key={theme.name}
                            onClick={() => setChatTheme(theme.class)}
                            className={`flex flex-col items-center space-y-2 group`}
                          >
                            <div
                              className={`w-16 h-16 rounded-full border-2 ${chatTheme === theme.class ? "border-blue-500 scale-110" : "border-gray-200 group-hover:border-gray-300"} transition-all ${theme.class} shadow-inner`}
                            ></div>
                            <span
                              className={`text-[12px] font-normal ${chatTheme === theme.class ? "text-blue-500" : "text-gray-600"}`}
                            >
                              {theme.name}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Context Menu */}
              <AnimatePresence>
                {contextMenu && (
                  <>
                    <div
                      className="fixed inset-0 z-[240]"
                      onClick={closeContextMenu}
                      onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); closeContextMenu(); }}
                    ></div>
                    <motion.div
                      initial={{ opacity: 0, scale: 0.95 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className="fixed bg-white rounded-2xl shadow-2xl border border-gray-100 py-2 w-64 z-[250] overflow-hidden"
                      style={{ top: contextMenu.y, left: contextMenu.x }}
                    >
                      <div className="flex items-center justify-around px-2 py-3 border-b border-gray-50 mb-1">
                        {["❤️", "😂", "😮", "😢", "🔥", "👏"].map((emoji) => (
                          <button
                            key={emoji}
                            onClick={async () => {
                              if (activeChat) {
                                try {
                                  const { updateDoc, doc } =
                                    await import("firebase/firestore");
                                  await updateDoc(
                                    doc(
                                      db,
                                      "conversations",
                                      activeChat,
                                      "messages",
                                      contextMenu.msgId,
                                    ),
                                    {
                                      reaction: emoji,
                                    },
                                  );
                                } catch (e) {
                                  console.error("Failed to react", e);
                                }
                              }
                              closeContextMenu();
                            }}
                            className="text-2xl hover:scale-125 transition-transform active:scale-95"
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                      <button
                        onClick={() => {
                          const msg = messages.find(
                            (m) => m.id === contextMenu.msgId,
                          );
                          if (msg) setReplyingTo(msg as any);
                          closeContextMenu();
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-gray-50 flex items-center space-x-3 transition-colors"
                      >
                        <Reply className="w-5 h-5 text-gray-500" />
                        <span className="font-normal text-[14px]">Reply</span>
                      </button>
                      <button
                        onClick={() => {
                          const msg = messages.find(
                            (m) => m.id === contextMenu.msgId,
                          );
                          if (msg?.content)
                            navigator.clipboard.writeText(msg.content);
                          closeContextMenu();
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-gray-50 flex items-center space-x-3 transition-colors"
                      >
                        <Send className="w-5 h-5 text-gray-500" />
                        <span className="font-normal text-[14px]">Copy</span>
                      </button>
                      <div className="h-px bg-gray-100 my-1"></div>
                      <button
                        onClick={async () => {
                          if (activeChat) {
                            try {
                              const { deleteDoc, doc } =
                                await import("firebase/firestore");
                              await deleteDoc(
                                doc(
                                  db,
                                  "conversations",
                                  activeChat,
                                  "messages",
                                  contextMenu.msgId,
                                ),
                              );
                            } catch (err) {
                              console.error("Failed to unsend message", err);
                            }
                          }
                          closeContextMenu();
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-red-50 flex items-center space-x-3 transition-colors text-red-600"
                      >
                        <Trash2 className="w-5 h-5" />
                        <span className="font-normal text-[14px]">Unsend</span>
                      </button>
                    </motion.div>
                  </>
                )}
              </AnimatePresence>
            </motion.div>
          )
        ) : (
          <div className="hidden md:flex flex-1 flex-col items-center justify-center bg-white">
            <div className="w-24 h-24 border-2 border-black rounded-full flex items-center justify-center mb-4">
              <Send className="w-10 h-10 text-black -ml-1" />
            </div>
            <h2 className="text-2xl font-normal text-gray-900 mb-2">
              Your Messages
            </h2>
            <p className="text-gray-500 mb-6">
              Send private photos and messages to a friend or group.
            </p>
            <button className="bg-blue-500 hover:bg-blue-600 text-white font-normal px-6 py-2.5 rounded-xl transition-colors shadow-sm">
              Send Message
            </button>
          </div>
        )}
      </AnimatePresence>

      {/* Chat Context Menu */}
      <AnimatePresence>
        {chatContextMenu && (
          <>
            <div
              className="fixed inset-0 z-[340]"
              onClick={(e) => { e.stopPropagation(); closeContextMenu(); }}
              onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); closeContextMenu(); }}
            ></div>
            <motion.div
              initial={{ opacity: 0, scale: 0.95, x: '-50%', y: '-50%' }}
              animate={{ opacity: 1, scale: 1, x: '-50%', y: '-50%' }}
              exit={{ opacity: 0, scale: 0.95, x: '-50%', y: '-50%' }}
              className="fixed bg-white rounded-3xl shadow-[0_10px_40px_rgba(0,0,0,0.2)] border border-gray-100 py-2 w-64 z-[350] overflow-hidden left-1/2 top-1/2"
            >
              <button
                onClick={async () => {
                  try {
                    const { deleteDoc, doc } = await import("firebase/firestore");
                    await deleteDoc(doc(db, "conversations", chatContextMenu.convId));
                    setChatContextMenu(null);
                    if (activeChat === chatContextMenu.convId) setActiveChat(null);
                    setConversations(c => c.filter(x => x.id !== chatContextMenu.convId));
                  } catch (e) {
                    console.error("Error deleting chat", e);
                  }
                }}
                className="w-full text-left px-4 py-2 hover:bg-red-50 flex items-center space-x-3 transition-colors text-red-600"
              >
                <Trash2 className="w-5 h-5" />
                <span className="font-normal text-[14px]">Delete Chat</span>
              </button>
              {chatContextMenu.otherUid && (
                <button
                  onClick={async () => {
                    try {
                      if (!currentUser) return;
                      const { unfollowUser } = await import("../services/followService");
                      await unfollowUser(currentUser.uid, chatContextMenu.otherUid!);
                      const { deleteDoc, doc } = await import("firebase/firestore");
                      await deleteDoc(doc(db, "conversations", chatContextMenu.convId));
                      setChatContextMenu(null);
                      if (activeChat === chatContextMenu.convId) setActiveChat(null);
                      setConversations(c => c.filter(x => x.id !== chatContextMenu.convId));
                    } catch (e) {
                      console.error("Error deleting friend", e);
                    }
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-red-50 flex items-center space-x-3 transition-colors text-red-600"
                >
                  <UserX className="w-5 h-5" />
                  <span className="font-normal text-[14px]">Delete Friend</span>
                </button>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Story Camera Overlay */}
      {showCreateStory && (
        <div className="fixed inset-0 z-[100] bg-black/90 flex flex-col items-center justify-center animate-in fade-in duration-200 p-4">
          {storyPreview ? (
            <div className="relative w-full max-w-sm max-h-[85vh] h-full overflow-hidden flex flex-col bg-black rounded-3xl shadow-2xl">
              <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-start z-10 bg-gradient-to-b from-black/50 to-transparent">
                <button onClick={() => { setStoryPreview(null); setStoryFile(null); }} className="p-2 text-white bg-black/40 rounded-full"><X className="w-6 h-6" /></button>
              </div>
              <div className="flex-1 flex items-center justify-center min-h-0 bg-black">
                {storyFile?.type.startsWith('video') ? (
                  <video src={storyPreview} className="max-w-full max-h-full" autoPlay loop muted playsInline />
                ) : (
                  <img src={storyPreview} className="max-w-full max-h-full object-contain" alt="Story preview" />
                )}
              </div>
              <div className="p-4 bg-black flex justify-between items-center shrink-0 z-10 border-t border-white/10">
                <button onClick={() => { setStoryPreview(null); setStoryFile(null); }} className="px-6 py-2.5 bg-gray-800 text-white rounded-full font-normal">Discard</button>
                <button
                  onClick={async () => {
                    if (!storyFile || !currentUser) return;
                    setStoryUploading(true);
                    try {
                      const { uploadStory } = await import('../services/storyService');
                      await uploadStory(currentUser.uid, currentUser.name, currentUser.avatar, storyFile, undefined, 'inbox');
                      setStoryFile(null);
                      setStoryPreview(null);
                      setShowCreateStory(false);
                    } catch (e) {
                      console.error(e);
                      alert('Failed to upload story');
                    } finally {
                      setStoryUploading(false);
                    }
                  }}
                  disabled={storyUploading}
                  className="px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-full font-normal flex items-center space-x-2 transition-colors"
                >
                  {storyUploading ? (
                    <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <span>Post</span>
                      <ChevronRight className="w-5 h-5" />
                    </>
                  )}
                </button>
              </div>
            </div>
          ) : (
            <div className="relative w-full max-w-sm max-h-[85vh] h-full overflow-hidden bg-black rounded-3xl shadow-2xl">
              <video autoPlay playsInline muted className="absolute inset-0 w-full h-full object-cover" ref={(ref) => { if (ref && !ref.srcObject) { navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true }).then(stream => { ref.srcObject = stream; }).catch(err => console.error("Camera access denied:", err)); } }} />
              <div className="absolute top-0 left-0 right-0 p-4 flex justify-between items-start z-10 bg-gradient-to-b from-black/50 to-transparent pt-safe">
                <button onClick={() => setShowCreateStory(false)} className="p-2 text-white"><X className="w-7 h-7" /></button>
                <button className="flex items-center space-x-2 bg-black/60 px-4 py-1.5 rounded-full text-white font-normal text-sm"><Music className="w-4 h-4" /><span>Add Sound</span></button>
                <div className="flex flex-col space-y-4 items-center">
                  <button className="flex flex-col items-center text-white"><Type className="w-6 h-6 mb-1" /><span className="text-[10px] font-normal">Text</span></button>
                  <button className="flex flex-col items-center text-white"><Smile className="w-6 h-6 mb-1" /><span className="text-[10px] font-normal">Stickers</span></button>
                  <button className="flex flex-col items-center text-white"><Settings2 className="w-6 h-6 mb-1" /><span className="text-[10px] font-normal">Filters</span></button>
                </div>
              </div>
              <div className="absolute bottom-0 left-0 right-0 p-6 flex flex-col items-center z-10 bg-gradient-to-t from-black/80 via-black/40 to-transparent pb-safe">
                <div className="flex space-x-8 mb-6 text-white/80 font-normal text-sm">
                  <button className="text-white border-b-2 border-white pb-1">Story</button>
                  <button className="hover:text-white">Photo</button>
                  <button className="hover:text-white">Video</button>
                </div>
                <div className="flex items-center justify-between w-full px-4">
                  <div className="flex flex-col items-center">
                    <div className="w-10 h-10 rounded-xl bg-gray-800 border border-gray-600 overflow-hidden relative">
                      <input
                        type="file"
                        accept="image/*,video/*"
                        className="absolute inset-0 opacity-0 cursor-pointer z-10"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) {
                            setStoryFile(file);
                            setStoryPreview(URL.createObjectURL(file));
                          }
                        }}
                      />
                      <img src="https://picsum.photos/seed/gallery/100/100" className="w-full h-full object-cover" alt="Gallery" />
                    </div>
                    <span className="text-white text-[11px] font-normal mt-2">Upload</span>
                  </div>
                  <div className="relative">
                    <input
                      type="file"
                      accept="image/*,video/*"
                      className="absolute inset-0 opacity-0 cursor-pointer z-10"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          setStoryFile(file);
                          setStoryPreview(URL.createObjectURL(file));
                        }
                      }}
                    />
                    <button className="w-20 h-20 rounded-full border-4 border-white/50 flex items-center justify-center transition-transform active:scale-95 bg-white/20">
                      <div className="w-16 h-16 bg-white rounded-full transition-all"></div>
                    </button>
                  </div>
                  <div className="flex flex-col items-center opacity-0"><div className="w-10 h-10"></div><span className="text-white text-[11px] font-normal mt-2">Effects</span></div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Chat Settings Overlay */}
      <AnimatePresence>
        {showChatSettings && activeContact && (
          <motion.div
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 25, stiffness: 200 }}
            className="fixed inset-0 z-[110] bg-white flex flex-col md:w-[350px] md:left-auto md:border-l border-gray-100 shadow-2xl"
          >
            <div className="h-[72px] px-4 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <div className="flex items-center space-x-3">
                <button
                  onClick={() => setShowChatSettings(false)}
                  className="p-2 -ml-2 hover:bg-black/5 rounded-full transition-colors"
                >
                  <ArrowLeft className="w-6 h-6 text-gray-900" />
                </button>
                <h2 className="font-normal text-[17px] text-gray-900">Details</h2>
              </div>
            </div>

            {activeContact.isGroup ? (
               <div className="flex-1 overflow-y-auto">
                 <div className="flex flex-col items-center py-8 border-b border-gray-100">
                   <div className="relative mb-4 cursor-pointer">
                     <input type="file" id="groupAvatarUpload" className="hidden" accept="image/*" onChange={async (e) => {
                       const file = e.target.files?.[0];
                       if (file && currentUser) {
                         try {
                           const { uploadMedia } = await import("../services/githubStorage");
                           const { updateDoc, doc } = await import("firebase/firestore");
                           const url = await uploadMedia(file, `group_avatars/${activeContact.id}_${Date.now()}`);
                           await updateDoc(doc(db, "conversations", activeContact.id), { groupAvatar: url });
                           if (activeContact) activeContact.avatar = url;
                         } catch (err) { console.error(err); }
                       }
                     }} />
                     {activeContact.avatar ? (
                       <img
                         src={activeContact.avatar}
                         className="w-24 h-24 rounded-full object-cover shadow-md border-2 border-white"
                         alt={activeContact.name}
                         onClick={() => document.getElementById('groupAvatarUpload')?.click()}
                       />
                     ) : (
                       <div onClick={() => document.getElementById('groupAvatarUpload')?.click()}>
                         <GroupAvatar members={activeConversation?.participantIds?.filter(id => id !== currentUser?.uid).slice(0, 3).map(id => (activeConversation?.participantAvatars || {})[id] || userDataCache[id]?.avatar || `https://ui-avatars.com/api/?name=User`) || []} sizeClass="w-24 h-24 shadow-md border-2 border-white" />
                       </div>
                     )}
                     <div className="absolute inset-0 bg-black/20 rounded-full flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity pointer-events-none">
                       <Camera className="w-6 h-6 text-white" />
                     </div>
                   </div>
                   <div className="flex items-center space-x-2 cursor-pointer group hover:bg-gray-50 px-4 py-2 rounded-xl transition-colors" onClick={async () => {
                     const newName = prompt('Enter new group name:', activeContact.name);
                     if (newName && newName.trim() && currentUser) {
                        try {
                           const { updateDoc, doc } = await import("firebase/firestore");
                           await updateDoc(doc(db, "conversations", activeContact.id), { groupName: newName.trim() });
                        } catch (err) { console.error(err); }
                     }
                   }}>
                     <h3 className="text-xl font-normal text-gray-900 border-b-2 border-transparent group-hover:border-gray-200 transition-colors">
                       {activeContact.name}
                     </h3>
                     <div className="p-1.5 bg-gray-100 rounded-full group-hover:bg-gray-200 transition-colors text-gray-500">
                       <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>
                     </div>
                   </div>
                   <p className="text-sm text-gray-500 font-normal mt-1">
                     {activeConversation?.participantIds?.length || 0} Members
                   </p>
                 </div>
                 
                 <div className="p-2 space-y-1">
                   <div className="flex items-center justify-between w-full">
                     <h4 className="px-4 py-2 text-[12px] font-normal text-gray-400 uppercase tracking-widest">
                       Group Members
                     </h4>
                     <button 
                       onClick={() => {
                         const currentIds = activeConversation?.participantIds || [];
                         const availableFriends = followers.filter(f => !currentIds.includes(f.id));
                         if (availableFriends.length === 0) {
                           alert("No more friends to add!");
                           return;
                         }
                         const addMenu = document.createElement('div');
                         addMenu.className = "fixed inset-0 z-[300] bg-black/60 flex items-center justify-center p-4 backdrop-blur-sm";
                         addMenu.innerHTML = `
                           <div class="bg-white rounded-3xl w-full max-w-sm max-h-[70vh] flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95">
                             <div class="p-4 border-b border-gray-100 flex items-center justify-between">
                               <h3 class="font-normal text-gray-900">Add Members</h3>
                               <button id="closeAdd" class="p-1 hover:bg-gray-100 rounded-full"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="text-gray-500"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button>
                             </div>
                             <div class="flex-1 overflow-y-auto p-2" id="addList">
                             </div>
                             <div class="p-4 border-t border-gray-100">
                               <button id="confirmAdd" class="w-full bg-blue-500 text-white font-normal py-3 rounded-xl">Add Selected</button>
                             </div>
                           </div>
                         `;
                         document.body.appendChild(addMenu);
                         
                         const list = addMenu.querySelector('#addList');
                         availableFriends.forEach(f => {
                           const el = document.createElement('label');
                           el.className = "flex items-center space-x-3 p-3 hover:bg-gray-50 rounded-xl cursor-pointer";
                           el.innerHTML = `
                             <input type="checkbox" value="${f.id}" class="add-checkbox w-5 h-5 rounded border-gray-300 text-blue-600 focus:ring-blue-500" />
                             <img src="${f.avatar || 'https://ui-avatars.com/api/?name=User'}" class="w-10 h-10 rounded-full object-cover" />
                             <span class="font-normal text-gray-900">${f.name}</span>
                           `;
                           list?.appendChild(el);
                         });
                         
                         addMenu.querySelector('#closeAdd')?.addEventListener('click', () => addMenu.remove());
                         addMenu.querySelector('#confirmAdd')?.addEventListener('click', async () => {
                           const checkboxes = addMenu.querySelectorAll('.add-checkbox:checked') as NodeListOf<HTMLInputElement>;
                           const selectedIds = Array.from(checkboxes).map(c => c.value);
                           if (selectedIds.length > 0) {
                              try {
                                const { doc, updateDoc, getDoc } = await import("firebase/firestore");
                                const newIds = [...currentIds, ...selectedIds];
                                
                                const pNames = { ...(activeConversation?.participantNames || {}) };
                                const pAvatars = { ...(activeConversation?.participantAvatars || {}) };
                                
                                await Promise.all(selectedIds.map(async id => {
                                   const u = await getDoc(doc(db, "users", id));
                                   if (u.exists()) {
                                     pNames[id] = u.data().name;
                                     pAvatars[id] = u.data().avatar;
                                   }
                                }));

                                await updateDoc(doc(db, "conversations", activeContact.id), { 
                                  participantIds: newIds,
                                  participantNames: pNames,
                                  participantAvatars: pAvatars
                                });
                                addMenu.remove();
                              } catch(e) { console.error(e); }
                           }
                         });
                       }}
                       className="mr-2 text-blue-500 p-1.5 hover:bg-blue-50 rounded-full transition-colors"
                     >
                       <UserPlus className="w-5 h-5" />
                     </button>
                   </div>
                   {activeConversation?.participantIds?.map(pid => {
                     const isMe = pid === currentUser?.uid;
                     const pName = isMe ? `${currentUser.name} (You)` : (userDataCache[pid]?.name || (activeConversation.participantNames || {})[pid] || "User");
                     const pAvatar = isMe ? currentUser.avatar : ((activeConversation.participantAvatars || {})[pid] || userDataCache[pid]?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(pName.replace(' (You)', ''))}&background=random`);
                     const isAdmin = activeConversation.participantIds[0] === pid;
                     
                     return (
                       <div key={pid} className="flex items-center justify-between p-3 hover:bg-gray-50 rounded-2xl transition-colors cursor-pointer text-left">
                         <div className="flex items-center space-x-3">
                           <img src={pAvatar} className="w-10 h-10 rounded-full object-cover border border-gray-100" />
                           <div className="flex flex-col">
                             <span className="font-normal text-gray-900 text-[15px]">{isMe ? "You" : pName}</span>
                             {isAdmin && <span className="text-[11px] text-blue-500 font-normal uppercase tracking-wide">Admin</span>}
                           </div>
                         </div>
                       </div>
                     );
                   })}
                 </div>

                 <div className="p-2 space-y-1 border-t border-gray-100 mt-2">
                   <h4 className="px-4 py-2 text-[12px] font-normal text-gray-400 uppercase tracking-widest">
                     Settings
                   </h4>
                   <button 
                     onClick={async () => {
                       if (confirm('Are you sure you want to leave this group?')) {
                         try {
                           const { doc, getDoc, updateDoc } = await import("firebase/firestore");
                           if (!currentUser) return;
                           const convRef = doc(db, "conversations", activeContact.id);
                           const snap = await getDoc(convRef);
                           if (snap.exists()) {
                             const d = snap.data();
                             const newIds = d.participantIds.filter((id: string) => id !== currentUser.uid);
                             if (newIds.length === 0) {
                               const { deleteDoc } = await import("firebase/firestore");
                               await deleteDoc(convRef);
                             } else {
                               await updateDoc(convRef, { participantIds: newIds });
                             }
                             setShowChatSettings(false);
                             setActiveChat(null);
                           }
                         } catch (err) {
                           console.error(err);
                         }
                       }
                     }}
                     className="w-full flex items-center space-x-3 p-4 hover:bg-red-50 rounded-2xl transition-colors group text-left"
                   >
                     <div className="p-2 bg-red-50 group-hover:bg-red-100 rounded-lg">
                       <Trash2 className="w-5 h-5 text-red-600" />
                     </div>
                     <div className="flex-1">
                       <span className="font-normal text-red-600 text-[15px]">
                         Leave Group
                       </span>
                     </div>
                   </button>
                 </div>
               </div>
            ) : (
            <div className="flex-1 overflow-y-auto">
              <div className="flex flex-col items-center py-8 border-b border-gray-100">
                <div className="relative mb-4">
                  <img
                    src={activeContact.avatar}
                    className="w-24 h-24 rounded-full object-cover shadow-md border-2 border-white"
                    alt={activeContact.name}
                  />
                  {activeContact.online && (
                    <div className="absolute bottom-1 right-1 w-5 h-5 bg-green-500 border-4 border-white rounded-full"></div>
                  )}
                </div>
                <h3 className="text-xl font-normal text-gray-900">
                  {activeContact.name}
                </h3>
                <p className="text-sm text-gray-500 font-normal">
                  @{activeContact.name.toLowerCase().replace(/ /g, "_")}
                </p>
                <div className="flex items-center space-x-4 mt-6">
                  <div className="flex flex-col items-center space-y-1">
                    <button
                      onClick={() => {
                        setViewingUser({
                          uid: activeContact.uid!,
                          name: activeContact.name,
                          avatar: activeContact.avatar,
                        });
                        pushPage("profile");
                      }}
                      className="p-3 bg-gray-100 hover:bg-gray-200 rounded-full transition-colors"
                    >
                      <UserSquare className="w-5 h-5 text-gray-900" />
                    </button>
                    <span className="text-[10px] font-normal text-gray-500 uppercase tracking-tighter">
                      Profile
                    </span>
                  </div>
                  <div className="flex flex-col items-center space-y-1">
                    <button className="p-3 bg-gray-100 hover:bg-gray-200 rounded-full transition-colors">
                      <Bell className="w-5 h-5 text-gray-900" />
                    </button>
                    <span className="text-[10px] font-normal text-gray-500 uppercase tracking-tighter">
                      Mute
                    </span>
                  </div>
                  <div className="flex flex-col items-center space-y-1">
                    <button className="p-3 bg-gray-100 hover:bg-gray-200 rounded-full transition-colors">
                      <Search className="w-5 h-5 text-gray-900" />
                    </button>
                    <span className="text-[10px] font-normal text-gray-500 uppercase tracking-tighter">
                      Search
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-2 space-y-1">
                <h4 className="px-4 py-2 text-[12px] font-normal text-gray-400 uppercase tracking-widest">
                  Chat Settings
                </h4>
                <button
                  onClick={() => setShowThemeSettings(true)}
                  className="w-full flex items-center justify-between p-4 hover:bg-gray-50 rounded-2xl transition-colors"
                >
                  <div className="flex items-center space-x-3">
                    <div className="p-2 bg-indigo-50 rounded-lg">
                      <Palette className="w-5 h-5 text-indigo-600" />
                    </div>
                    <span className="font-normal text-gray-900 text-[15px]">
                      Themes
                    </span>
                  </div>
                  <span className="text-sm text-gray-400 font-normal capitalize">
                    {
                      chatTheme
                        .replace("bg-", "")
                        .replace("gradient-to-tr from-", "")
                        .split("-")[0]
                    }
                  </span>
                </button>
                <div className="flex items-center justify-between p-4 hover:bg-gray-50 rounded-2xl transition-colors cursor-pointer">
                  <div className="flex items-center space-x-3">
                    <div className="p-2 bg-blue-50 rounded-lg">
                      <ImageIcon className="w-5 h-5 text-blue-600" />
                    </div>
                    <span className="font-normal text-gray-900 text-[15px]">
                      Shared Media
                    </span>
                  </div>
                  <ChevronRight className="w-4 h-4 text-gray-400" />
                </div>
              </div>

              <div className="p-2 space-y-1 border-t border-gray-100 mt-2">
                <h4 className="px-4 py-2 text-[12px] font-normal text-gray-400 uppercase tracking-widest">
                  Privacy & Support
                </h4>
                <button
                  onClick={() => setIsBlocked(!isBlocked)}
                  className="w-full flex items-center space-x-3 p-4 hover:bg-red-50 rounded-2xl transition-colors group"
                >
                  <div className="p-2 bg-red-50 group-hover:bg-red-100 rounded-lg">
                    <EyeOff className="w-5 h-5 text-red-600" />
                  </div>
                  <span className="font-normal text-red-600 text-[15px]">
                    {isBlocked ? "Unblock" : "Block"} User
                  </span>
                </button>
                <button className="w-full flex items-center space-x-3 p-4 hover:bg-red-50 rounded-2xl transition-colors group">
                  <div className="p-2 bg-red-50 group-hover:bg-red-100 rounded-lg">
                    <Shield className="w-5 h-5 text-red-600" />
                  </div>
                  <span className="font-normal text-red-600 text-[15px]">
                    Report User
                  </span>
                </button>
                <button className="w-full flex items-center space-x-3 p-4 hover:bg-red-50 rounded-2xl transition-colors group text-left">
                  <div className="p-2 bg-red-50 group-hover:bg-red-100 rounded-lg">
                    <Trash2 className="w-5 h-5 text-red-600" />
                  </div>
                  <div className="flex-1">
                    <span className="font-normal text-red-600 text-[15px]">
                      Delete Chat
                    </span>
                    <p className="text-[11px] text-red-400 font-normal -mt-0.5">
                      This will clear message history
                    </p>
                  </div>
                </button>
              </div>
            </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Create Group Modal */}
      <AnimatePresence>
        {showCreateGroup && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
            <div className="bg-white rounded-3xl w-full max-w-sm flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95 h-[500px]">
              <div className="p-4 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-normal text-gray-900 text-lg">New Group Chat</h3>
                <button onClick={() => setShowCreateGroup(false)} className="p-1.5 hover:bg-gray-100 rounded-full">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto p-4 flex flex-col">
                <input
                  type="text"
                  placeholder="Group Name"
                  className="w-full text-lg font-normal outline-none border-b-2 border-gray-100 focus:border-blue-500 pb-2 mb-4 transition-colors"
                  id="groupNameInput"
                />
                <h4 className="font-normal text-sm text-gray-500 mb-2 uppercase tracking-wide">Select Friends</h4>
                <div className="flex-1 space-y-2">
                  {followers.map(f => (
                    <label key={f.id} className="flex items-center space-x-3 p-2 hover:bg-gray-50 rounded-xl cursor-pointer transition-colors group">
                      <div className="relative">
                        <input type="checkbox" value={f.id} className="peer sr-only group-checkbox" />
                        <div className="w-5 h-5 rounded-md border-2 border-gray-300 peer-checked:bg-blue-500 peer-checked:border-blue-500 flex items-center justify-center transition-colors">
                          <Check className="w-3 h-3 text-white opacity-0 peer-checked:opacity-100" strokeWidth={3} />
                        </div>
                      </div>
                      <img src={f.avatar || `https://ui-avatars.com/api/?name=${f.name}&background=random`} className="w-10 h-10 rounded-full object-cover" alt="Avatar"/>
                      <span className="font-normal text-gray-900 flex-1">{f.name}</span>
                    </label>
                  ))}
                  {followers.length === 0 && (
                    <p className="text-gray-400 text-center py-4 text-sm font-normal">You need friends to create a group!</p>
                  )}
                </div>
              </div>
              <div className="p-4 border-t border-gray-100">
                <button 
                  onClick={async () => {
                    const groupNameInput = document.getElementById('groupNameInput') as HTMLInputElement;
                    const checkboxes = document.querySelectorAll('.group-checkbox:checked') as NodeListOf<HTMLInputElement>;
                    const selectedIds = Array.from(checkboxes).map(c => c.value);
                    if (selectedIds.length > 0 && currentUser) {
                      try {
                        const { createGroupConversation } = await import("../services/chatService");
                        const newChatId = await createGroupConversation(currentUser.uid, selectedIds, groupNameInput.value || "New Group");
                        setActiveChat(newChatId);
                        setShowCreateGroup(false);
                      } catch (err) {}
                    }
                  }}
                  className="w-full bg-blue-500 hover:bg-blue-600 text-white font-normal py-3 rounded-xl transition-all active:scale-95 shadow-md flex items-center justify-center"
                >
                  <Plus className="w-5 h-5 mr-2" />
                  Create Group
                </button>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Inbox Privacy Sheet */}
      <AnimatePresence>
        {showPrivacySheet && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 bg-black/40 z-[200]"
              onClick={() => setShowPrivacySheet(false)}
            />
            <motion.div
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="fixed bottom-0 left-0 right-0 max-w-[400px] mx-auto bg-white rounded-t-3xl z-[210] p-6 shadow-2xl"
            >
              <div className="w-12 h-1.5 bg-gray-200 rounded-full mx-auto mb-6"></div>
              <h3 className="text-xl font-normal text-center mb-6 text-gray-900">Online Status</h3>
              <div className="space-y-3">
                <button
                  onClick={async () => { 
                    setPrivacyMode('public'); 
                    setShowPrivacySheet(false);
                    if (currentUser) {
                      localStorage.setItem('privacyMode', 'public');
                      const { setOnline } = await import('../services/presenceService');
                      setOnline(currentUser.uid);
                      try {
                        const { doc, updateDoc } = await import("firebase/firestore");
                        await updateDoc(doc(db, "users", currentUser.uid), { privacyMode: 'public' });
                      } catch (e) {}
                    }
                  }}
                  className={`w-full flex flex-col items-center p-4 rounded-2xl border-2 transition-all ${privacyMode === 'public' ? 'border-blue-500 bg-blue-50' : 'border-gray-100 hover:border-gray-200'}`}
                >
                  <div className="flex items-center space-x-2">
                    <div className="w-3 h-3 rounded-full bg-green-500"></div>
                    <span className="font-normal text-gray-900">Public</span>
                  </div>
                  <span className="text-sm text-gray-500 mt-1">Everyone can see when you are online</span>
                </button>
                <button
                  onClick={async () => { 
                    setPrivacyMode('private'); 
                    setShowPrivacySheet(false); 
                    if (currentUser) {
                      localStorage.setItem('privacyMode', 'private');
                      const { setOffline } = await import('../services/presenceService');
                      setOffline(currentUser.uid);
                      try {
                        const { doc, updateDoc } = await import("firebase/firestore");
                        await updateDoc(doc(db, "users", currentUser.uid), { privacyMode: 'private' });
                      } catch (e) {}
                    }
                  }}
                  className={`w-full flex flex-col items-center p-4 rounded-2xl border-2 transition-all ${privacyMode === 'private' ? 'border-blue-500 bg-blue-50' : 'border-gray-100 hover:border-gray-200'}`}
                >
                  <div className="flex items-center space-x-2">
                    <EyeOff className="w-4 h-4 text-gray-500" />
                    <span className="font-normal text-gray-900">Private</span>
                  </div>
                  <span className="text-sm text-gray-500 mt-1">Hide your online status from everyone</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Status Input Modal */}
      <AnimatePresence>
        {showStatusInput && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
            <div className="bg-white rounded-3xl w-full max-w-sm flex flex-col overflow-hidden shadow-2xl animate-in zoom-in-95">
              <div className="p-4 border-b border-gray-100 flex items-center justify-between">
                <h3 className="font-normal text-gray-900">Set a status</h3>
                <button onClick={() => setShowStatusInput(false)} className="p-1 hover:bg-gray-100 rounded-full">
                  <X className="w-5 h-5 text-gray-500" />
                </button>
              </div>
              <div className="p-6 flex flex-col items-center">
                <input
                  type="text"
                  id="statusNoteInput"
                  placeholder="What's good?"
                  maxLength={60}
                  className="w-full text-center text-xl font-normal outline-none border-b-2 border-gray-200 focus:border-blue-500 pb-2 transition-colors placeholder:text-gray-300 mb-6"
                  onKeyDown={async (e) => {
                    if (e.key === 'Enter' && currentUser) {
                      try {
                        const { updateDoc, doc } = await import("firebase/firestore");
                        await updateDoc(doc(db, "users", currentUser.uid), { statusNote: e.currentTarget.value });
                        if ((currentUser as any).statusNote !== undefined) {
                          (currentUser as any).statusNote = e.currentTarget.value;
                        }
                        setShowStatusInput(false);
                      } catch (err) {}
                    }
                  }}
                />
                <button
                  onClick={async () => {
                    if (currentUser) {
                      try {
                        const val = (document.getElementById('statusNoteInput') as HTMLInputElement).value;
                        const { updateDoc, doc } = await import("firebase/firestore");
                        await updateDoc(doc(db, "users", currentUser.uid), { statusNote: val });
                        if ((currentUser as any).statusNote !== undefined) {
                          (currentUser as any).statusNote = val;
                        }
                        setShowStatusInput(false);
                      } catch (err) {}
                    }
                  }}
                  className="w-full bg-blue-500 hover:bg-blue-600 text-white font-normal py-3 rounded-xl transition-all shadow-md"
                >
                  Set Status
                </button>
                {(currentUser as any)?.statusNote && (
                  <button
                    onClick={async () => {
                      if (currentUser) {
                        try {
                          const { updateDoc, doc, deleteField } = await import("firebase/firestore");
                          await updateDoc(doc(db, "users", currentUser.uid), { statusNote: deleteField() });
                          delete (currentUser as any).statusNote;
                          setShowStatusInput(false);
                        } catch (err) {}
                      }
                    }}
                    className="w-full mt-3 bg-red-50 hover:bg-red-100 text-red-500 font-normal py-3 rounded-xl transition-all"
                  >
                    Delete Status
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* Story Viewer Overlay */}
      <AnimatePresence>
        {viewingStoryId && (
          <div className="fixed inset-0 z-[300] bg-black flex flex-col justify-between animate-in fade-in duration-300">
            {(() => {
              const activeStory = inboxStories.find(s => s.id === viewingStoryId);
              if (!activeStory) return null;
              
              return (
                <>
                  {/* Top Bar */}
                  <div className="p-4 flex items-center justify-between absolute top-0 left-0 right-0 z-10 bg-gradient-to-b from-black/50 to-transparent">
                    <div className="flex items-center space-x-3">
                      <img src={activeStory.authorAvatar || `https://ui-avatars.com/api/?name=${activeStory.authorName}&background=random`} alt={activeStory.authorName} className="w-10 h-10 rounded-full border-2 border-white object-cover" />
                      <div>
                        <h4 className="text-white font-normal text-[14px]">{activeStory.authorName}</h4>
                        <p className="text-white/70 text-[11px] font-normal">Just now</p>
                      </div>
                    </div>
                    <button onClick={() => setViewingStoryId(null)} className="p-2 hover:bg-white/10 rounded-full transition-colors">
                      <X className="w-6 h-6 text-white" />
                    </button>
                  </div>
                  
                  {/* Content */}
                  <div className="flex-1 flex items-center justify-center relative bg-zinc-900">
                    {activeStory.type === 'video' && activeStory.mediaUrl ? (
                      <video src={activeStory.mediaUrl} autoPlay loop playsInline className="w-full h-full object-contain" />
                    ) : activeStory.type === 'image' && activeStory.mediaUrl ? (
                      <img src={activeStory.mediaUrl} alt="Story" className="w-full h-full object-contain" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-purple-500 to-pink-500 p-8">
                        <p className="text-white text-3xl font-normal text-center leading-tight drop-shadow-md">
                          {activeStory.text}
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Bottom Bar */}
                  <div className="absolute bottom-0 left-0 right-0 p-4 pb-[max(env(safe-area-inset-bottom),16px)] bg-gradient-to-t from-black/80 via-black/40 to-transparent flex items-center space-x-3 z-10 w-full max-w-[600px] mx-auto">
                    <form 
                      className="flex-1 bg-black/40 backdrop-blur-md rounded-full px-4 py-3 border border-white/20 flex items-center"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const input = e.currentTarget.elements.namedItem('reply') as HTMLInputElement;
                        const text = input.value.trim();
                        if (!text || !currentUser) return;
                        
                        try {
                          const { addDoc, collection, serverTimestamp, getDocs, query, where } = await import("firebase/firestore");
                          // Find conv
                          const q = query(
                            collection(db, "conversations"),
                            where("participantIds", "array-contains", currentUser.uid)
                          );
                          const snap = await getDocs(q);
                          let convId = null;
                          snap.forEach(doc => {
                            const data = doc.data();
                            if (data.participantIds.length === 2 && data.participantIds.includes(activeStory.authorId)) {
                              convId = doc.id;
                            }
                          });
                          
                          if (!convId) {
                            const { createConversation } = await import("../services/chatService");
                            convId = await createConversation([currentUser.uid, activeStory.authorId], {
                              [currentUser.uid]: { name: currentUser.name || 'User', avatar: currentUser.avatar || '' },
                              [activeStory.authorId]: { name: activeStory.authorName || 'User', avatar: activeStory.authorAvatar || '' }
                            });
                          }
                          
                          await addDoc(collection(db, `conversations/${convId}/messages`), {
                            senderId: currentUser.uid,
                            text: `Replying to story: ${text}`,
                            createdAt: serverTimestamp(),
                            isRead: false
                          });
                          
                          input.value = '';
                          setViewingStoryId(null);
                          // Show toast or open chat? Just close story is fine
                        } catch (err) {
                           console.error('Failed to reply', err);
                        }
                      }}
                    >
                      <input 
                        type="text" 
                        name="reply"
                        id="storyReplyInput"
                        placeholder="Reply..." 
                        autoComplete="off"
                        className="bg-transparent border-none outline-none text-white placeholder-white/80 w-full text-[15px]" 
                      />
                      <button type="submit" className="text-white ml-2 p-1 hover:bg-white/20 rounded-full transition-colors"><Send className="w-5 h-5"/></button>
                    </form>
                    <button 
                      onClick={(e) => {
                         const btn = e.currentTarget;
                         btn.classList.add('scale-125', 'text-red-500');
                         setTimeout(() => btn.classList.remove('scale-125', 'text-red-500'), 300);
                      }}
                      className="p-3 text-white hover:bg-white/20 rounded-full transition-all duration-300 flex-shrink-0"
                    >
                      <Heart className="w-7 h-7" />
                    </button>
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

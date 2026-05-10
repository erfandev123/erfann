import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { doc, onSnapshot, query, collection, where, orderBy, getDocs } from 'firebase/firestore';
import { db } from '../firebase';
import { Settings, Grid, Bookmark, UserSquare, Link as LinkIcon, Heart, MessageCircle, PlaySquare, Play, ArrowLeft, Globe, MoreHorizontal, Send, CheckCircle2, UserPlus, X, Lock, Eye } from 'lucide-react';
import { useAppStore } from '../store';
import { PostItem } from '../components/PostItem';
import { VerifiedBadge } from '../components/VerifiedBadge';
import { followUser, unfollowUser, checkFriendship } from '../services/followService';
import { getFeed, subscribeUserPosts, getUserTotalLikes, getSavedPosts } from '../services/postService';
import { createConversation } from '../services/chatService';
import { Post, User } from '../types';
import { formatTime, formatCount } from '../utils';

export default function Profile() {
  const [activeTab, setActiveTab] = useState<'posts' | 'reels' | 'saved' | 'reposts'>('reels');
  const { viewingUser, setViewingUser, setViewingMedia, setViewingReel, setViewingReelContext, currentUser, pushPage, popPage, setActiveChat, cachedProfilePosts, setCachedProfilePosts, cachedSavedPosts, setCachedSavedPosts } = useAppStore();
  const isCurrentUser = !viewingUser || viewingUser.uid === currentUser?.uid;
  const targetUserId = isCurrentUser ? currentUser?.uid : viewingUser.uid;
  const [profilePosts, setProfilePosts] = useState<Post[]>(cachedProfilePosts[targetUserId || ''] || []);
  const [savedPosts, setSavedPosts] = useState<Post[]>(cachedSavedPosts[targetUserId || ''] || []);
  const [totalLikes, setTotalLikes] = useState(0);
  const [showFollowersList, setShowFollowersList] = useState<'followers' | 'following' | null>(null);
  const [peopleList, setPeopleList] = useState<any[]>([]);
  const [friendship, setFriendship] = useState({ following: false, followedBy: false, isFriend: false });
  const [loading, setLoading] = useState(false);
  const [visibleCount, setVisibleCount] = useState(15);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = e.currentTarget;
    if (scrollTop + clientHeight >= scrollHeight - 300) {
      setVisibleCount(prev => prev + 15);
    }
  };

  // Profile views states
  const [profileViewsCount, setProfileViewsCount] = useState(0);
  const [showProfileViews, setShowProfileViews] = useState(false);
  const [profileViewers, setProfileViewers] = useState<any[]>([]);

  const [userData, setUserData] = useState<User | null>(null);

  useEffect(() => {
    if (targetUserId) {
      const unsubscribe = onSnapshot(doc(db, 'users', targetUserId), (doc) => {
        if (doc.exists()) {
          setUserData({ uid: doc.id, ...doc.data() } as User);
        }
      });
      return () => unsubscribe();
    }
  }, [targetUserId]);

  const user = isCurrentUser ? (userData || currentUser) : (userData || viewingUser);

  // Track and fetch profile views
  useEffect(() => {
    if (user?.uid) {
      if (!isCurrentUser && currentUser) {
        import('firebase/firestore').then(({ setDoc, doc }) => {
          setDoc(doc(db, 'users', user.uid, 'profileViews', currentUser.uid), {
            uid: currentUser.uid,
            name: currentUser.name,
            avatar: currentUser.avatar,
            timestamp: Date.now()
          }, { merge: true }).catch(console.error);
        });
      }

      if (isCurrentUser) {
        let unsubscribeViews = () => {};
        import('firebase/firestore').then(({ collection, onSnapshot }) => {
          const viewsRef = collection(db, 'users', user.uid, 'profileViews');
          unsubscribeViews = onSnapshot(viewsRef, (snapshot) => {
            setProfileViewsCount(snapshot.docs.length);
            if (showProfileViews) {
               const list = snapshot.docs.map(d => d.data());
               list.sort((a: any, b: any) => b.timestamp - a.timestamp);
               setProfileViewers(list);
            }
          });
        });
        return () => unsubscribeViews();
      }
    }
  }, [user?.uid, isCurrentUser, currentUser, showProfileViews]);
  
  const profileName = user?.name || 'User';
  const profileAvatar = user?.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(profileName)}&background=random`;
  const profileHandle = user?.username ? `@${user.username}` : (user?.name ? `@${user.name.toLowerCase().replace(/\s+/g, '_')}` : '@user');

  const reels = profilePosts.filter(p => p.type === 'reel');
  const regularPosts = profilePosts.filter(p => p.type !== 'reel');

  useEffect(() => {
    if (user?.uid) {
      // Subscribe to user posts
      const unsubscribePosts = subscribeUserPosts(user.uid, (posts) => {
        setProfilePosts(posts);
        setCachedProfilePosts(user.uid, posts);
      });

      // Real-time total likes
      const qLikes = query(collection(db, 'posts'), where('authorId', '==', user.uid));
      const unsubscribeLikes = onSnapshot(qLikes, (snapshot) => {
        let total = 0;
        snapshot.docs.forEach((doc) => {
          total += doc.data().likesCount || 0;
        });
        setTotalLikes(total);
      });

      // Fetch followers/following list if open
      let unsubscribePeople: () => void = () => {};
      if (showFollowersList) {
        const qPeople = query(collection(db, 'users', user.uid, showFollowersList), orderBy('createdAt', 'desc'));
        unsubscribePeople = onSnapshot(qPeople, (snapshot) => {
          const list = snapshot.docs.map(d => ({ uid: d.id, ...d.data() }));
          setPeopleList(list);
        });
      }
      
      // Check friendship with real-time subscription for ultra speed
      let unsubscribeFriendship: () => void = () => {};
      if (!isCurrentUser && currentUser) {
        const followingRef = doc(db, 'users', currentUser.uid, 'following', user.uid);
        const followerRef = doc(db, 'users', user.uid, 'following', currentUser.uid);

        const unsubFollowing = onSnapshot(followingRef, (doc1) => {
          const following = doc1.exists();
          const unsubFollowed = onSnapshot(followerRef, (doc2) => {
            const followedBy = doc2.exists();
            setFriendship({ following, followedBy, isFriend: following && followedBy });
          });
          unsubscribeFriendship = () => { unsubFollowing(); unsubFollowed(); };
        });
      }

      return () => {
        unsubscribePosts();
        unsubscribeFriendship();
        unsubscribeLikes();
        unsubscribePeople();
      };
    }
  }, [user?.uid, currentUser?.uid, isCurrentUser, showFollowersList]);

  useEffect(() => {
    if (isCurrentUser && activeTab === 'saved' && user?.uid) {
      // Real-time snapshot to ensure favorites are always up-to-date across navigation
      const unsub = onSnapshot(collection(db, 'users', user.uid, 'favorites'), () => {
        getSavedPosts(user.uid).then(posts => {
           setSavedPosts(posts);
           setCachedSavedPosts(user.uid, posts);
        });
      });
      return () => unsub();
    }
  }, [activeTab, isCurrentUser, user?.uid, setCachedSavedPosts]);

  const handleFollow = async () => {
    if (!currentUser || !user || isCurrentUser) return;
    
    // Optimistic update
    const wasFollowing = friendship.following;
    setFriendship(prev => ({ 
      ...prev, 
      following: !wasFollowing, 
      isFriend: !wasFollowing ? prev.followedBy : false 
    }));

    try {
      if (wasFollowing) {
        await unfollowUser(currentUser.uid, user.uid);
      } else {
        await followUser(currentUser, user);
      }
    } catch (error) {
      // Revert on error
      setFriendship(prev => ({ 
        ...prev, 
        following: wasFollowing, 
        isFriend: wasFollowing ? prev.followedBy : false 
      }));
      console.error(error);
    }
  };

  const handleMessage = async () => {
    if (!currentUser || !user || isCurrentUser) return;
    try {
      const convId = await createConversation(
        [currentUser.uid, user.uid],
        {
          [currentUser.uid]: { name: currentUser.name, avatar: currentUser.avatar },
          [user.uid]: { name: user.name, avatar: user.avatar }
        }
      );
      setActiveChat(convId);
      pushPage('messages');
    } catch (error) {
      console.error(error);
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${profileName}'s Profile`,
          // Always format it, since we might not have a dedicated user page route right away,
          // but we can at least invoke sharing dialog with some text.
          url: `${window.location.origin}/profile/${profileHandle.replace('@', '')}`
        });
      } catch (err) {
        console.error(err);
      }
    }
  };

  return (
    <div className="h-full w-full overflow-y-auto bg-white flex flex-col items-center relative" onScroll={handleScroll}>
      <AnimatePresence>
        {/* Profile Views List */}
        {showProfileViews && (
          <div className="fixed inset-0 z-[100] flex flex-col bg-white animate-in slide-in-from-bottom duration-300">
            <div className="h-[60px] border-b border-gray-100 flex items-center px-4 sticky top-0 bg-white z-10">
              <button 
                onClick={(e) => { e.stopPropagation(); setShowProfileViews(false); }} 
                className="p-2 -ml-2 rounded-full hover:bg-gray-100"
              >
                <ArrowLeft className="w-6 h-6 text-gray-900" />
              </button>
              <h2 className="flex-1 text-center font-normal text-lg capitalize mr-10">Profile Views</h2>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              {profileViewers.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                  <Globe className="w-16 h-16 mb-4 opacity-20" />
                  <p className="font-normal">No views yet</p>
                </div>
              ) : (
                profileViewers.map((viewer) => (
                  <div 
                    key={viewer.uid} 
                    className="flex items-center justify-between p-3 first:pt-0 hover:bg-gray-50 rounded-2xl cursor-pointer transition-colors"
                    onClick={() => {
                      setViewingUser({ uid: viewer.uid, name: viewer.name, avatar: viewer.avatar });
                      setShowProfileViews(false);
                      pushPage('profile');
                    }}
                  >
                    <div className="flex items-center space-x-4">
                      <img 
                        src={viewer.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(viewer.name)}&background=random`} 
                        className="w-14 h-14 rounded-full object-cover border border-gray-100 shadow-sm" 
                        referrerPolicy="no-referrer" 
                      />
                      <div>
                        <p className="font-normal text-[15px] text-gray-900">{viewer.name}</p>
                        <p className="text-gray-500 text-[11px] font-normal">{new Date(viewer.timestamp).toLocaleString()}</p>
                      </div>
                    </div>
                    <button className="bg-blue-50 hover:bg-blue-100 text-blue-600 px-5 py-1.5 rounded-xl text-xs font-normal transition-all active:scale-95">View</button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
        {showFollowersList && (
          <div className="fixed inset-0 z-[100] flex flex-col bg-white animate-in slide-in-from-bottom duration-300">
            <div className="h-[60px] border-b border-gray-100 flex items-center px-4 sticky top-0 bg-white z-10">
              <button 
                onClick={(e) => { e.stopPropagation(); setShowFollowersList(null); }} 
                className="p-2 -ml-2 rounded-full hover:bg-gray-100"
              >
                <ArrowLeft className="w-6 h-6 text-gray-900" />
              </button>
              <h2 className="flex-1 text-center font-normal text-lg capitalize mr-10">{showFollowersList}</h2>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-4">
              {peopleList.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                  <UserPlus className="w-16 h-16 mb-4 opacity-20" />
                  <p className="font-normal">No {showFollowersList} yet</p>
                </div>
              ) : (
                peopleList.map((person) => (
                  <div 
                    key={person.uid} 
                    className="flex items-center justify-between p-3 first:pt-0 hover:bg-gray-50 rounded-2xl cursor-pointer transition-colors"
                    onClick={() => {
                      setViewingUser({ uid: person.uid, name: person.name, avatar: person.avatar });
                      setShowFollowersList(null);
                    }}
                  >
                    <div className="flex items-center space-x-4">
                      <img 
                        src={person.avatar || `https://ui-avatars.com/api/?name=${encodeURIComponent(person.name)}&background=random`} 
                        className="w-14 h-14 rounded-full object-cover border border-gray-100 shadow-sm" 
                        referrerPolicy="no-referrer" 
                      />
                      <div>
                        <p className="font-normal text-[15px] text-gray-900">{person.name}</p>
                        <p className="text-gray-500 text-[13px]">@{person.username || (person.name || 'user').toLowerCase().replace(/ /g, '')}</p>
                      </div>
                    </div>
                    <button className="bg-blue-500 hover:bg-blue-600 text-white px-5 py-1.5 rounded-xl text-xs font-normal shadow-md shadow-blue-100 transition-all active:scale-95">View</button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </AnimatePresence>
      
      <div className="w-full max-w-[935px] px-0 md:px-8 py-2 md:py-6">
          {/* TikTok-style Profile Header (Compact & Rearranged) */}
          <div className="bg-white overflow-hidden mb-1 md:mb-3 relative p-4 md:p-6 flex flex-col items-center text-center">
            
            {!isCurrentUser && (
              <button 
                onClick={() => popPage()}
                className="absolute top-2 left-3 z-30 text-gray-900 p-2 rounded-full transition-all active:scale-90"
              >
                <ArrowLeft className="w-6 h-6" />
              </button>
            )}

            <div className="absolute top-2 right-3 z-30 flex items-center space-x-2">
              <button 
                className="p-2 text-gray-900 rounded-full active:scale-95 transition-transform"
                onClick={handleShare}
              >
                <LinkIcon className="w-5 h-5" />
              </button>
              {isCurrentUser && (
                <>
                  <button 
                    onClick={() => setShowProfileViews(true)}
                    className="p-2 text-gray-900 rounded-full active:scale-95 transition-transform relative"
                  >
                    <Eye className="w-5 h-5" />
                    {profileViewsCount > 0 && (
                      <span className="absolute top-0 right-0 w-2.5 h-2.5 bg-blue-500 border-2 border-white rounded-full"></span>
                    )}
                  </button>
                  <button 
                    onClick={() => pushPage('settings')}
                    className="p-2 text-gray-900 rounded-full active:scale-95 transition-transform"
                  >
                    <Settings className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            <div className="relative z-20 mb-2 mt-4 md:mt-0">
              <div 
                className="w-24 h-24 md:w-28 md:h-28 rounded-full border border-gray-200 overflow-hidden bg-white relative"
              >
                <img src={userData?.avatar || profileAvatar} alt="Profile" loading="lazy" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
              </div>
            </div>

            <div className="space-y-0.5 mb-3">
              <div className="flex items-center justify-center space-x-1">
                <h1 className="text-lg md:text-xl font-normal text-gray-900 tracking-tight">{userData?.name || profileName}</h1>
                {user?.isVerified && (
                  <VerifiedBadge />
                )}
              </div>
              <p className="text-gray-500 font-normal text-xs md:text-sm">@{(userData?.username || profileHandle).replace('@', '')}</p>
            </div>

            {/* Stats Grid (Below Name) */}
            <div className="flex items-center justify-center space-x-8 md:space-x-12 mb-4 w-full">
              <div 
                className="flex flex-col items-center cursor-pointer hover:opacity-70 transition-opacity"
                onClick={() => setShowFollowersList('following')}
              >
                <span className="text-lg font-bold text-black">{formatCount(userData?.followingCount ?? user?.followingCount ?? 0)}</span>
                <span className="text-gray-500 text-[11px] font-normal tracking-tight">Following</span>
              </div>
              <div 
                className="flex flex-col items-center cursor-pointer hover:opacity-70 transition-opacity"
                onClick={() => setShowFollowersList('followers')}
              >
                <span className="text-lg font-bold text-black">{formatCount(userData?.followersCount ?? user?.followersCount ?? 0)}</span>
                <span className="text-gray-500 text-[11px] font-normal tracking-tight">Followers</span>
              </div>
              <div className="flex flex-col items-center cursor-pointer">
                <span className="text-lg font-bold text-black">{formatCount(userData?.totalLikes ?? totalLikes)}</span>
                <span className="text-gray-500 text-[11px] font-normal tracking-tight">Likes</span>
              </div>
            </div>
            
            <div className="flex items-center justify-center space-x-3 w-full max-w-[340px] mb-6">
              {isCurrentUser ? (
                <>
                  <button 
                    onClick={() => pushPage('edit-profile')}
                    className="flex-1 bg-white border border-gray-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] text-gray-800 font-medium text-[14px] px-4 py-2.5 rounded-[14px] transition-all duration-300 hover:bg-gray-50 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] active:scale-[0.97]"
                  >
                    Edit profile
                  </button>
                  <button 
                    onClick={handleShare}
                    className="flex-1 bg-white border border-gray-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] text-gray-800 font-medium text-[14px] px-4 py-2.5 rounded-[14px] transition-all duration-300 hover:bg-gray-50 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] active:scale-[0.97]"
                  >
                    Share profile
                  </button>
                </>
              ) : (
                <>
                  <button 
                    onClick={handleFollow}
                    disabled={loading}
                    className={`flex-1 ${friendship.following ? 'bg-white border border-gray-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] text-gray-800 hover:bg-gray-50 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)]' : 'bg-gradient-to-tr from-[#fe2c55] to-[#ff4b72] shadow-[0_4px_14px_rgba(254,44,85,0.35)] text-white hover:shadow-[0_6px_20px_rgba(254,44,85,0.45)]'} font-medium text-[14px] px-4 py-2.5 rounded-[14px] transition-all duration-300 active:scale-[0.97] disabled:opacity-50`}
                  >
                    {friendship.isFriend ? 'Friends' : friendship.following ? 'Following' : friendship.followedBy ? 'Follow Back' : 'Follow'}
                  </button>
                  <button 
                    onClick={handleMessage}
                    className="flex-1 bg-white border border-gray-200 shadow-[0_2px_8px_rgba(0,0,0,0.04)] text-gray-800 font-medium text-[14px] px-4 py-2.5 rounded-[14px] transition-all duration-300 hover:bg-gray-50 hover:shadow-[0_4px_12px_rgba(0,0,0,0.08)] active:scale-[0.97]"
                  >
                    Message
                  </button>
                </>
              )}
            </div>

            {/* Bio & Link (Bottom) */}
            <div className="max-w-[300px] space-y-1 text-center">
              <p className="text-black text-[13px] leading-snug whitespace-pre-line">
                {user?.bio || 'Digital Creator • UI/UX Enthusiast 🎨\nTurning coffee into code ☕✨'}
              </p>
              {user?.link && (
                <a 
                  href={user.link.startsWith('http') ? user.link : `https://${user.link}`} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="flex items-center justify-center space-x-1 text-blue-600 hover:underline cursor-pointer"
                >
                  <LinkIcon className="w-3 h-3" />
                  <span className="text-[12px] font-normal">{user.link.replace(/^https?:\/\//, '')}</span>
                </a>
              )}
            </div>
          </div>

        {/* Modern Tabs */}
        {(!isCurrentUser && userData?.isPrivate && !friendship.following) ? (
          <div className="flex flex-col items-center justify-center py-20 text-gray-500 border-t border-gray-100 w-full">
            <Lock className="w-16 h-16 mb-4 text-gray-200" />
            <h2 className="text-xl font-normal text-gray-900 mb-2">This account is private</h2>
            <p className="text-[14px]">Follow this account to see their photos and videos.</p>
          </div>
        ) : (
          <>
            <div className="flex w-full mt-2 border-t border-gray-100">
              <button 
                onClick={() => setActiveTab('posts')}
                className={`flex-1 flex justify-center items-center py-3 border-b-2 transition-colors ${activeTab === 'posts' ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
              >
                <Grid className="w-5 h-5 mx-auto" />
              </button>
              <button 
                onClick={() => setActiveTab('reels')}
                className={`flex-1 flex justify-center items-center py-3 border-b-2 transition-colors ${activeTab === 'reels' ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
              >
                <PlaySquare className="w-5 h-5 mx-auto" />
              </button>
              <button 
                onClick={() => setActiveTab('reposts')}
                className={`flex-1 flex justify-center items-center py-3 border-b-2 transition-colors ${activeTab === 'reposts' ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mx-auto"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>
              </button>
              {isCurrentUser && (
                <button 
                  onClick={() => setActiveTab('saved')}
                  className={`flex-1 flex justify-center items-center py-3 border-b-2 transition-colors ${activeTab === 'saved' ? 'border-black text-black' : 'border-transparent text-gray-400 hover:text-gray-600'}`}
                >
                  <Bookmark className="w-5 h-5 mx-auto" />
                </button>
              )}
            </div>

            {/* Posts Feed */}
            {activeTab === 'posts' && (
              <div className="flex flex-col pb-20 max-w-[600px] mx-auto w-full pt-1">
                {regularPosts.slice(0, visibleCount).map((post) => (
                  <PostItem key={post.id} post={post} />
                ))}
              </div>
            )}

            {activeTab === 'reposts' && (
               <div className="flex flex-col items-center justify-center py-20 text-gray-500 w-full">
                 <svg xmlns="http://www.w3.org/2000/svg" width="60" height="60" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" className="opacity-30 mb-4"><path d="m17 2 4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="m7 22-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>
                 <h2 className="text-lg text-black mb-1">Coming Soon</h2>
                 <p className="text-[14px]">Reposts will appear here.</p>
               </div>
            )}

            {/* Reels Grid */}
            {activeTab === 'reels' && (
              <div className="grid grid-cols-3 gap-px pb-20">
                {reels.slice(0, visibleCount).map((reel) => (
                  <div 
                    key={reel.id} 
                    className="relative aspect-[3/4] bg-gray-900 overflow-hidden cursor-pointer group"
                    onClick={() => {
                      setViewingReelContext(user?.uid || 'all');
                      setViewingReel(reel);
                    }}
                  >
                    <video 
                      src={reel.media?.[0]} 
                      className="w-full h-full object-cover opacity-90 group-hover:opacity-100 transition-opacity duration-300" 
                      muted 
                      playsInline
                      preload="metadata"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent pointer-events-none"></div>
                    <div className="absolute bottom-2 left-2 flex items-center text-white font-normal text-[13px] drop-shadow-md">
                      <Play className="w-3.5 h-3.5 mr-1 fill-transparent stroke-white stroke-2" /> {reel.viewsCount || 0}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Saved Grid */}
            {activeTab === 'saved' && (
              <div className="grid grid-cols-3 gap-px pb-20">
                {savedPosts.slice(0, visibleCount).map((post) => (
                  <div 
                    key={post.id} 
                    className="relative aspect-[3/4] bg-gray-100 overflow-hidden cursor-pointer group"
                    onClick={() => {
                      if (post.type === 'reel') {
                        setViewingReel({ ...post, single: true } as any);
                      } else {
                        setViewingMedia({ type: 'post', url: post.media?.[0] || '', user: { name: post.authorName, avatar: post.authorAvatar } });
                      }
                    }}
                  >
                    {(post.media && post.media.length > 0) ? (
                      post.type === 'reel' ? (
                        <video src={`${post.media[0]}#t=0.001`} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" muted playsInline preload="metadata" disablePictureInPicture />
                      ) : (
                        <img src={post.media[0]} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500" alt="Saved" />
                      )
                    ) : (
                      <div className="w-full h-full flex items-center justify-center p-4 bg-gradient-to-br from-blue-500 to-purple-600 text-white text-[10px] font-normal text-center">
                        {post.text?.substring(0, 50)}...
                      </div>
                    )}
                    <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                       <Heart className="w-5 h-5 text-white fill-white" />
                    </div>
                  </div>
                ))}
                {savedPosts.length === 0 && (
                  <div className="col-span-3 flex flex-col items-center justify-center py-20 text-gray-500">
                    <Bookmark className="w-16 h-16 mb-4 text-gray-300" />
                    <h2 className="text-xl font-normal text-gray-900 mb-2">No Saved Content</h2>
                    <p className="text-[14px]">Only you can see what you've saved</p>
                  </div>
                )}
              </div>
            )}
          </>
        )}

      </div>
    </div>
  );
}

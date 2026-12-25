import { useEffect, useState } from 'react';
import {
  Linking,
  Modal,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AuditLogRecord,
  checkDuplicateRegistration,
  createRegistration,
  deleteEventFromCloud,
  deleteMessageFromCloud,
  deleteNoticeFromCloud,
  deletePostFromCloud,
  deleteRegistrationFromCloud,
  deleteResourceFromCloud,
  EventRecord,
  fetchAuditLogs,
  fetchCloudModules,
  fetchEventsFromCloud,
  fetchMessagesFromCloud,
  fetchRegistrations,
  findRegistrationByRollOrMobile,
  flagPostInCloud,
  GroupMessageRecord,
  insertAuditLog,
  insertEventToCloud,
  insertMessageToCloud,
  insertNotice,
  insertPost,
  insertResource,
  lookupRollNoByMobile,
  mapRowToCampusUser,
  StudyResourceRecord,
  updateEventInCloud,
  updateEventRsvpInCloud,
  updateNoticeInCloud,
  updatePostComments,
  updatePostInCloud,
  updateRegistrationStatus,
} from '../services/supabaseService';
import { uploadToBucket } from '../services/uploadFile';
import { supabase } from '../supabaseClient';
import {
  CampusNotice,
  CampusUser,
  ChannelName,
  CommentItem,
  FeedPost,
  NoticeCategory,
  PermissionState,
  PostTag,
  ResourceType,
  UserRole,
  VerificationStatus,
} from '../types/campus';

interface CampusEventItem extends EventRecord {}
interface GroupMessage extends GroupMessageRecord {
  channel: ChannelName;
}
interface AppAlert {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
}
interface ConfirmState {
  visible: boolean;
  title: string;
  message: string;
  onConfirm: () => Promise<void>;
}

const ADMIN_PASSCODE = '2026';
const SESSION_STORAGE_KEY = 'sd_campus_session_user_v1';

const saveSessionUser = (user: CampusUser | null) => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      if (user) window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(user));
      else window.localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
};

const loadSessionUser = (): CampusUser | null => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.localStorage) {
    try {
      const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
      if (raw) return JSON.parse(raw) as CampusUser;
    } catch {
      return null;
    }
  }
  return null;
};

export default function HomeScreen() {
  const { width } = useWindowDimensions();
  const isDesktop = width >= 860;

  const [currentUser, setCurrentUser] = useState<CampusUser | null>(() => loadSessionUser());
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');

  // Sync status banner
  const [syncBanner, setSyncBanner] = useState<string>('');
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    visible: false,
    title: '',
    message: '',
    onConfirm: async () => {},
  });

  // Forgot Roll No. Lookup
  const [showForgotBox, setShowForgotBox] = useState(false);
  const [forgotMobile, setForgotMobile] = useState('');
  const [forgotResult, setForgotResult] = useState('');
  const [isLookingUp, setIsLookingUp] = useState(false);

  // Auth Fields (Bio/Skills removed, Email compulsory)
  const [role, setRole] = useState<UserRole>('Student');
  const [fullName, setFullName] = useState('');
  const [collegeIdOrRollNo, setCollegeIdOrRollNo] = useState('');
  const [departmentOrCourse, setDepartmentOrCourse] = useState('');
  const [yearOrSem, setYearOrSem] = useState('');
  const [mobile, setMobile] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(true);
  const [adminSecretInput, setAdminSecretInput] = useState('');
  const [showEmailPublicly, setShowEmailPublicly] = useState(false);
  const [showMobilePublicly, setShowMobilePublicly] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  // Directory & Admin
  const [usersDirectory, setUsersDirectory] = useState<CampusUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>([]);
  const [isAdminUnlocked, setIsAdminUnlocked] = useState(() => loadSessionUser()?.role === 'Admin');
  const [adminPinInput, setAdminPinInput] = useState('');
  const [adminError, setAdminError] = useState('');
  const [adminSearch, setAdminSearch] = useState('');

  // Navigation & Alerts
  const [activeTab, setActiveTab] = useState<string>('feed');
  const [alerts, setAlerts] = useState<AppAlert[]>([
    {
      id: 'al-1',
      title: 'Exam Form Notice',
      message: 'Odd semester examination form verification is live in Notices.',
      time: 'Just now',
      read: false,
    },
  ]);
  const [permMessage, setPermMessage] = useState('');

  // Feed + Edit
  const [posts, setPosts] = useState<FeedPost[]>([
    {
      id: 'p-1',
      authorId: 'seed-1',
      authorName: 'Aarav Sharma',
      authorRole: 'Student',
      departmentOrCourse: 'BCA - 3rd Year',
      tag: 'Doubt',
      content: 'Does anyone have Software Engineering UML & SDLC notes for tomorrow’s internal test?',
      createdAt: '10:15 AM',
      likes: 12,
      reported: false,
      comments: [],
    },
  ]);
  const [newPostText, setNewPostText] = useState('');
  const [newPostTag, setNewPostTag] = useState<PostTag>('Doubt');
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editingPostText, setEditingPostText] = useState('');
  const [editingPostTag, setEditingPostTag] = useState<PostTag>('Doubt');
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [commentInputs, setCommentInputs] = useState<{ [key: string]: string }>({});

  // Notices + Edit
  const [notices, setNotices] = useState<CampusNotice[]>([
    {
      id: 'n-1',
      title: 'Odd Semester Examination Form Submission',
      category: 'Urgent',
      targetDepartment: 'All',
      body: 'All students must verify roll numbers, subjects, and fee receipts before Friday.',
      postedBy: 'Examination Cell',
      createdAt: 'Today',
    },
  ]);
  const [noticeFilter, setNoticeFilter] = useState('All');
  const [noticeSearch, setNoticeSearch] = useState('');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeDept, setNoticeDept] = useState('All');
  const [noticeCategory, setNoticeCategory] = useState<NoticeCategory>('Circular');
  const [noticeBody, setNoticeBody] = useState('');
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [editingNoticeTitle, setEditingNoticeTitle] = useState('');
  const [editingNoticeDept, setEditingNoticeDept] = useState('All');
  const [editingNoticeCategory, setEditingNoticeCategory] = useState<NoticeCategory>('Circular');
  const [editingNoticeBody, setEditingNoticeBody] = useState('');

  // Events + Edit
  const [events, setEvents] = useState<CampusEventItem[]>([
    {
      id: 'ev-1',
      clubName: 'SD Tech & Coding Club',
      title: 'Campus Web & App Hackathon',
      date: '20 Dec 2026',
      venue: 'Seminar Hall A',
      description: 'Build practical student community tools in teams of up to 3 members.',
      rsvpUsers: ['Aarav Sharma'],
    },
  ]);
  const [eventClub, setEventClub] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventVenue, setEventVenue] = useState('');
  const [eventDesc, setEventDesc] = useState('');
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editingEventClub, setEditingEventClub] = useState('');
  const [editingEventTitle, setEditingEventTitle] = useState('');
  const [editingEventDate, setEditingEventDate] = useState('');
  const [editingEventVenue, setEditingEventVenue] = useState('');
  const [editingEventDesc, setEditingEventDesc] = useState('');

  // Resources (Lost & Found removed)
  const [resources, setResources] = useState<StudyResourceRecord[]>([
    {
      id: 'res-1',
      title: 'Data Structures & Algorithms Unit 1-4 Notes',
      subject: 'DSA',
      course: 'BCA',
      yearSem: '3rd Sem',
      resourceType: 'Notes',
      uploadedBy: 'Rohan K.',
    },
  ]);
  const [resourceSearch, setResourceSearch] = useState('');
  const [resTitle, setResTitle] = useState('');
  const [resSubject, setResSubject] = useState('');
  const [resCourse, setResCourse] = useState('BCA');
  const [resYear, setResYear] = useState('');
  const [resUrl, setResUrl] = useState('');
  const [resType, setResType] = useState<ResourceType>('Notes');
  const [resFile, setResFile] = useState<File | Blob | null>(null);
  const [resFileName, setResFileName] = useState('');
  const [resUploading, setResUploading] = useState(false);

  // Group Chat
  const [activeChannel, setActiveChannel] = useState<ChannelName>('General Batch');
  const [messages, setMessages] = useState<GroupMessage[]>([
    {
      id: 'm-1',
      channel: 'General Batch',
      senderName: 'Aarav Sharma',
      senderRole: 'Student',
      text: 'Welcome to the official SD Campus batch channel!',
      sentAt: '09:15 AM',
    },
  ]);
  const [chatInput, setChatInput] = useState('');

  const askConfirm = (title: string, message: string, onConfirm: () => Promise<void>) => {
    setConfirmState({ visible: true, title, message, onConfirm });
  };

  const setAndPersistUser = (user: CampusUser | null) => {
    setCurrentUser(user);
    saveSessionUser(user);
  };

  const syncRegistrations = async () => {
    const res = await fetchRegistrations();
    if (res.data) setUsersDirectory(res.data);
  };

  const syncAudit = async () => {
    const logs = await fetchAuditLogs();
    setAuditLogs(logs);
  };

  const syncCloudModules = async () => {
    const [cloud, cloudEvents, cloudMessages] = await Promise.all([
      fetchCloudModules(),
      fetchEventsFromCloud(),
      fetchMessagesFromCloud(),
    ]);
    if (cloud.posts) setPosts(cloud.posts);
    if (cloud.notices) setNotices(cloud.notices);
    if (cloud.resources) setResources(cloud.resources);
    if (cloudEvents) setEvents(cloudEvents);
    if (cloudMessages) {
      setMessages(
        cloudMessages.map((m) => ({
          ...m,
          channel: (m.channel as ChannelName) || 'General Batch',
        }))
      );
    }
    if (cloud.error) setSyncBanner(`Offline cache active: ${cloud.error}`);
    else setSyncBanner('');
  };

  useEffect(() => {
    syncRegistrations();
    syncCloudModules();
    syncAudit();

    if (!supabase) return;
    const channel = (supabase as any)
      .channel('sd-campus-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'group_messages' }, () => {
        fetchMessagesFromCloud().then((rows) => {
          if (rows) {
            setMessages(
              rows.map((m) => ({ ...m, channel: (m.channel as ChannelName) || 'General Batch' }))
            );
          }
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, () => {
        fetchCloudModules().then((c) => {
          if (c.posts) setPosts(c.posts);
        });
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notices' }, () => {
        fetchCloudModules().then((c) => {
          if (c.notices) setNotices(c.notices);
        });
      })
      .subscribe();

    return () => {
      try {
        (supabase as any).removeChannel(channel);
      } catch {
        // ignore
      }
    };
  }, []);

  const pushAlert = (title: string, message: string) => {
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setAlerts((prev) => [{ id: `al-${Date.now()}`, title, message, time, read: false }, ...prev]);
  };

  const recordAdminAction = async (action: string, target: string) => {
    if (!currentUser) return;
    await insertAuditLog(`${currentUser.fullName} (${currentUser.role})`, action, target);
    await syncAudit();
  };

  const handleForgotLookup = async () => {
    const cleanMob = forgotMobile.trim();
    setForgotResult('');
    if (cleanMob.length < 10) {
      setForgotResult('Please enter a valid 10-digit mobile number.');
      return;
    }
    setIsLookingUp(true);
    const res = await lookupRollNoByMobile(cleanMob);
    setIsLookingUp(false);
    if (res.error || !res.data) {
      setForgotResult(res.error || 'Could not find record.');
      return;
    }
    setForgotResult(
      `Found: ${res.data.fullName} (${res.data.role}) — Roll/ID: ${res.data.rollNo} (${res.data.course})`
    );
  };

  const updateUserPermission = (key: 'location' | 'camera' | 'microphone', status: PermissionState) => {
    if (!currentUser) return;
    const updated: CampusUser = {
      ...currentUser,
      permissions: { ...currentUser.permissions, [key]: status },
    };
    setAndPersistUser(updated);
    setUsersDirectory((prev) => prev.map((u) => (u.id === currentUser.id ? updated : u)));
  };

  const requestLocationPermission = () => {
    setPermMessage('');
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        () => updateUserPermission('location', 'Granted'),
        () => {
          updateUserPermission('location', 'Denied');
          setPermMessage('Location access was blocked by browser settings.');
        }
      );
    } else {
      updateUserPermission('location', 'Granted');
    }
  };

  const requestCameraPermission = async () => {
    setPermMessage('');
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true });
        stream.getTracks().forEach((t) => t.stop());
        updateUserPermission('camera', 'Granted');
      } catch {
        updateUserPermission('camera', 'Denied');
        setPermMessage('Camera permission denied or no camera detected.');
      }
    } else {
      updateUserPermission('camera', 'Granted');
    }
  };

  const requestMicPermission = async () => {
    setPermMessage('');
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((t) => t.stop());
        updateUserPermission('microphone', 'Granted');
      } catch {
        updateUserPermission('microphone', 'Denied');
        setPermMessage('Microphone permission denied or no mic detected.');
      }
    } else {
      updateUserPermission('microphone', 'Granted');
    }
  };

  const handleAuthSubmit = async () => {
    setAuthError('');
    const cleanRoll = collegeIdOrRollNo.trim().toUpperCase();
    const cleanMobile = mobile.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (authMode === 'login') {
      if (!cleanRoll && !cleanMobile) {
        setAuthError('Please enter your Roll No. / ID or Mobile Number.');
        return;
      }
      setIsSubmittingAuth(true);
      const res = await findRegistrationByRollOrMobile(cleanRoll, cleanMobile);
      setIsSubmittingAuth(false);
      if (res.error || !res.data) {
        setAuthError('No registration found. Please switch to Register.');
        return;
      }
      if (res.data.status === 'Blocked') {
        setAuthError('This account has been suspended by the Campus Admin.');
        return;
      }
      const loggedUser: CampusUser = {
        ...mapRowToCampusUser(res.data),
        email: res.data.email || cleanEmail,
      };
      setAndPersistUser(loggedUser);
      if (loggedUser.role === 'Admin') setIsAdminUnlocked(true);
      await syncRegistrations();
      setActiveTab('feed');
      return;
    }

    if (
      !fullName.trim() ||
      !cleanRoll ||
      !departmentOrCourse.trim() ||
      !yearOrSem.trim() ||
      cleanMobile.length < 10 ||
      !cleanEmail ||
      !cleanEmail.includes('@')
    ) {
      setAuthError('Full Name, Roll No., Course, Year/Sem, 10-digit Mobile, and valid Email are required.');
      return;
    }
    if (password.trim().length < 4) {
      setAuthError('Please create a password (at least 4 characters).');
      return;
    }
    if (password !== confirmPassword) {
      setAuthError('Password and Confirm Password do not match.');
      return;
    }
    if (!acceptedTerms) {
      setAuthError('Please accept Terms & Conditions and Privacy Policy.');
      return;
    }
    if (role === 'Admin' && adminSecretInput.trim() !== ADMIN_PASSCODE) {
      setAuthError('Invalid Admin Verification Passcode.');
      return;
    }

    setIsSubmittingAuth(true);
    const duplicate = await checkDuplicateRegistration(cleanRoll, cleanMobile);
    if (duplicate === 'roll') {
      setIsSubmittingAuth(false);
      setAuthError('This Roll No. / ID is already registered. Please Login.');
      return;
    }
    if (duplicate === 'mobile') {
      setIsSubmittingAuth(false);
      setAuthError('This Mobile Number is already registered. Please Login.');
      return;
    }

    const initialStatus: VerificationStatus =
      role === 'Admin' || cleanRoll.length >= 5 ? 'Verified' : 'Pending';

    const created = await createRegistration({
      role,
      fullName,
      rollNo: cleanRoll,
      course: departmentOrCourse,
      year: yearOrSem,
      mobile: cleanMobile,
      email: cleanEmail,
      status: initialStatus,
    });
    setIsSubmittingAuth(false);

    if (created.error || !created.data) {
      setAuthError(created.error || 'Registration failed.');
      return;
    }

    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newUser: CampusUser = {
      id: String(created.data.id),
      role,
      fullName: created.data.full_name,
      collegeIdOrRollNo: created.data.roll_no,
      verificationStatus: initialStatus,
      departmentOrCourse: created.data.course,
      yearOrSem: created.data.year,
      mobile: created.data.mobile,
      email: created.data.email || cleanEmail,
      password: '',
      bio: '',
      skills: '',
      showEmailPublicly,
      showMobilePublicly,
      permissions: { location: 'Not Requested', camera: 'Not Requested', microphone: 'Not Requested' },
      loggedInAt: nowTime,
      isBlocked: false,
    };

    setAndPersistUser(newUser);
    if (role === 'Admin') setIsAdminUnlocked(true);
    if (created.synced === false) setSyncBanner('Account saved locally; cloud sync will retry.');
    await syncRegistrations();
    pushAlert('Welcome to SD Campus', `Account created for ${newUser.fullName} (${newUser.role}).`);
    setActiveTab('feed');
  };

  const handleLogout = () => {
    setAndPersistUser(null);
    setIsAdminUnlocked(false);
    setActiveTab('feed');
    setAuthMode('login');
    setPassword('');
    setConfirmPassword('');
    setAuthError('');
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  const handleCreatePost = async () => {
    if (!newPostText.trim() || !currentUser) return;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const post: FeedPost = {
      id: `p-${Date.now()}`,
      authorId: currentUser.id,
      authorName: currentUser.fullName,
      authorRole: currentUser.role,
      departmentOrCourse: `${currentUser.departmentOrCourse} - ${currentUser.yearOrSem}`,
      tag: newPostTag,
      content: newPostText.trim(),
      createdAt: nowTime,
      likes: 0,
      comments: [],
      reported: false,
    };
    setPosts([post, ...posts]);
    setNewPostText('');
    const res = await insertPost(post);
    if (res.synced === false) setSyncBanner('Post saved locally (cloud sync pending).');
  };

  const handleSaveEditPost = async (postId: string) => {
    if (!editingPostText.trim()) return;
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, content: editingPostText.trim(), tag: editingPostTag } : p))
    );
    setEditingPostId(null);
    const res = await updatePostInCloud(postId, editingPostText.trim(), editingPostTag);
    if (res.synced === false) setSyncBanner('Post edit saved locally.');
  };

  const handleAddComment = async (postId: string) => {
    const text = (commentInputs[postId] || '').trim();
    if (!text || !currentUser) return;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newComment: CommentItem = {
      id: `c-${Date.now()}`,
      authorName: currentUser.fullName,
      authorRole: currentUser.role,
      text,
      createdAt: nowTime,
    };
    const updated = posts.map((p) =>
      p.id === postId ? { ...p, comments: [...p.comments, newComment] } : p
    );
    setPosts(updated);
    setCommentInputs((prev) => ({ ...prev, [postId]: '' }));
    const target = updated.find((p) => p.id === postId);
    if (target) await updatePostComments(postId, target.comments);
  };

  const handleReportPost = async (postId: string) => {
    const reason = 'Flagged by campus member for moderation review';
    setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, reported: true, reportReason: reason } : p)));
    pushAlert('Post Reported', 'A post has been flagged and sent to the Admin Moderation Queue.');
    await flagPostInCloud(postId, reason);
  };

  const confirmDeletePost = (postId: string) => {
    if (currentUser?.role !== 'Admin') return;
    const target = posts.find((p) => p.id === postId);
    askConfirm('Delete Post', `Delete post by ${target?.authorName || 'member'}?`, async () => {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      await deletePostFromCloud(postId);
      await recordAdminAction('DELETE_POST', target?.content.slice(0, 40) || postId);
    });
  };

  const handleCreateNotice = async () => {
    if (!noticeTitle.trim() || !noticeBody.trim() || !currentUser) return;
    const newNotice: CampusNotice = {
      id: `n-${Date.now()}`,
      title: noticeTitle.trim(),
      category: noticeCategory,
      targetDepartment: noticeDept.trim() || 'All',
      body: noticeBody.trim(),
      postedBy: `${currentUser.fullName} (${currentUser.role})`,
      createdAt: 'Just now',
    };
    setNotices([newNotice, ...notices]);
    pushAlert(`New ${noticeCategory} Notice`, newNotice.title);
    setNoticeTitle('');
    setNoticeBody('');
    const res = await insertNotice(newNotice);
    if (res.synced === false) setSyncBanner('Notice saved locally (cloud sync pending).');
  };

  const handleSaveEditNotice = async (noticeId: string) => {
    if (!editingNoticeTitle.trim() || !editingNoticeBody.trim()) return;
    const payload = {
      title: editingNoticeTitle.trim(),
      category: editingNoticeCategory,
      targetDepartment: editingNoticeDept.trim() || 'All',
      body: editingNoticeBody.trim(),
    };
    setNotices((prev) => prev.map((n) => (n.id === noticeId ? { ...n, ...payload } : n)));
    setEditingNoticeId(null);
    await updateNoticeInCloud(noticeId, payload);
  };

  const confirmDeleteNotice = (noticeId: string) => {
    if (currentUser?.role !== 'Admin') return;
    const target = notices.find((n) => n.id === noticeId);
    askConfirm('Delete Notice', `Delete "${target?.title || 'this notice'}"?`, async () => {
      setNotices((prev) => prev.filter((n) => n.id !== noticeId));
      await deleteNoticeFromCloud(noticeId);
      await recordAdminAction('DELETE_NOTICE', target?.title || noticeId);
    });
  };

  const handleCreateEvent = async () => {
    if (!eventClub.trim() || !eventTitle.trim() || !eventDate.trim() || !currentUser) return;
    const ev: CampusEventItem = {
      id: `ev-${Date.now()}`,
      clubName: eventClub.trim(),
      title: eventTitle.trim(),
      date: eventDate.trim(),
      venue: eventVenue.trim() || 'Campus Auditorium',
      description: eventDesc.trim() || 'Open for all campus students.',
      rsvpUsers: [currentUser.fullName],
    };
    setEvents((prev) => [ev, ...prev]);
    pushAlert('New Club Event', `${ev.title} by ${ev.clubName}`);
    setEventClub('');
    setEventTitle('');
    setEventDate('');
    setEventVenue('');
    setEventDesc('');
    const res = await insertEventToCloud(ev);
    if (res.synced === false) setSyncBanner('Event saved locally (cloud sync pending).');
  };

  const handleSaveEditEvent = async (eventId: string) => {
    if (!editingEventTitle.trim() || !editingEventDate.trim()) return;
    const payload = {
      clubName: editingEventClub.trim() || 'Campus Club',
      title: editingEventTitle.trim(),
      date: editingEventDate.trim(),
      venue: editingEventVenue.trim() || 'Campus Auditorium',
      description: editingEventDesc.trim() || 'Open for all campus students.',
    };
    setEvents((prev) => prev.map((ev) => (ev.id === eventId ? { ...ev, ...payload } : ev)));
    setEditingEventId(null);
    await updateEventInCloud(eventId, payload);
  };

  const toggleRsvp = async (eventId: string) => {
    if (!currentUser) return;
    let nextUsers: string[] = [];
    setEvents((prev) =>
      prev.map((ev) => {
        if (ev.id !== eventId) return ev;
        const already = ev.rsvpUsers.includes(currentUser.fullName);
        nextUsers = already
          ? ev.rsvpUsers.filter((n) => n !== currentUser.fullName)
          : [...ev.rsvpUsers, currentUser.fullName];
        return { ...ev, rsvpUsers: nextUsers };
      })
    );
    await updateEventRsvpInCloud(eventId, nextUsers);
  };

  const confirmDeleteEvent = (eventId: string) => {
    if (currentUser?.role !== 'Admin') return;
    const target = events.find((e) => e.id === eventId);
    askConfirm('Delete Event', `Delete "${target?.title || 'this event'}"?`, async () => {
      setEvents((prev) => prev.filter((e) => e.id !== eventId));
      await deleteEventFromCloud(eventId);
      await recordAdminAction('DELETE_EVENT', target?.title || eventId);
    });
  };

  const handlePickResourceFile = () => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.doc,.docx,.ppt,.pptx,.png,.jpg,.jpeg';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      setResFile(file);
      setResFileName(file.name);
    };
    input.click();
  };

  const handleAddResource = async () => {
    if (!resTitle.trim() || !resSubject.trim() || !currentUser) return;
    const cleanUrl = resUrl.trim();
    const formattedUrl =
      cleanUrl && !cleanUrl.startsWith('http://') && !cleanUrl.startsWith('https://')
        ? `https://${cleanUrl}`
        : cleanUrl;

    let finalUrl = formattedUrl || undefined;

    try {
      if (resFile) {
        setResUploading(true);
        finalUrl = await uploadToBucket('resources-files', resFile, resFileName || 'resource.pdf');
      }

      const item: StudyResourceRecord = {
        id: `res-${Date.now()}`,
        title: resTitle.trim(),
        subject: resSubject.trim(),
        course: resCourse.trim() || currentUser.departmentOrCourse,
        yearSem: resYear.trim() || currentUser.yearOrSem,
        resourceType: resType,
        resourceUrl: finalUrl,
        ...(finalUrl ? { fileUrl: finalUrl, file_url: finalUrl } : {}),
        uploadedBy: currentUser.fullName,
      };

      setResources((prev) => [item, ...prev]);
      setResTitle('');
      setResSubject('');
      setResYear('');
      setResUrl('');
      setResFile(null);
      setResFileName('');
      const res = await insertResource(item);
      if (res.synced === false) setSyncBanner('Resource saved locally (cloud sync pending).');
    } catch (error: any) {
      setSyncBanner(error?.message || 'Resource upload failed.');
    } finally {
      setResUploading(false);
    }
  };

  const confirmDeleteResource = (id: string) => {
    const target = resources.find((r) => r.id === id);
    const canDelete = currentUser?.role === 'Admin' || target?.uploadedBy === currentUser?.fullName;
    if (!canDelete || !target) return;
    const link = target.resourceUrl || target.fileUrl || target.file_url;
    askConfirm('Delete Resource', `Remove "${target.title}" and its file?`, async () => {
      setResources((prev) => prev.filter((item) => item.id !== id));
      await deleteResourceFromCloud(id, link);
      if (currentUser?.role === 'Admin') {
        await recordAdminAction('DELETE_RESOURCE', target.title || id);
      }
    });
  };

  const openResourceLink = async (url?: string) => {
    if (!url) return;
    try {
      await Linking.openURL(url);
    } catch {
      // ignore
    }
  };

  const handleSendMessage = async () => {
    if (!chatInput.trim() || !currentUser) return;
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const msg: GroupMessage = {
      id: `m-${Date.now()}`,
      channel: activeChannel,
      senderName: currentUser.fullName,
      senderRole: currentUser.role,
      text: chatInput.trim(),
      sentAt: nowTime,
    };
    setMessages((prev) => [...prev, msg]);
    setChatInput('');
    const res = await insertMessageToCloud(msg);
    if (res.synced === false) setSyncBanner('Message saved locally (cloud sync pending).');
  };

  const confirmDeleteMessage = (messageId: string) => {
    if (currentUser?.role !== 'Admin') return;
    const target = messages.find((m) => m.id === messageId);
    askConfirm('Delete Message', 'Delete this chat message?', async () => {
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
      await deleteMessageFromCloud(messageId);
      await recordAdminAction('DELETE_MESSAGE', target?.text.slice(0, 40) || messageId);
    });
  };

  const handleUnlockAdmin = async () => {
    if (adminPinInput.trim() === ADMIN_PASSCODE) {
      setIsAdminUnlocked(true);
      setAdminError('');
      setAdminPinInput('');
      await Promise.all([syncRegistrations(), syncAudit()]);
    } else {
      setAdminError('Invalid Admin Passcode.');
    }
  };

  const toggleVerifyUser = async (userId: string) => {
    const target = usersDirectory.find((u) => u.id === userId);
    if (!target) return;
    const nextStatus: VerificationStatus =
      target.verificationStatus === 'Verified' ? 'Pending' : 'Verified';
    await updateRegistrationStatus(userId, nextStatus);
    setUsersDirectory((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, verificationStatus: nextStatus, isBlocked: false } : u))
    );
    await recordAdminAction(`SET_${nextStatus.toUpperCase()}`, `${target.fullName} (${target.collegeIdOrRollNo})`);
  };

  const toggleBlockUser = async (userId: string) => {
    const target = usersDirectory.find((u) => u.id === userId);
    if (!target) return;
    const nextBlocked = !target.isBlocked;
    await updateRegistrationStatus(userId, nextBlocked ? 'Blocked' : target.verificationStatus);
    setUsersDirectory((prev) => prev.map((u) => (u.id === userId ? { ...u, isBlocked: nextBlocked } : u)));
    await recordAdminAction(nextBlocked ? 'BLOCK_USER' : 'UNBLOCK_USER', `${target.fullName} (${target.collegeIdOrRollNo})`);
  };

  const confirmDeleteUser = (userId: string) => {
    const target = usersDirectory.find((u) => u.id === userId);
    if (!target) return;
    askConfirm('Remove Member', `Permanently remove ${target.fullName} (${target.collegeIdOrRollNo})?`, async () => {
      setUsersDirectory((prev) => prev.filter((u) => u.id !== userId));
      await deleteRegistrationFromCloud(userId);
      await recordAdminAction('DELETE_USER', `${target.fullName} (${target.collegeIdOrRollNo})`);
    });
  };

  const unreadCount = alerts.filter((a) => !a.read).length;
  const reportedPosts = posts.filter((p) => p.reported);
  const filteredUsers = usersDirectory.filter((u) => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.collegeIdOrRollNo.toLowerCase().includes(q) ||
      u.mobile.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.departmentOrCourse.toLowerCase().includes(q)
    );
  });

  if (!currentUser) {
    return (
      <SafeAreaView style={styles.brandAuthBg}>
        <StatusBar barStyle="dark-content" />
        <ScrollView contentContainerStyle={styles.brandScroll}>
          <View style={styles.brandHeader}>
            <View>
              <Text style={styles.brandLogoTitle}>SD Campus</Text>
              <Text style={styles.brandLogoSub}>Connect • Learn • Grow</Text>
            </View>
            <View style={styles.inlineRow}>
              <Text style={styles.brandHeaderHint}>
                {authMode === 'register' ? 'Already have an account?' : 'New to SD Campus?'}
              </Text>
              <TouchableOpacity
                style={styles.loginPillBtn}
                onPress={() => {
                  setAuthMode(authMode === 'register' ? 'login' : 'register');
                  setAuthError('');
                  setShowForgotBox(false);
                }}
              >
                <Text style={styles.loginPillText}>
                  {authMode === 'register' ? 'Login →' : 'Register →'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={[styles.authSplit, isDesktop ? styles.authSplitDesktop : styles.authSplitMobile]}>
            <View style={[styles.heroPanel, isDesktop && styles.heroPanelDesktop]}>
              <Text style={styles.heroWelcome}>Welcome to</Text>
              <Text style={styles.heroBrand}>SD Campus</Text>
              <Text style={styles.heroTagline}>Your College. Your Community. Our Platform.</Text>

              <View style={styles.heroFeatureList}>
                <Text style={styles.heroFeature}>• Get Latest Notices & Updates</Text>
                <Text style={styles.heroFeature}>• Connect with Your College Community</Text>
                <Text style={styles.heroFeature}>• Access Study Resources & Notes</Text>
                <Text style={styles.heroFeature}>• Events, RSVPs & Group Channels</Text>
                <Text style={styles.heroFeature}>• Share & Discuss</Text>
              </View>
              <Text style={styles.heroHeart}>Let&apos;s Grow Together ♡</Text>
            </View>

            <View style={[styles.formCard, isDesktop && styles.formCardDesktop]}>
              <View style={styles.capBadge}>
                <Text style={styles.capBadgeText}>🎓</Text>
              </View>
              <Text style={styles.formTitle}>
                {authMode === 'register' ? 'Create Your Account' : 'Sign In to Account'}
              </Text>
              <Text style={styles.formSub}>
                {authMode === 'register'
                  ? 'Join SD Campus and be a part of our college community'
                  : 'Enter your registered Roll Number or Mobile Number'}
              </Text>

              {authMode === 'register' ? (
                <>
                  <Text style={styles.label}>Select Campus Role *</Text>
                  <View style={styles.roleRow}>
                    {(['Student', 'Faculty', 'Admin'] as UserRole[]).map((r) => (
                      <TouchableOpacity
                        key={r}
                        style={[styles.roleChip, role === r && styles.activeRoleChip]}
                        onPress={() => setRole(r)}
                      >
                        <Text style={[styles.roleChipText, role === r && styles.activeRoleChipText]}>
                          {r}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <View style={[styles.gridRow, isDesktop && styles.gridRowDesktop]}>
                    <View style={styles.gridCol}>
                      <Text style={styles.label}>Full Name *</Text>
                      <TextInput style={styles.inputBox} placeholder="Enter your full name" value={fullName} onChangeText={setFullName} />
                    </View>
                    <View style={styles.gridCol}>
                      <Text style={styles.label}>Roll Number *</Text>
                      <TextInput style={styles.inputBox} placeholder="Enter roll number" value={collegeIdOrRollNo} onChangeText={setCollegeIdOrRollNo} />
                    </View>
                  </View>

                  <View style={[styles.gridRow, isDesktop && styles.gridRowDesktop]}>
                    <View style={styles.gridCol}>
                      <Text style={styles.label}>Course *</Text>
                      <TextInput style={styles.inputBox} placeholder="e.g. BCA, BBA, B.Sc" value={departmentOrCourse} onChangeText={setDepartmentOrCourse} />
                    </View>
                    <View style={styles.gridCol}>
                      <Text style={styles.label}>Year / Semester *</Text>
                      <TextInput style={styles.inputBox} placeholder="e.g. 3rd Year / 5th Sem" value={yearOrSem} onChangeText={setYearOrSem} />
                    </View>
                  </View>

                  <View style={[styles.gridRow, isDesktop && styles.gridRowDesktop]}>
                    <View style={styles.gridCol}>
                      <Text style={styles.label}>Mobile Number *</Text>
                      <TextInput style={styles.inputBox} placeholder="Enter mobile number" keyboardType="phone-pad" maxLength={10} value={mobile} onChangeText={setMobile} />
                    </View>
                    <View style={styles.gridCol}>
                      <Text style={styles.label}>Email Address *</Text>
                      <TextInput style={styles.inputBox} placeholder="name@college.edu" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} />
                    </View>
                  </View>

                  <View style={[styles.gridRow, isDesktop && styles.gridRowDesktop]}>
                    <View style={styles.gridCol}>
                      <Text style={styles.label}>Create Password *</Text>
                      <TextInput
                        style={styles.inputBox}
                        placeholder="Enter password"
                        secureTextEntry={!showPassword}
                        value={password}
                        onChangeText={setPassword}
                      />
                    </View>
                    <View style={styles.gridCol}>
                      <Text style={styles.label}>Confirm Password *</Text>
                      <TextInput
                        style={styles.inputBox}
                        placeholder="Confirm password"
                        secureTextEntry={!showPassword}
                        value={confirmPassword}
                        onChangeText={setConfirmPassword}
                      />
                    </View>
                  </View>

                  <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={{ marginBottom: 8 }}>
                    <Text style={styles.purpleLink}>{showPassword ? 'Hide Passwords' : 'Show Passwords'}</Text>
                  </TouchableOpacity>

                  {role === 'Admin' && (
                    <>
                      <Text style={styles.label}>Admin Verification Passcode *</Text>
                      <TextInput
                        style={styles.inputBox}
                        placeholder="Enter secret admin passcode"
                        secureTextEntry
                        value={adminSecretInput}
                        onChangeText={setAdminSecretInput}
                      />
                    </>
                  )}

                  <View style={styles.privacyRow}>
                    <TouchableOpacity
                      style={[styles.privChip, showEmailPublicly && styles.activePrivChip]}
                      onPress={() => setShowEmailPublicly(!showEmailPublicly)}
                    >
                      <Text style={[styles.privText, showEmailPublicly && styles.activePrivText]}>
                        Email: {showEmailPublicly ? 'Public' : 'Hidden'}
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.privChip, showMobilePublicly && styles.activePrivChip]}
                      onPress={() => setShowMobilePublicly(!showMobilePublicly)}
                    >
                      <Text style={[styles.privText, showMobilePublicly && styles.activePrivText]}>
                        Mobile: {showMobilePublicly ? 'Public' : 'Hidden'}
                      </Text>
                    </TouchableOpacity>
                  </View>

                  <TouchableOpacity style={styles.termsRow} onPress={() => setAcceptedTerms(!acceptedTerms)}>
                    <Text style={styles.termsCheck}>{acceptedTerms ? '☑' : '☐'}</Text>
                    <Text style={styles.termsText}>I agree to the Terms & Conditions and Privacy Policy</Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <Text style={styles.label}>Registered Roll No. / Faculty ID *</Text>
                  <TextInput
                    style={styles.inputBox}
                    placeholder="e.g. BCA2024015"
                    autoCapitalize="characters"
                    value={collegeIdOrRollNo}
                    onChangeText={setCollegeIdOrRollNo}
                  />
                  <Text style={styles.label}>Or Registered Mobile Number *</Text>
                  <TextInput
                    style={styles.inputBox}
                    placeholder="10-digit mobile number"
                    keyboardType="phone-pad"
                    maxLength={10}
                    value={mobile}
                    onChangeText={setMobile}
                  />
                  <TouchableOpacity
                    onPress={() => {
                      setShowForgotBox(!showForgotBox);
                      setForgotResult('');
                    }}
                    style={{ marginBottom: 10 }}
                  >
                    <Text style={styles.purpleLink}>
                      {showForgotBox ? 'Hide Forgot Roll No. Lookup' : 'Forgot Roll No. / ID? Find by Mobile'}
                    </Text>
                  </TouchableOpacity>

                  {showForgotBox && (
                    <View style={styles.forgotBox}>
                      <Text style={styles.label}>Enter Registered Mobile Number</Text>
                      <TextInput
                        style={styles.inputBox}
                        placeholder="10-digit mobile number"
                        keyboardType="phone-pad"
                        maxLength={10}
                        value={forgotMobile}
                        onChangeText={setForgotMobile}
                      />
                      <TouchableOpacity style={styles.purpleBtn} onPress={handleForgotLookup} disabled={isLookingUp}>
                        <Text style={styles.primaryBtnText}>{isLookingUp ? 'Searching...' : 'Find My Roll No.'}</Text>
                      </TouchableOpacity>
                      {forgotResult ? <Text style={styles.metaText}>{forgotResult}</Text> : null}
                    </View>
                  )}
                </>
              )}

              {authError ? <Text style={styles.errorText}>{authError}</Text> : null}

              <TouchableOpacity
                style={[styles.purpleBtn, isSubmittingAuth && { opacity: 0.6 }]}
                onPress={handleAuthSubmit}
                disabled={isSubmittingAuth}
              >
                <Text style={styles.primaryBtnText}>
                  {isSubmittingAuth
                    ? 'Saving to Cloud...'
                    : authMode === 'register'
                      ? 'Register Now →'
                      : 'Sign In →'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.brandFooter}>
            <Text style={styles.footerText}>Made with ♥ for SD Campus</Text>
            <Text style={styles.footerText}>© 2026 SD Campus. All rights reserved.</Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    );
  }

  const tabs = [
    { key: 'feed', label: 'Feed' },
    { key: 'notices', label: 'Notices' },
    { key: 'events', label: 'Events' },
    { key: 'services', label: 'Notes' },
    { key: 'chat', label: 'Chat' },
    { key: 'alerts', label: `Alerts (${unreadCount})` },
    { key: 'profile', label: 'Profile' },
    ...(currentUser.role === 'Admin'
      ? [{ key: 'admin', label: `Admin (${reportedPosts.length})` }]
      : []),
  ];

  const visibleNotices = notices.filter((n) => {
    const matchCat = noticeFilter === 'All' || n.category === noticeFilter;
    const q = noticeSearch.trim().toLowerCase();
    const matchQuery = !q || n.title.toLowerCase().includes(q) || n.body.toLowerCase().includes(q);
    return matchCat && matchQuery;
  });

  const visibleResources = resources.filter((r) => {
    const q = resourceSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      r.title.toLowerCase().includes(q) ||
      r.subject.toLowerCase().includes(q) ||
      r.course.toLowerCase().includes(q)
    );
  });

  return (
    <SafeAreaView style={styles.appContainer}>
      <StatusBar barStyle="light-content" />
      <View style={styles.topBar}>
        <View>
          <Text style={styles.topTitle}>SD Campus Connect</Text>
          <Text style={styles.topSub}>
            {currentUser.fullName} • {currentUser.role} • Realtime Active
          </Text>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Text style={styles.logoutText}>Logout</Text>
        </TouchableOpacity>
      </View>

      {syncBanner ? (
        <View style={styles.bannerBar}>
          <Text style={styles.bannerText}>{syncBanner}</Text>
          <TouchableOpacity onPress={() => setSyncBanner('')}>
            <Text style={styles.bannerDismiss}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabBar}>
        {tabs.map((t) => (
          <TouchableOpacity
            key={t.key}
            style={[styles.tabChip, activeTab === t.key && styles.activeTabChip]}
            onPress={() => setActiveTab(t.key)}
          >
            <Text style={[styles.tabText, activeTab === t.key && styles.activeTabText]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.bodyScroll}>
        <View style={styles.wrapper}>
          {activeTab === 'feed' && (
            <>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Share with Campus</Text>
                <View style={styles.roleRow}>
                  {(['Doubt', 'Announcement', 'Achievement', 'Opportunity'] as PostTag[]).map((tag) => (
                    <TouchableOpacity
                      key={tag}
                      style={[styles.miniChip, newPostTag === tag && styles.activeMiniChip]}
                      onPress={() => setNewPostTag(tag)}
                    >
                      <Text style={[styles.miniChipText, newPostTag === tag && styles.activeMiniChipText]}>{tag}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={styles.inputBox}
                  placeholder="Ask a doubt, share notes update, or announce something..."
                  value={newPostText}
                  onChangeText={setNewPostText}
                />
                <TouchableOpacity style={styles.primaryBtn} onPress={handleCreatePost}>
                  <Text style={styles.primaryBtnText}>Publish Post</Text>
                </TouchableOpacity>
              </View>

              {posts.map((post) => {
                const liked = likedIds.includes(post.id);
                const canEdit = currentUser.role === 'Admin' || post.authorId === currentUser.id;
                const isEditing = editingPostId === post.id;
                return (
                  <View key={post.id} style={styles.card}>
                    <View style={styles.inlineRow}>
                      <Text style={styles.tagBadge}>{post.tag}</Text>
                      <Text style={styles.metaText}>{post.createdAt}</Text>
                    </View>
                    <Text style={[styles.cardTitle, { marginTop: 6 }]}>{post.authorName}</Text>
                    <Text style={styles.metaText}>
                      {post.authorRole} • {post.departmentOrCourse}
                    </Text>

                    {isEditing ? (
                      <View style={{ marginTop: 8 }}>
                        <View style={styles.roleRow}>
                          {(['Doubt', 'Announcement', 'Achievement', 'Opportunity'] as PostTag[]).map((tag) => (
                            <TouchableOpacity
                              key={tag}
                              style={[styles.miniChip, editingPostTag === tag && styles.activeMiniChip]}
                              onPress={() => setEditingPostTag(tag)}
                            >
                              <Text style={[styles.miniChipText, editingPostTag === tag && styles.activeMiniChipText]}>
                                {tag}
                              </Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <TextInput style={styles.inputBox} value={editingPostText} onChangeText={setEditingPostText} />
                        <View style={styles.inlineRow}>
                          <TouchableOpacity style={styles.smallBtn} onPress={() => handleSaveEditPost(post.id)}>
                            <Text style={styles.smallBtnText}>Save Edit</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.secondaryBtn} onPress={() => setEditingPostId(null)}>
                            <Text style={styles.secondaryBtnText}>Cancel</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <Text style={styles.bodyText}>{post.content}</Text>
                    )}

                    <View style={[styles.inlineRow, { marginTop: 10 }]}>
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() => {
                          setLikedIds((prev) => (liked ? prev.filter((id) => id !== post.id) : [...prev, post.id]));
                          setPosts((prev) =>
                            prev.map((p) => (p.id === post.id ? { ...p, likes: liked ? p.likes - 1 : p.likes + 1 } : p))
                          );
                        }}
                      >
                        <Text style={styles.smallBtnText}>{liked ? 'Liked' : 'Like'} ({post.likes})</Text>
                      </TouchableOpacity>
                      {canEdit && !isEditing && (
                        <TouchableOpacity
                          style={styles.secondaryBtn}
                          onPress={() => {
                            setEditingPostId(post.id);
                            setEditingPostText(post.content);
                            setEditingPostTag(post.tag);
                          }}
                        >
                          <Text style={styles.secondaryBtnText}>Edit</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity style={styles.secondaryBtn} onPress={() => handleReportPost(post.id)}>
                        <Text style={styles.secondaryBtnText}>{post.reported ? 'Reported' : 'Report'}</Text>
                      </TouchableOpacity>
                      {currentUser.role === 'Admin' && (
                        <TouchableOpacity style={styles.dangerBtn} onPress={() => confirmDeletePost(post.id)}>
                          <Text style={styles.dangerBtnText}>Delete</Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    {post.comments.map((c) => (
                      <View key={c.id} style={styles.commentBox}>
                        <Text style={styles.commentAuthor}>
                          {c.authorName} ({c.authorRole}) • {c.createdAt}
                        </Text>
                        <Text style={styles.bodyText}>{c.text}</Text>
                      </View>
                    ))}

                    <View style={[styles.inlineRow, { marginTop: 8 }]}>
                      <TextInput
                        style={[styles.inputBox, { flex: 1, marginBottom: 0 }]}
                        placeholder="Write a reply..."
                        value={commentInputs[post.id] || ''}
                        onChangeText={(txt) => setCommentInputs((prev) => ({ ...prev, [post.id]: txt }))}
                      />
                      <TouchableOpacity style={styles.smallBtn} onPress={() => handleAddComment(post.id)}>
                        <Text style={styles.smallBtnText}>Reply</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </>
          )}

          {activeTab === 'notices' && (
            <>
              {(currentUser.role === 'Faculty' || currentUser.role === 'Admin') && (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Post Official Notice</Text>
                  <TextInput style={styles.inputBox} placeholder="Notice title" value={noticeTitle} onChangeText={setNoticeTitle} />
                  <TextInput style={styles.inputBox} placeholder="Target department (e.g. All, BCA)" value={noticeDept} onChangeText={setNoticeDept} />
                  <View style={styles.roleRow}>
                    {(['Circular', 'Urgent', 'Exam', 'Event'] as NoticeCategory[]).map((cat) => (
                      <TouchableOpacity
                        key={cat}
                        style={[styles.miniChip, noticeCategory === cat && styles.activeMiniChip]}
                        onPress={() => setNoticeCategory(cat)}
                      >
                        <Text style={[styles.miniChipText, noticeCategory === cat && styles.activeMiniChipText]}>{cat}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <TextInput style={styles.inputBox} placeholder="Notice details..." value={noticeBody} onChangeText={setNoticeBody} />
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateNotice}>
                    <Text style={styles.primaryBtnText}>Publish Notice</Text>
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.card}>
                <TextInput style={styles.inputBox} placeholder="Search notices..." value={noticeSearch} onChangeText={setNoticeSearch} />
                <View style={styles.roleRow}>
                  {['All', 'Urgent', 'Exam', 'Circular', 'Event'].map((f) => (
                    <TouchableOpacity
                      key={f}
                      style={[styles.miniChip, noticeFilter === f && styles.activeMiniChip]}
                      onPress={() => setNoticeFilter(f)}
                    >
                      <Text style={[styles.miniChipText, noticeFilter === f && styles.activeMiniChipText]}>{f}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>

              {visibleNotices.map((n) => {
                const isEditing = editingNoticeId === n.id;
                return (
                  <View key={n.id} style={styles.card}>
                    <Text style={styles.tagBadge}>{n.category} • {n.targetDepartment}</Text>
                    {isEditing ? (
                      <View style={{ marginTop: 8 }}>
                        <TextInput style={styles.inputBox} value={editingNoticeTitle} onChangeText={setEditingNoticeTitle} />
                        <TextInput style={styles.inputBox} value={editingNoticeDept} onChangeText={setEditingNoticeDept} />
                        <View style={styles.roleRow}>
                          {(['Circular', 'Urgent', 'Exam', 'Event'] as NoticeCategory[]).map((cat) => (
                            <TouchableOpacity
                              key={cat}
                              style={[styles.miniChip, editingNoticeCategory === cat && styles.activeMiniChip]}
                              onPress={() => setEditingNoticeCategory(cat)}
                            >
                              <Text style={[styles.miniChipText, editingNoticeCategory === cat && styles.activeMiniChipText]}>{cat}</Text>
                            </TouchableOpacity>
                          ))}
                        </View>
                        <TextInput style={styles.inputBox} value={editingNoticeBody} onChangeText={setEditingNoticeBody} />
                        <View style={styles.inlineRow}>
                          <TouchableOpacity style={styles.smallBtn} onPress={() => handleSaveEditNotice(n.id)}>
                            <Text style={styles.smallBtnText}>Save Notice</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.secondaryBtn} onPress={() => setEditingNoticeId(null)}>
                            <Text style={styles.secondaryBtnText}>Cancel</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <>
                        <Text style={[styles.cardTitle, { marginTop: 6 }]}>{n.title}</Text>
                        <Text style={styles.bodyText}>{n.body}</Text>
                      </>
                    )}
                    <Text style={styles.metaText}>By {n.postedBy} • {n.createdAt}</Text>
                    {currentUser.role === 'Admin' && !isEditing && (
                      <View style={[styles.inlineRow, { marginTop: 10 }]}>
                        <TouchableOpacity
                          style={styles.secondaryBtn}
                          onPress={() => {
                            setEditingNoticeId(n.id);
                            setEditingNoticeTitle(n.title);
                            setEditingNoticeDept(n.targetDepartment);
                            setEditingNoticeCategory(n.category);
                            setEditingNoticeBody(n.body);
                          }}
                        >
                          <Text style={styles.secondaryBtnText}>Edit Notice</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.dangerBtn} onPress={() => confirmDeleteNotice(n.id)}>
                          <Text style={styles.dangerBtnText}>Delete Notice</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                );
              })}
            </>
          )}

          {activeTab === 'events' && (
            <>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Create Club Event</Text>
                <TextInput style={styles.inputBox} placeholder="Club name" value={eventClub} onChangeText={setEventClub} />
                <TextInput style={styles.inputBox} placeholder="Event title" value={eventTitle} onChangeText={setEventTitle} />
                <TextInput style={styles.inputBox} placeholder="Date (e.g. 25 Dec 2026)" value={eventDate} onChangeText={setEventDate} />
                <TextInput style={styles.inputBox} placeholder="Venue" value={eventVenue} onChangeText={setEventVenue} />
                <TextInput style={styles.inputBox} placeholder="Description" value={eventDesc} onChangeText={setEventDesc} />
                <TouchableOpacity style={styles.primaryBtn} onPress={handleCreateEvent}>
                  <Text style={styles.primaryBtnText}>Create Event</Text>
                </TouchableOpacity>
              </View>

              {events.map((ev) => {
                const joined = ev.rsvpUsers.includes(currentUser.fullName);
                const isEditing = editingEventId === ev.id;
                return (
                  <View key={ev.id} style={styles.card}>
                    <Text style={styles.tagBadge}>{ev.clubName}</Text>
                    {isEditing ? (
                      <View style={{ marginTop: 8 }}>
                        <TextInput style={styles.inputBox} value={editingEventClub} onChangeText={setEditingEventClub} />
                        <TextInput style={styles.inputBox} value={editingEventTitle} onChangeText={setEditingEventTitle} />
                        <TextInput style={styles.inputBox} value={editingEventDate} onChangeText={setEditingEventDate} />
                        <TextInput style={styles.inputBox} value={editingEventVenue} onChangeText={setEditingEventVenue} />
                        <TextInput style={styles.inputBox} value={editingEventDesc} onChangeText={setEditingEventDesc} />
                        <View style={styles.inlineRow}>
                          <TouchableOpacity style={styles.smallBtn} onPress={() => handleSaveEditEvent(ev.id)}>
                            <Text style={styles.smallBtnText}>Save Event</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.secondaryBtn} onPress={() => setEditingEventId(null)}>
                            <Text style={styles.secondaryBtnText}>Cancel</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : (
                      <>
                        <Text style={[styles.cardTitle, { marginTop: 6 }]}>{ev.title}</Text>
                        <Text style={styles.metaText}>{ev.date} • {ev.venue}</Text>
                        <Text style={styles.bodyText}>{ev.description}</Text>
                      </>
                    )}
                    <View style={[styles.inlineRow, { marginTop: 10 }]}>
                      <TouchableOpacity style={styles.smallBtn} onPress={() => toggleRsvp(ev.id)}>
                        <Text style={styles.smallBtnText}>
                          {joined ? 'Registered (Cancel RSVP)' : 'RSVP'} ({ev.rsvpUsers.length})
                        </Text>
                      </TouchableOpacity>
                      {currentUser.role === 'Admin' && !isEditing && (
                        <>
                          <TouchableOpacity
                            style={styles.secondaryBtn}
                            onPress={() => {
                              setEditingEventId(ev.id);
                              setEditingEventClub(ev.clubName);
                              setEditingEventTitle(ev.title);
                              setEditingEventDate(ev.date);
                              setEditingEventVenue(ev.venue);
                              setEditingEventDesc(ev.description);
                            }}
                          >
                            <Text style={styles.secondaryBtnText}>Edit Event</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.dangerBtn} onPress={() => confirmDeleteEvent(ev.id)}>
                            <Text style={styles.dangerBtnText}>Delete Event</Text>
                          </TouchableOpacity>
                        </>
                      )}
                    </View>
                  </View>
                );
              })}
            </>
          )}

          {activeTab === 'services' && (
            <>
              <View style={styles.card}>
                <Text style={styles.cardTitle}>Share Study Resource / Notes</Text>
                <TextInput style={styles.inputBox} placeholder="Resource Title" value={resTitle} onChangeText={setResTitle} />
                <TextInput style={styles.inputBox} placeholder="Subject (e.g. DSA, OS)" value={resSubject} onChangeText={setResSubject} />
                <TextInput style={styles.inputBox} placeholder="Course (e.g. BCA)" value={resCourse} onChangeText={setResCourse} />
                <TextInput style={styles.inputBox} placeholder="Year / Sem" value={resYear} onChangeText={setResYear} />
                <TextInput style={styles.inputBox} placeholder="Optional external link (Drive/GitHub)" value={resUrl} onChangeText={setResUrl} />
                <View style={styles.roleRow}>
                  {(['Notes', 'PYQ', 'Syllabus', 'Link'] as ResourceType[]).map((rt) => (
                    <TouchableOpacity
                      key={rt}
                      style={[styles.miniChip, resType === rt && styles.activeMiniChip]}
                      onPress={() => setResType(rt)}
                    >
                      <Text style={[styles.miniChipText, resType === rt && styles.activeMiniChipText]}>{rt}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity style={styles.secondaryBtn} onPress={handlePickResourceFile}>
                  <Text style={styles.secondaryBtnText}>
                    {resFileName ? `File: ${resFileName}` : 'Choose PDF / Notes File (Optional)'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.primaryBtn, resUploading && { opacity: 0.6 }]}
                  onPress={handleAddResource}
                  disabled={resUploading}
                >
                  <Text style={styles.primaryBtnText}>
                    {resUploading ? 'Uploading File...' : 'Share Resource'}
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.card}>
                <TextInput
                  style={[styles.inputBox, { marginBottom: 0 }]}
                  placeholder="Search notes by title, subject, course..."
                  value={resourceSearch}
                  onChangeText={setResourceSearch}
                />
              </View>

              {visibleResources.map((r) => {
                const link = r.resourceUrl || r.fileUrl || r.file_url;
                const canDelete = currentUser.role === 'Admin' || r.uploadedBy === currentUser.fullName;
                return (
                  <View key={r.id} style={styles.card}>
                    <Text style={styles.tagBadge}>{r.resourceType} • {r.subject}</Text>
                    <Text style={[styles.cardTitle, { marginTop: 6 }]}>{r.title}</Text>
                    <Text style={styles.metaText}>{r.course} • {r.yearSem} • By {r.uploadedBy}</Text>
                    <View style={[styles.inlineRow, { marginTop: 10 }]}>
                      {link ? (
                        <TouchableOpacity style={styles.smallBtn} onPress={() => openResourceLink(link)}>
                          <Text style={styles.smallBtnText}>Open File / Link</Text>
                        </TouchableOpacity>
                      ) : null}
                      {canDelete ? (
                        <TouchableOpacity style={styles.dangerBtn} onPress={() => confirmDeleteResource(r.id)}>
                          <Text style={styles.dangerBtnText}>Remove</Text>
                        </TouchableOpacity>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </>
          )}

          {activeTab === 'chat' && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>Campus Group Channels</Text>
              <View style={styles.roleRow}>
                {(['General Batch', 'Tech & Coding', 'Project & Study'] as ChannelName[]).map((ch) => (
                  <TouchableOpacity
                    key={ch}
                    style={[styles.miniChip, activeChannel === ch && styles.activeMiniChip]}
                    onPress={() => setActiveChannel(ch)}
                  >
                    <Text style={[styles.miniChipText, activeChannel === ch && styles.activeMiniChipText]}>{ch}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {messages
                .filter((m) => m.channel === activeChannel)
                .map((m) => (
                  <View key={m.id} style={styles.commentBox}>
                    <View style={styles.inlineRow}>
                      <Text style={[styles.commentAuthor, { flex: 1 }]}>
                        {m.senderName} ({m.senderRole}) • {m.sentAt}
                      </Text>
                      {currentUser.role === 'Admin' && (
                        <TouchableOpacity style={styles.dangerBtn} onPress={() => confirmDeleteMessage(m.id)}>
                          <Text style={styles.dangerBtnText}>Delete</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                    <Text style={styles.bodyText}>{m.text}</Text>
                  </View>
                ))}

              <View style={[styles.inlineRow, { marginTop: 10 }]}>
                <TextInput
                  style={[styles.inputBox, { flex: 1, marginBottom: 0 }]}
                  placeholder="Message channel..."
                  value={chatInput}
                  onChangeText={setChatInput}
                />
                <TouchableOpacity style={styles.smallBtn} onPress={handleSendMessage}>
                  <Text style={styles.smallBtnText}>Send</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          {activeTab === 'alerts' && (
            <View style={styles.card}>
              <View style={styles.inlineRow}>
                <Text style={styles.cardTitle}>Alerts</Text>
                <TouchableOpacity
                  style={styles.smallBtn}
                  onPress={() => setAlerts((prev) => prev.map((a) => ({ ...a, read: true })))}
                >
                  <Text style={styles.smallBtnText}>Mark All Read</Text>
                </TouchableOpacity>
              </View>
              {alerts.map((al) => (
                <View key={al.id} style={styles.commentBox}>
                  <Text style={styles.commentAuthor}>
                    {al.title} • {al.time} {al.read ? '' : '(Unread)'}
                  </Text>
                  <Text style={styles.bodyText}>{al.message}</Text>
                </View>
              ))}
            </View>
          )}

          {activeTab === 'profile' && (
            <View style={styles.card}>
              <Text style={styles.cardTitle}>{currentUser.fullName}</Text>
              <Text style={styles.metaText}>
                {currentUser.role} • {currentUser.collegeIdOrRollNo} • {currentUser.verificationStatus}
              </Text>
              <Text style={styles.bodyText}>
                {currentUser.departmentOrCourse} ({currentUser.yearOrSem})
              </Text>
              <Text style={styles.metaText}>Email: {currentUser.email || 'Not set'}</Text>

              <Text style={[styles.cardTitle, { marginTop: 14 }]}>Device Permissions</Text>
              <Text style={styles.metaText}>
                Location: {currentUser.permissions.location} | Camera: {currentUser.permissions.camera} | Mic: {currentUser.permissions.microphone}
              </Text>
              <View style={[styles.inlineRow, { marginTop: 8 }]}>
                <TouchableOpacity style={styles.smallBtn} onPress={requestLocationPermission}>
                  <Text style={styles.smallBtnText}>Location</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.smallBtn} onPress={requestCameraPermission}>
                  <Text style={styles.smallBtnText}>Camera</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.smallBtn} onPress={requestMicPermission}>
                  <Text style={styles.smallBtnText}>Mic</Text>
                </TouchableOpacity>
              </View>
              {permMessage ? <Text style={styles.errorText}>{permMessage}</Text> : null}
            </View>
          )}

          {activeTab === 'admin' && currentUser.role === 'Admin' && (
            <>
              {!isAdminUnlocked ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>Admin Console Lock</Text>
                  <TextInput
                    style={styles.inputBox}
                    placeholder="Enter admin passcode"
                    secureTextEntry
                    value={adminPinInput}
                    onChangeText={setAdminPinInput}
                  />
                  {adminError ? <Text style={styles.errorText}>{adminError}</Text> : null}
                  <TouchableOpacity style={styles.primaryBtn} onPress={handleUnlockAdmin}>
                    <Text style={styles.primaryBtnText}>Unlock Admin</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <>
                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Registered Members ({usersDirectory.length})</Text>
                    <TextInput
                      style={styles.inputBox}
                      placeholder="Search by name, roll no, mobile, email, course..."
                      value={adminSearch}
                      onChangeText={setAdminSearch}
                    />
                    {filteredUsers.map((u) => (
                      <View key={u.id} style={styles.commentBox}>
                        <Text style={styles.commentAuthor}>
                          {u.fullName} • {u.collegeIdOrRollNo} ({u.role})
                        </Text>
                        <Text style={styles.metaText}>
                          {u.departmentOrCourse} • {u.mobile} • {u.email || 'no email'} • Status: {u.verificationStatus} {u.isBlocked ? '• BLOCKED' : ''}
                        </Text>
                        <View style={[styles.inlineRow, { marginTop: 6 }]}>
                          <TouchableOpacity style={styles.smallBtn} onPress={() => toggleVerifyUser(u.id)}>
                            <Text style={styles.smallBtnText}>
                              {u.verificationStatus === 'Verified' ? 'Set Pending' : 'Verify'}
                            </Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.secondaryBtn} onPress={() => toggleBlockUser(u.id)}>
                            <Text style={styles.secondaryBtnText}>{u.isBlocked ? 'Unblock' : 'Block'}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.dangerBtn} onPress={() => confirmDeleteUser(u.id)}>
                            <Text style={styles.dangerBtnText}>Remove Member</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ))}
                  </View>

                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Moderation Queue ({reportedPosts.length})</Text>
                    {reportedPosts.map((p) => (
                      <View key={p.id} style={styles.commentBox}>
                        <Text style={styles.commentAuthor}>{p.authorName}</Text>
                        <Text style={styles.bodyText}>{p.content}</Text>
                        <TouchableOpacity style={[styles.dangerBtn, { marginTop: 8, alignSelf: 'flex-start' }]} onPress={() => confirmDeletePost(p.id)}>
                          <Text style={styles.dangerBtnText}>Delete Post</Text>
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>

                  <View style={styles.card}>
                    <Text style={styles.cardTitle}>Admin Audit Logs ({auditLogs.length})</Text>
                    {auditLogs.map((log) => (
                      <View key={log.id} style={styles.commentBox}>
                        <Text style={styles.commentAuthor}>
                          {log.action} — {log.actor}
                        </Text>
                        <Text style={styles.metaText}>{log.target}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
            </>
          )}
        </View>
      </ScrollView>

      <Modal visible={confirmState.visible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.cardTitle}>{confirmState.title}</Text>
            <Text style={styles.bodyText}>{confirmState.message}</Text>
            <View style={[styles.inlineRow, { marginTop: 14, justifyContent: 'flex-end' }]}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => setConfirmState((prev) => ({ ...prev, visible: false }))}
              >
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.dangerBtn}
                onPress={async () => {
                  const fn = confirmState.onConfirm;
                  setConfirmState((prev) => ({ ...prev, visible: false }));
                  await fn();
                }}
              >
                <Text style={styles.dangerBtnText}>Confirm Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  brandAuthBg: { flex: 1, backgroundColor: '#efeaff' },
  brandScroll: { flexGrow: 1, justifyContent: 'space-between', padding: 16 },
  brandHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    maxWidth: 1180,
    width: '100%',
    alignSelf: 'center',
    marginBottom: 18,
  },
  brandLogoTitle: { fontSize: 24, fontWeight: '900', color: '#4c1d95' },
  brandLogoSub: { fontSize: 12, fontWeight: '700', color: '#6d28d9' },
  brandHeaderHint: { fontSize: 12, color: '#475569', fontWeight: '600' },
  loginPillBtn: {
    borderWidth: 1.5,
    borderColor: '#6d28d9',
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 6,
    backgroundColor: '#ffffff',
  },
  loginPillText: { color: '#5b21b6', fontWeight: '800', fontSize: 12 },
  authSplit: { width: '100%', maxWidth: 1180, alignSelf: 'center', gap: 20 },
  authSplitDesktop: { flexDirection: 'row', alignItems: 'center' },
  authSplitMobile: { flexDirection: 'column' },
  heroPanel: {
    backgroundColor: '#f5f2ff',
    borderRadius: 20,
    padding: 22,
    borderWidth: 1,
    borderColor: '#ddd6fe',
  },
  heroPanelDesktop: { flex: 1, minHeight: 540, justifyContent: 'center' },
  heroWelcome: { fontSize: 24, fontWeight: '800', color: '#1e1b4b' },
  heroBrand: { fontSize: 42, fontWeight: '900', color: '#6d28d9', lineHeight: 46 },
  heroTagline: { fontSize: 14, fontWeight: '700', color: '#475569', marginTop: 6, marginBottom: 18 },
  heroFeatureList: { gap: 8 },
  heroFeature: { fontSize: 14, fontWeight: '700', color: '#334155' },
  heroHeart: { fontSize: 18, fontWeight: '800', color: '#6d28d9', marginTop: 18 },
  formCard: {
    backgroundColor: '#ffffff',
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#e9d5ff',
  },
  formCardDesktop: { flex: 1.15 },
  capBadge: {
    width: 46,
    height: 46,
    borderRadius: 999,
    backgroundColor: '#6d28d9',
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
    marginBottom: 8,
  },
  capBadgeText: { fontSize: 22 },
  formTitle: { fontSize: 24, fontWeight: '900', color: '#1e1b4b', textAlign: 'center' },
  formSub: { fontSize: 13, color: '#64748b', textAlign: 'center', marginTop: 4, marginBottom: 14 },
  gridRow: { gap: 10 },
  gridRowDesktop: { flexDirection: 'row' },
  gridCol: { flex: 1 },
  purpleLink: { color: '#6d28d9', fontWeight: '800', fontSize: 12 },
  termsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  termsCheck: { fontSize: 16, color: '#6d28d9', fontWeight: '800' },
  termsText: { fontSize: 12, color: '#475569', fontWeight: '600', flex: 1 },
  purpleBtn: {
    backgroundColor: '#7c3aed',
    paddingVertical: 13,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  brandFooter: {
    maxWidth: 1180,
    width: '100%',
    alignSelf: 'center',
    marginTop: 22,
    flexDirection: 'row',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  footerText: { fontSize: 12, color: '#5b21b6', fontWeight: '700' },

  appContainer: { flex: 1, backgroundColor: '#f1f5f9' },
  wrapper: { width: '100%', maxWidth: 920, alignSelf: 'center', gap: 12 },
  topBar: {
    backgroundColor: '#0f172a',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  topTitle: { color: '#ffffff', fontSize: 17, fontWeight: '800' },
  topSub: { color: '#cbd5e1', fontSize: 12, marginTop: 2 },
  logoutBtn: { backgroundColor: '#334155', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 6 },
  logoutText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
  bannerBar: {
    backgroundColor: '#fef3c7',
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  bannerText: { color: '#92400e', fontSize: 12, fontWeight: '700', flex: 1 },
  bannerDismiss: { color: '#78350f', fontSize: 12, fontWeight: '800', marginLeft: 12 },
  tabBar: { backgroundColor: '#1e293b', paddingHorizontal: 10, paddingVertical: 8, maxHeight: 50 },
  tabChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, marginRight: 8, backgroundColor: '#334155' },
  activeTabChip: { backgroundColor: '#6d28d9' },
  tabText: { color: '#e2e8f0', fontSize: 12, fontWeight: '700' },
  activeTabText: { color: '#ffffff' },
  bodyScroll: { padding: 16, paddingBottom: 40 },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 5 },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 },
  roleChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: '#cbd5e1' },
  activeRoleChip: { backgroundColor: '#6d28d9', borderColor: '#6d28d9' },
  roleChipText: { color: '#334155', fontWeight: '700', fontSize: 12 },
  activeRoleChipText: { color: '#ffffff' },
  miniChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
  },
  activeMiniChip: { backgroundColor: '#6d28d9', borderColor: '#6d28d9' },
  miniChipText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  activeMiniChipText: { color: '#ffffff' },
  privacyRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  privChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#f1f5f9' },
  activePrivChip: { backgroundColor: '#dcfce7' },
  privText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  activePrivText: { color: '#166534' },
  forgotBox: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#cbd5e1', borderRadius: 10, padding: 12, marginBottom: 12 },
  card: { backgroundColor: '#ffffff', borderRadius: 12, padding: 14, marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#0f172a' },
  bodyText: { fontSize: 14, color: '#1e293b', marginTop: 6 },
  metaText: { fontSize: 12, color: '#475569', marginTop: 4 },
  tagBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#ede9fe',
    color: '#5b21b6',
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  inlineRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  commentBox: { backgroundColor: '#f8fafc', borderRadius: 8, padding: 10, marginTop: 8 },
  commentAuthor: { fontSize: 12, fontWeight: '700', color: '#334155' },
  inputBox: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 10,
    backgroundColor: '#ffffff',
  },
  primaryBtn: { backgroundColor: '#0f172a', paddingVertical: 12, borderRadius: 8, alignItems: 'center', marginTop: 4 },
  primaryBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  secondaryBtn: { borderWidth: 1, borderColor: '#6d28d9', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center' },
  secondaryBtnText: { color: '#5b21b6', fontWeight: '700', fontSize: 12 },
  smallBtn: { backgroundColor: '#6d28d9', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center' },
  smallBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
  dangerBtn: { backgroundColor: '#dc2626', paddingVertical: 8, paddingHorizontal: 12, borderRadius: 8, alignItems: 'center' },
  dangerBtnText: { color: '#ffffff', fontWeight: '700', fontSize: 12 },
  errorText: { color: '#dc2626', fontSize: 12, fontWeight: '700', marginBottom: 8 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#ffffff',
    borderRadius: 14,
    padding: 18,
    width: '100%',
    maxWidth: 420,
  },
});
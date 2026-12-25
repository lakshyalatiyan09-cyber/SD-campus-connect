import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { supabase } from '../supabaseClient';
import {
  CampusNotice,
  CampusUser,
  CommentItem,
  FeedPost,
  NoticeCategory,
  RegistrationLookupResult,
  StudyResource,
  UserRole,
  VerificationStatus,
} from '../types/campus';

export interface ServiceResult<T> {
  data: T | null;
  error: string | null;
  synced?: boolean;
}

export type StudyResourceRecord = StudyResource & {
  fileUrl?: string;
  file_url?: string;
};

export interface EventRecord {
  id: string;
  clubName: string;
  title: string;
  date: string;
  venue: string;
  description: string;
  rsvpUsers: string[];
}

export interface GroupMessageRecord {
  id: string;
  channel: string;
  senderName: string;
  senderRole: UserRole;
  text: string;
  sentAt: string;
}

export interface AuditLogRecord {
  id: string;
  actor: string;
  action: string;
  target: string;
  created_at?: string;
}

const STORAGE_KEYS = {
  posts: 'sd_campus_posts_v1',
  notices: 'sd_campus_notices_v1',
  resources: 'sd_campus_resources_v1',
  events: 'sd_campus_events_v1',
  messages: 'sd_campus_messages_v1',
};

const memoryCache = new Map<string, string>();

const hasSupabase = () => Boolean(supabase);

const readStorageRaw = async (key: string): Promise<string | null> => {
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') {
      try {
        return localStorage.getItem(key);
      } catch {
        return memoryCache.get(key) ?? null;
      }
    }
    return memoryCache.get(key) ?? null;
  }
  try {
    return await AsyncStorage.getItem(key);
  } catch {
    return memoryCache.get(key) ?? null;
  }
};

const writeStorageRaw = async (key: string, value: string): Promise<void> => {
  memoryCache.set(key, value);
  if (Platform.OS === 'web') {
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(key, value);
      } catch {
        // ignore quota errors
      }
    }
    return;
  }
  try {
    await AsyncStorage.setItem(key, value);
  } catch {
    // ignore storage errors
  }
};

const readLocalList = async <T>(key: string): Promise<T[]> => {
  const raw = await readStorageRaw(key);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeLocalList = async <T>(key: string, rows: T[]): Promise<void> => {
  await writeStorageRaw(key, JSON.stringify(rows));
};

export async function getActiveAuthSession() {
  if (!hasSupabase()) return null;
  const { data, error } = await (supabase as any).auth.getSession();
  if (error) return null;
  return data?.session ?? null;
}

export async function signUpWithEmailPassword(email: string, password: string) {
  if (!hasSupabase()) return { data: null, error: 'Supabase not configured.' };
  const { data, error } = await (supabase as any).auth.signUp({
    email: email.trim().toLowerCase(),
    password,
  });
  return { data, error: error?.message || null };
}

export async function signInWithEmailPassword(email: string, password: string) {
  if (!hasSupabase()) return { data: null, error: 'Supabase not configured.' };
  const { data, error } = await (supabase as any).auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });
  return { data, error: error?.message || null };
}

export async function signOutCampusUser(): Promise<void> {
  if (!hasSupabase()) return;
  try {
    await (supabase as any).auth.signOut();
  } catch {
    // ignore
  }
}

export async function isCurrentUserAdmin(userId?: string): Promise<boolean> {
  if (!hasSupabase()) return false;
  try {
    const session = await getActiveAuthSession();
    const uid = userId ?? session?.user?.id;
    if (!uid) return false;

    const { data, error } = await (supabase as any)
      .from('admin_users')
      .select('user_id')
      .eq('user_id', uid)
      .maybeSingle();

    if (error) return false;
    return Boolean(data);
  } catch {
    return false;
  }
}

export const mapRowToCampusUser = (row: any): CampusUser => ({
  id: String(row.id),
  role: (row.role as UserRole) || 'Student',
  fullName: row.full_name || row.fullName || '',
  collegeIdOrRollNo: row.roll_no || row.collegeIdOrRollNo || '',
  verificationStatus:
    row.status === 'Verified' || row.status === 'Blocked' ? 'Verified' : 'Pending',
  departmentOrCourse: row.course || row.departmentOrCourse || '',
  yearOrSem: row.year || row.yearOrSem || '',
  mobile: row.mobile || '',
  email: row.email || '',
  password: '',
  bio: '',
  skills: '',
  showEmailPublicly: false,
  showMobilePublicly: false,
  permissions: {
    location: 'Not Requested',
    camera: 'Not Requested',
    microphone: 'Not Requested',
  },
  loggedInAt: row.created_at
    ? new Date(row.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Just now',
  isBlocked: row.status === 'Blocked',
});

export async function fetchRegistrations(limit = 100): Promise<ServiceResult<CampusUser[]>> {
  const session = await getActiveAuthSession();
  if (!session) {
    return { data: [], error: null, synced: false };
  }
  if (!hasSupabase()) return { data: [], error: null, synced: false };

  try {
    const { data, error } = await (supabase as any)
      .from('registrations')
      .select('id, role, full_name, roll_no, status, course, year, mobile, email, created_at')
      .order('created_at', { ascending: false })
      .limit(limit);

    if (error) return { data: [], error: error.message, synced: false };
    const rows = data || [];
    return { data: rows.map(mapRowToCampusUser), error: null, synced: true };
  } catch (e: any) {
    return { data: [], error: e?.message || 'Failed to load registrations', synced: false };
  }
}

export async function findRegistrationByRollOrMobile(
  rollNo?: string,
  mobile?: string
): Promise<ServiceResult<any>> {
  const session = await getActiveAuthSession();
  if (!session) {
    return { data: null, error: 'Please sign in first.' };
  }

  const cleanRoll = rollNo?.trim().toUpperCase();
  const cleanMobile = mobile?.trim();
  if (!cleanRoll && !cleanMobile) {
    return { data: null, error: 'Roll number or mobile number is required.' };
  }
  if (!hasSupabase()) {
    return { data: null, error: 'No registration found.' };
  }

  try {
    let query = (supabase as any)
      .from('registrations')
      .select('id, role, full_name, roll_no, status, course, year, mobile, email, created_at');
    query = cleanRoll ? query.eq('roll_no', cleanRoll) : query.eq('mobile', cleanMobile);
    const { data, error } = await query.limit(1).maybeSingle();
    if (error || !data) {
      return { data: null, error: 'No registration found.' };
    }
    return { data, error: null };
  } catch {
    return { data: null, error: 'No registration found.' };
  }
}

export async function lookupRollNoByMobile(
  mobile: string
): Promise<ServiceResult<RegistrationLookupResult>> {
  const session = await getActiveAuthSession();
  if (!session) {
    return { data: null, error: 'Please sign in first.' };
  }

  const cleanMobile = mobile.trim();
  if (!hasSupabase()) return { data: null, error: 'Not found.' };

  try {
    const { data, error } = await (supabase as any)
      .from('registrations')
      .select('full_name, roll_no, role, course')
      .eq('mobile', cleanMobile)
      .limit(1)
      .maybeSingle();

    if (error || !data) return { data: null, error: 'Not found.' };
    return {
      data: {
        fullName: data.full_name,
        role: (data.role as UserRole) || 'Student',
        rollNo: data.roll_no,
        course: data.course,
      },
      error: null,
    };
  } catch {
    return { data: null, error: 'Not found.' };
  }
}

export async function checkDuplicateRegistration(
  rollNo: string,
  mobile: string
): Promise<'roll' | 'mobile' | null> {
  const session = await getActiveAuthSession();
  if (!session || !hasSupabase()) return null;

  const cleanRoll = rollNo.trim().toUpperCase();
  const cleanMobile = mobile.trim();

  try {
    const { data: existingRoll } = await (supabase as any)
      .from('registrations')
      .select('id')
      .eq('roll_no', cleanRoll)
      .limit(1)
      .maybeSingle();
    if (existingRoll) return 'roll';

    const { data: existingMobile } = await (supabase as any)
      .from('registrations')
      .select('id')
      .eq('mobile', cleanMobile)
      .limit(1)
      .maybeSingle();
    if (existingMobile) return 'mobile';
    return null;
  } catch {
    return null;
  }
}

export async function createRegistration(payload: {
  role: UserRole;
  fullName: string;
  rollNo: string;
  course: string;
  year: string;
  mobile: string;
  email: string;
  status: VerificationStatus;
}): Promise<ServiceResult<any>> {
  const session = await getActiveAuthSession();
  if (!session) {
    return { data: null, error: 'Sign up / sign in with email and password first.', synced: false };
  }
  if (!hasSupabase()) {
    return { data: null, error: 'Supabase not configured.', synced: false };
  }

  const safeRole: UserRole = payload.role === 'Faculty' ? 'Faculty' : 'Student';
  const cloudPayload = {
    auth_user_id: session.user.id,
    role: safeRole,
    full_name: payload.fullName.trim(),
    roll_no: payload.rollNo.trim().toUpperCase(),
    course: payload.course.trim(),
    year: payload.year.trim(),
    mobile: payload.mobile.trim(),
    email: session.user.email || payload.email.trim().toLowerCase(),
    status: 'Pending' as VerificationStatus,
  };

  try {
    const { data, error } = await (supabase as any)
      .from('registrations')
      .insert([cloudPayload])
      .select('id, role, full_name, roll_no, status, course, year, mobile, email, created_at')
      .single();

    if (error || !data) {
      return { data: null, error: error?.message || 'Registration failed', synced: false };
    }
    return { data, error: null, synced: true };
  } catch (e: any) {
    return { data: null, error: e?.message || 'Registration failed', synced: false };
  }
}

export async function updateRegistrationStatus(
  userId: string,
  status: 'Verified' | 'Pending' | 'Blocked'
): Promise<ServiceResult<boolean>> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) return { data: false, error: 'Admin permission required.', synced: false };
  if (!hasSupabase()) return { data: false, error: 'Supabase not configured.', synced: false };

  try {
    const { error } = await (supabase as any).from('registrations').update({ status }).eq('id', userId);
    return { data: !error, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: false, error: e?.message || 'Cloud update failed', synced: false };
  }
}

export async function deleteRegistrationFromCloud(userId: string): Promise<ServiceResult<boolean>> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) return { data: false, error: 'Admin permission required.', synced: false };
  if (!hasSupabase()) return { data: false, error: 'Supabase not configured.', synced: false };

  try {
    const { error } = await (supabase as any).from('registrations').delete().eq('id', userId);
    return { data: !error, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: false, error: e?.message || 'Cloud delete failed', synced: false };
  }
}

export async function fetchCloudModules(limit = 50): Promise<{
  posts: FeedPost[] | null;
  notices: CampusNotice[] | null;
  resources: StudyResourceRecord[] | null;
  error: string | null;
}> {
  const localPosts = await readLocalList<FeedPost>(STORAGE_KEYS.posts);
  const localNotices = await readLocalList<CampusNotice>(STORAGE_KEYS.notices);
  const localResources = await readLocalList<StudyResourceRecord>(STORAGE_KEYS.resources);

  const fallback = {
    posts: localPosts.length > 0 ? localPosts : null,
    notices: localNotices.length > 0 ? localNotices : null,
    resources: localResources.length > 0 ? localResources : null,
    error: null as string | null,
  };

  if (!hasSupabase()) return fallback;

  try {
    const [postsRes, noticesRes, resRes] = await Promise.all([
      (supabase as any).from('posts').select('*').order('created_at', { ascending: false }).limit(limit),
      (supabase as any).from('notices').select('*').order('created_at', { ascending: false }).limit(limit),
      (supabase as any).from('resources').select('*').limit(limit),
    ]);

    const firstError = postsRes.error?.message || noticesRes.error?.message || resRes.error?.message || null;

    const posts =
      !postsRes.error && Array.isArray(postsRes.data) && postsRes.data.length > 0
        ? postsRes.data.map((p: any) => ({
            id: String(p.id),
            authorId: p.author_id || '',
            authorName: p.author_name || 'Campus Member',
            authorRole: (p.author_role as UserRole) || 'Student',
            departmentOrCourse: p.department_or_course || '',
            tag: p.tag || 'Campus Update',
            content: p.content || '',
            createdAt: p.created_at || 'Just now',
            likes: Number(p.likes) || 0,
            comments: Array.isArray(p.comments) ? p.comments : [],
            reported: Boolean(p.reported),
            reportReason: p.report_reason,
          }))
        : fallback.posts;

    const notices =
      !noticesRes.error && Array.isArray(noticesRes.data) && noticesRes.data.length > 0
        ? noticesRes.data.map((n: any) => ({
            id: String(n.id),
            title: n.title || '',
            category: n.category || 'Circular',
            targetDepartment: n.target_department || 'All',
            body: n.body || '',
            postedBy: n.posted_by || 'Admin',
            createdAt: n.created_at || 'Today',
          }))
        : fallback.notices;

    const resources: StudyResourceRecord[] | null =
      !resRes.error && Array.isArray(resRes.data) && resRes.data.length > 0
        ? resRes.data.map((r: any) => {
            const url = r.file_url || r.resource_url || '';
            return {
              id: String(r.id),
              title: r.title || '',
              subject: r.subject || '',
              course: r.course || '',
              yearSem: r.year_sem || '',
              resourceType: r.resource_type || 'Notes',
              resourceUrl: url,
              fileUrl: url,
              file_url: url,
              uploadedBy: r.uploaded_by || 'Student',
            };
          })
        : fallback.resources;

    return { posts, notices, resources, error: firstError };
  } catch (e: any) {
    return { ...fallback, error: e?.message || 'Cloud sync failed' };
  }
}

export async function insertPost(post: FeedPost): Promise<ServiceResult<boolean>> {
  const session = await getActiveAuthSession();
  if (!session) return { data: false, error: 'Please sign in to post.', synced: false };

  const current = await readLocalList<FeedPost>(STORAGE_KEYS.posts);
  await writeLocalList(STORAGE_KEYS.posts, [post, ...current]);
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('posts').insert([
      {
        id: post.id,
        author_id: session.user.id,
        author_name: post.authorName,
        author_role: post.authorRole,
        department_or_course: post.departmentOrCourse,
        tag: post.tag,
        content: post.content,
        created_at: post.createdAt,
        likes: post.likes,
        reported: post.reported,
        comments: post.comments,
      },
    ]);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Saved locally', synced: false };
  }
}

export async function updatePostInCloud(postId: string, content: string, tag: string): Promise<ServiceResult<boolean>> {
  const current = await readLocalList<FeedPost>(STORAGE_KEYS.posts);
  await writeLocalList(
    STORAGE_KEYS.posts,
    current.map((p) => (String(p.id) === String(postId) ? { ...p, content, tag: tag as any } : p))
  );
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('posts').update({ content, tag }).eq('id', postId);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Cloud update failed', synced: false };
  }
}

export async function updatePostComments(postId: string, comments: CommentItem[]): Promise<void> {
  const current = await readLocalList<FeedPost>(STORAGE_KEYS.posts);
  await writeLocalList(
    STORAGE_KEYS.posts,
    current.map((p) => (String(p.id) === String(postId) ? { ...p, comments } : p))
  );
  if (!hasSupabase()) return;
  try {
    await (supabase as any).from('posts').update({ comments }).eq('id', postId);
  } catch {
    // ignore
  }
}

export async function flagPostInCloud(postId: string, reason: string): Promise<void> {
  const current = await readLocalList<FeedPost>(STORAGE_KEYS.posts);
  await writeLocalList(
    STORAGE_KEYS.posts,
    current.map((p) =>
      String(p.id) === String(postId) ? { ...p, reported: true, reportReason: reason } : p
    )
  );
  if (!hasSupabase()) return;
  try {
    await (supabase as any).from('posts').update({ reported: true, report_reason: reason }).eq('id', postId);
  } catch {
    // ignore
  }
}

export async function deletePostFromCloud(postId: string): Promise<ServiceResult<boolean>> {
  const current = await readLocalList<FeedPost>(STORAGE_KEYS.posts);
  await writeLocalList(
    STORAGE_KEYS.posts,
    current.filter((p) => String(p.id) !== String(postId))
  );
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('posts').delete().eq('id', postId);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Cloud delete failed', synced: false };
  }
}

export async function insertNotice(notice: CampusNotice): Promise<ServiceResult<boolean>> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) return { data: false, error: 'Admin permission required.', synced: false };

  const current = await readLocalList<CampusNotice>(STORAGE_KEYS.notices);
  await writeLocalList(STORAGE_KEYS.notices, [notice, ...current]);
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('notices').insert([
      {
        id: notice.id,
        title: notice.title,
        category: notice.category,
        target_department: notice.targetDepartment,
        body: notice.body,
        posted_by: notice.postedBy,
        created_at: notice.createdAt,
      },
    ]);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Saved locally', synced: false };
  }
}

export async function updateNoticeInCloud(
  noticeId: string,
  payload: { title: string; category: NoticeCategory; targetDepartment: string; body: string }
): Promise<ServiceResult<boolean>> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) return { data: false, error: 'Admin permission required.', synced: false };

  const current = await readLocalList<CampusNotice>(STORAGE_KEYS.notices);
  await writeLocalList(
    STORAGE_KEYS.notices,
    current.map((n) => (String(n.id) === String(noticeId) ? { ...n, ...payload } : n))
  );
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any)
      .from('notices')
      .update({
        title: payload.title,
        category: payload.category,
        target_department: payload.targetDepartment,
        body: payload.body,
      })
      .eq('id', noticeId);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Cloud update failed', synced: false };
  }
}

export async function deleteNoticeFromCloud(noticeId: string): Promise<ServiceResult<boolean>> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) return { data: false, error: 'Admin permission required.', synced: false };

  const current = await readLocalList<CampusNotice>(STORAGE_KEYS.notices);
  await writeLocalList(
    STORAGE_KEYS.notices,
    current.filter((n) => String(n.id) !== String(noticeId))
  );
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('notices').delete().eq('id', noticeId);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Cloud delete failed', synced: false };
  }
}

export async function insertResource(resource: StudyResourceRecord): Promise<ServiceResult<boolean>> {
  const session = await getActiveAuthSession();
  if (!session) return { data: false, error: 'Please sign in to upload.', synced: false };

  const finalUrl = resource.file_url || resource.fileUrl || resource.resourceUrl || '';
  const recordToSave: StudyResourceRecord = {
    ...resource,
    resourceUrl: finalUrl,
    fileUrl: finalUrl,
    file_url: finalUrl,
  };

  const current = await readLocalList<StudyResourceRecord>(STORAGE_KEYS.resources);
  await writeLocalList(STORAGE_KEYS.resources, [recordToSave, ...current]);
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('resources').insert([
      {
        id: resource.id,
        title: resource.title,
        subject: resource.subject,
        course: resource.course,
        year_sem: resource.yearSem,
        resource_type: resource.resourceType,
        resource_url: finalUrl || null,
        file_url: finalUrl || null,
        uploaded_by: resource.uploadedBy,
      },
    ]);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Saved locally', synced: false };
  }
}

export async function deleteResourceStorageObject(fileUrl?: string): Promise<void> {
  if (!hasSupabase() || !fileUrl) return;
  try {
    const marker = '/object/public/resources-files/';
    const idx = fileUrl.indexOf(marker);
    if (idx === -1) return;
    const objectPath = decodeURIComponent(fileUrl.slice(idx + marker.length).split('?')[0]);
    if (!objectPath) return;
    await (supabase as any).storage.from('resources-files').remove([objectPath]);
  } catch {
    // ignore storage cleanup errors
  }
}

export async function deleteResourceFromCloud(id: string, fileUrl?: string): Promise<ServiceResult<boolean>> {
  const current = await readLocalList<StudyResourceRecord>(STORAGE_KEYS.resources);
  await writeLocalList(
    STORAGE_KEYS.resources,
    current.filter((item) => String(item.id) !== String(id))
  );
  await deleteResourceStorageObject(fileUrl);
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('resources').delete().eq('id', id);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Cloud delete failed', synced: false };
  }
}

export async function fetchEventsFromCloud(limit = 50): Promise<EventRecord[] | null> {
  const local = await readLocalList<EventRecord>(STORAGE_KEYS.events);
  if (!hasSupabase()) return local.length > 0 ? local : null;
  try {
    const { data, error } = await (supabase as any).from('events').select('*').limit(limit);
    if (error || !Array.isArray(data) || data.length === 0) return local.length > 0 ? local : null;
    const mapped: EventRecord[] = data.map((ev: any) => ({
      id: String(ev.id),
      clubName: ev.club_name || '',
      title: ev.title || '',
      date: ev.date || '',
      venue: ev.venue || '',
      description: ev.description || '',
      rsvpUsers: Array.isArray(ev.rsvp_users) ? ev.rsvp_users : [],
    }));
    await writeLocalList(STORAGE_KEYS.events, mapped);
    return mapped;
  } catch {
    return local.length > 0 ? local : null;
  }
}

export async function insertEventToCloud(ev: EventRecord): Promise<ServiceResult<boolean>> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) return { data: false, error: 'Admin permission required.', synced: false };

  const current = await readLocalList<EventRecord>(STORAGE_KEYS.events);
  await writeLocalList(STORAGE_KEYS.events, [ev, ...current]);
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('events').insert([
      {
        id: ev.id,
        club_name: ev.clubName,
        title: ev.title,
        date: ev.date,
        venue: ev.venue,
        description: ev.description,
        rsvp_users: ev.rsvpUsers,
      },
    ]);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Saved locally', synced: false };
  }
}

export async function updateEventInCloud(
  eventId: string,
  payload: { clubName: string; title: string; date: string; venue: string; description: string }
): Promise<ServiceResult<boolean>> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) return { data: false, error: 'Admin permission required.', synced: false };

  const current = await readLocalList<EventRecord>(STORAGE_KEYS.events);
  await writeLocalList(
    STORAGE_KEYS.events,
    current.map((ev) => (String(ev.id) === String(eventId) ? { ...ev, ...payload } : ev))
  );
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any)
      .from('events')
      .update({
        club_name: payload.clubName,
        title: payload.title,
        date: payload.date,
        venue: payload.venue,
        description: payload.description,
      })
      .eq('id', eventId);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Cloud update failed', synced: false };
  }
}

export async function updateEventRsvpInCloud(eventId: string, rsvpUsers: string[]): Promise<void> {
  const current = await readLocalList<EventRecord>(STORAGE_KEYS.events);
  await writeLocalList(
    STORAGE_KEYS.events,
    current.map((ev) => (String(ev.id) === String(eventId) ? { ...ev, rsvpUsers } : ev))
  );
  if (!hasSupabase()) return;
  try {
    await (supabase as any).from('events').update({ rsvp_users: rsvpUsers }).eq('id', eventId);
  } catch {
    // ignore
  }
}

export async function deleteEventFromCloud(eventId: string): Promise<ServiceResult<boolean>> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) return { data: false, error: 'Admin permission required.', synced: false };

  const current = await readLocalList<EventRecord>(STORAGE_KEYS.events);
  await writeLocalList(
    STORAGE_KEYS.events,
    current.filter((ev) => String(ev.id) !== String(eventId))
  );
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('events').delete().eq('id', eventId);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Cloud delete failed', synced: false };
  }
}

export async function fetchMessagesFromCloud(limit = 100): Promise<GroupMessageRecord[] | null> {
  const local = await readLocalList<GroupMessageRecord>(STORAGE_KEYS.messages);
  if (!hasSupabase()) return local.length > 0 ? local : null;
  try {
    const { data, error } = await (supabase as any).from('group_messages').select('*').limit(limit);
    if (error || !Array.isArray(data) || data.length === 0) return local.length > 0 ? local : null;
    const mapped: GroupMessageRecord[] = data.map((m: any) => ({
      id: String(m.id),
      channel: m.channel || 'General Batch',
      senderName: m.sender_name || 'Student',
      senderRole: (m.sender_role as UserRole) || 'Student',
      text: m.text || '',
      sentAt: m.sent_at || 'Just now',
    }));
    await writeLocalList(STORAGE_KEYS.messages, mapped);
    return mapped;
  } catch {
    return local.length > 0 ? local : null;
  }
}

export async function insertMessageToCloud(msg: GroupMessageRecord): Promise<ServiceResult<boolean>> {
  const session = await getActiveAuthSession();
  if (!session) return { data: false, error: 'Please sign in to send messages.', synced: false };

  const current = await readLocalList<GroupMessageRecord>(STORAGE_KEYS.messages);
  await writeLocalList(STORAGE_KEYS.messages, [...current, msg]);
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('group_messages').insert([
      {
        id: msg.id,
        channel: msg.channel,
        sender_name: msg.senderName,
        sender_role: msg.senderRole,
        text: msg.text,
        sent_at: msg.sentAt,
      },
    ]);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Saved locally', synced: false };
  }
}

export async function deleteMessageFromCloud(messageId: string): Promise<ServiceResult<boolean>> {
  const current = await readLocalList<GroupMessageRecord>(STORAGE_KEYS.messages);
  await writeLocalList(
    STORAGE_KEYS.messages,
    current.filter((m) => String(m.id) !== String(messageId))
  );
  if (!hasSupabase()) return { data: true, error: null, synced: false };
  try {
    const { error } = await (supabase as any).from('group_messages').delete().eq('id', messageId);
    return { data: true, error: error?.message || null, synced: !error };
  } catch (e: any) {
    return { data: true, error: e?.message || 'Cloud delete failed', synced: false };
  }
}

export async function insertAuditLog(actor: string, action: string, target: string): Promise<void> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin || !hasSupabase()) return;
  try {
    await (supabase as any).from('admin_audit_logs').insert([
      {
        id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        actor,
        action,
        target,
        created_at: new Date().toISOString(),
      },
    ]);
  } catch {
    // ignore
  }
}

export async function fetchAuditLogs(limit = 30): Promise<AuditLogRecord[]> {
  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin || !hasSupabase()) return [];
  try {
    const { data, error } = await (supabase as any)
      .from('admin_audit_logs')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(limit);
    if (error || !Array.isArray(data)) return [];
    return data.map((row: any) => ({
      id: String(row.id),
      actor: row.actor || 'Admin',
      action: row.action || '',
      target: row.target || '',
      created_at: row.created_at,
    }));
  } catch {
    return [];
  }
}
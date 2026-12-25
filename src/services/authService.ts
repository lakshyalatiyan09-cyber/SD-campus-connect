import { supabase } from '../supabaseClient';
import type {
  CampusUser,
  UserRole,
  VerificationStatus,
} from '../types/campus';
import type { ServiceResult } from './supabaseService';

export interface SignUpPayload {
  fullName: string;
  rollNo: string;
  course: string;
  year: string;
  mobile: string;
  email: string;
  password: string;
}

const REGISTRATION_COLUMNS =
  'id, auth_user_id, role, full_name, roll_no, course, year, mobile, email, status, created_at';

const hasSupabase = () => Boolean(supabase);

function mapRegistrationToUser(row: any, isAdmin: boolean): CampusUser {
  const role: UserRole = isAdmin ? 'Admin' : row.role === 'Faculty' ? 'Faculty' : 'Student';
  const verificationStatus: VerificationStatus =
    row.status === 'Verified' || row.status === 'Blocked' ? 'Verified' : 'Pending';

  return {
    id: String(row.id),
    role,
    fullName: String(row.full_name || ''),
    collegeIdOrRollNo: String(row.roll_no || ''),
    verificationStatus,
    departmentOrCourse: String(row.course || ''),
    yearOrSem: String(row.year || ''),
    mobile: String(row.mobile || ''),
    email: String(row.email || ''),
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
  };
}
async function checkIsAdminEmail(
  email?: string | null,
  userId?: string | null
): Promise<boolean> {
  if (!hasSupabase() || (!email && !userId)) return false;

  const client = supabase as any;

  if (userId) {
    const { data: byId, error: idErr } = await client
      .from('admin_users')
      .select('user_id')
      .eq('user_id', userId)
      .maybeSingle();

    if (!idErr && byId) return true;
  }

  if (email) {
    const { data: byEmail, error: emailErr } = await client
      .from('admin_users')
      .select('email')
      .ilike('email', email.trim().toLowerCase())
      .maybeSingle();

    if (!emailErr && byEmail) return true;
  }

  return false;
}

export async function signUpWithPassword(
  payload: SignUpPayload
): Promise<ServiceResult<CampusUser>> {
  if (!hasSupabase()) {
    return { data: null, error: 'Supabase client not configured.' };
  }

  const client = supabase as any;
  const cleanEmail = payload.email.trim().toLowerCase();
  const cleanRoll = payload.rollNo.trim().toUpperCase();
  const cleanMobile = payload.mobile.trim();

  const { data: authData, error: authErr } = await client.auth.signUp({
    email: cleanEmail,
    password: payload.password,
  });

  if (authErr || !authData?.user) {
    return { data: null, error: authErr?.message || 'Account creation failed.' };
  }

  const isAdmin = await checkIsAdminEmail(cleanEmail, authData.user.id);
  const role: UserRole = isAdmin ? 'Admin' : 'Student';
  const status: VerificationStatus = isAdmin ? 'Verified' : 'Pending';

  const { data: regRow, error: regErr } = await client
    .from('registrations')
    .insert([
      {
        auth_user_id: authData.user.id,
        role,
        full_name: payload.fullName.trim(),
        roll_no: cleanRoll,
        course: payload.course.trim(),
        year: payload.year.trim(),
        mobile: cleanMobile,
        email: cleanEmail,
        status,
      },
    ])
    .select(REGISTRATION_COLUMNS)
    .single();

  if (regErr || !regRow) {
    return { data: null, error: regErr?.message || 'Profile save nahi ho paaya.' };
  }

  return {
    data: mapRegistrationToUser(regRow, isAdmin),
    error: null,
    synced: true,
  };
}

export async function signInWithPassword(
  email: string,
  password: string
): Promise<ServiceResult<CampusUser>> {
  if (!hasSupabase()) {
    return { data: null, error: 'Supabase client not configured.' };
  }

  const client = supabase as any;
  const cleanEmail = email.trim().toLowerCase();

  const { data: authData, error: authErr } = await client.auth.signInWithPassword({
    email: cleanEmail,
    password,
  });

  if (authErr || !authData?.user) {
    return { data: null, error: authErr?.message || 'Invalid email or password.' };
  }

  const { data: regRow, error: regErr } = await client
    .from('registrations')
    .select(REGISTRATION_COLUMNS)
    .eq('auth_user_id', authData.user.id)
    .maybeSingle();

  if (regErr || !regRow) {
    return { data: null, error: 'Registration profile nahi mila.' };
  }

  if (regRow.status === 'Blocked') {
    await client.auth.signOut();
    return { data: null, error: 'Ye account suspend kar diya gaya hai.' };
  }

  const isAdmin = await checkIsAdminEmail(authData.user.email, authData.user.id);
  return {
    data: mapRegistrationToUser(regRow, isAdmin),
    error: null,
    synced: true,
  };
}

export async function getCurrentVerifiedUser(): Promise<CampusUser | null> {
  if (!hasSupabase()) return null;

  const client = supabase as any;
  const { data: sessionData } = await client.auth.getSession();
  const authUser = sessionData?.session?.user;
  if (!authUser) return null;

  const { data: regRow } = await client
    .from('registrations')
    .select(REGISTRATION_COLUMNS)
    .eq('auth_user_id', authUser.id)
    .maybeSingle();

  if (!regRow || regRow.status === 'Blocked') return null;

  const isAdmin = await checkIsAdminEmail(authUser.email, authUser.id);
  return mapRegistrationToUser(regRow, isAdmin);
}

export async function signOutUser(): Promise<void> {
  if (!hasSupabase()) return;
  await (supabase as any).auth.signOut();
}
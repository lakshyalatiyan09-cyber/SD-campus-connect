export type UserRole = 'Student' | 'Faculty' | 'Admin';
export type VerificationStatus = 'Pending' | 'Verified';
export type PermissionState = 'Not Requested' | 'Granted' | 'Denied';

export interface CampusUser {
  id: string;
  role: UserRole;
  fullName: string;
  collegeIdOrRollNo: string;
  verificationStatus: VerificationStatus;
  departmentOrCourse: string;
  yearOrSem: string;
  mobile: string;
  email: string;
  password: string;
  bio: string;
  skills: string;
  showEmailPublicly: boolean;
  showMobilePublicly: boolean;
  permissions: {
    location: PermissionState;
    camera: PermissionState;
    microphone: PermissionState;
  };
  loggedInAt: string;
  isBlocked: boolean;
}

export interface CommentItem {
  id: string;
  authorName: string;
  authorRole: UserRole;
  text: string;
  createdAt: string;
}

export type PostTag = 'Doubt' | 'Study' | 'Campus Update' | 'Event';
export type NoticeCategory = 'Exam' | 'Holiday' | 'Circular' | 'Urgent';
export type ResourceType = 'Notes' | 'PYQ' | 'Book' | 'Project';
export type LostFoundType = 'LOST' | 'FOUND';
export type ChannelName = 'General Batch' | 'Tech & Coding' | 'Project & Study';

export interface FeedPost {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  departmentOrCourse: string;
  tag: PostTag;
  content: string;
  createdAt: string;
  likes: number;
  comments: CommentItem[];
  reported: boolean;
  reportReason?: string;
}

export interface CampusNotice {
  id: string;
  title: string;
  category: NoticeCategory;
  targetDepartment: string;
  body: string;
  postedBy: string;
  createdAt: string;
}

export interface LostFoundItem {
  id: string;
  type: LostFoundType;
  title: string;
  location: string;
  postedBy: string;
  createdAt: string;
}

export interface StudyResource {
  id: string;
  title: string;
  subject: string;
  course: string;
  yearSem: string;
  resourceType: ResourceType;
  resourceUrl?: string;
  uploadedBy: string;
}

export interface RegistrationLookupResult {
  fullName: string;
  role: UserRole;
  rollNo: string;
  course: string;
}
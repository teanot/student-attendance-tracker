export type TokenStatus = 'ACTIVE' | 'REDEEMED' | 'EXPIRED';

export type UserRole = 'STUDENT' | 'TA' | 'PROFESSOR';

export interface AuthUser {
  email: string;
  name: string;
  role: UserRole;
}

export interface LectureSession {
  lecture_id: string;
  title: string;
  totp_secret: string;
  step_seconds: number;
  valid_for_lab_date: string; // YYYY-MM-DD
  allow_any_date: boolean;
  enforce_roster: boolean;
  is_active: boolean;
  created_by?: string | null;
  created_at: string;
}

export interface PublicLectureSession {
  lecture_id: string;
  title: string;
  step_seconds: number;
  valid_for_lab_date: string;
  allow_any_date: boolean;
  enforce_roster: boolean;
  is_active: boolean;
  created_at: string;
}

export interface RosterEntry {
  student_email: string;
  full_name: string;
  course_code: string;
  created_at: string;
}

export interface AttendanceToken {
  token_id: string;
  student_email: string;
  student_name?: string | null;
  lecture_id: string;
  valid_for_lab_date: string; // YYYY-MM-DD
  status: TokenStatus;
  created_at: string;
  redeemed_at?: string | null;
  redeemed_by?: string | null;
}

export interface ClaimTokenResult {
  ok: boolean;
  token?: AttendanceToken;
  alreadyClaimed?: boolean;
  error?: string;
  code?:
    | 'UNAUTHORIZED'
    | 'DOMAIN_NOT_ALLOWED'
    | 'SESSION_NOT_FOUND'
    | 'SESSION_INACTIVE'
    | 'INVALID_TOTP'
    | 'NOT_IN_ROSTER'
    | 'INTERNAL_ERROR';
}

export interface RedeemTokenResult {
  ok: boolean;
  token?: AttendanceToken;
  message: string;
  code?:
    | 'REDEEMED_OK'
    | 'NOT_FOUND'
    | 'ALREADY_REDEEMED'
    | 'EXPIRED'
    | 'WRONG_DATE'
    | 'UNAUTHORIZED'
    | 'INTERNAL_ERROR';
}

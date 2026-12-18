export type TeacherCheckStatus = '이행완료' | '점수미달' | '확인요청' | '미이행' | '제외';
export type StudentZoneStatus = '미점검' | '진행중' | '완료' | '제외';
export type StudentPcStatus = '이행완료' | '점수미달' | '미이행' | '제외';
export type RemindStage = 'first' | 'second' | 'final';

export function isTeacherNonCompliantStatus(status: TeacherCheckStatus): boolean {
  return status === '미이행' || status === '점수미달';
}

export interface TeacherRecord {
  id: string;
  month?: string;
  ipAddress?: string;
  name: string;
  department: string;
  position?: string;
  pcInfo?: string;
  status: TeacherCheckStatus;
  memo: string;
  updatedAt: string;
  updatedBy?: string;
  proofImage?: string;
  proofFileName?: string;
  remindCount?: number;
  lastRemindedAt?: string;
  lastRemindStage?: RemindStage;
}

export interface TeacherFetchMeta {
  rawTotalCount: number;
  monthMatchedCount: number;
  detectedKey: string | null;
  availableMonths: string[];
  rawMonthSamples: string[];
  responseKeys: string[];
}

export interface TeacherMasterRecord {
  id: string;
  ipAddress: string;
  name: string;
  department?: string;
  position?: string;
  pcInfo?: string;
  defaultStatus: TeacherCheckStatus;
  memo: string;
}

export interface StudentZoneRecord {
  id: string;
  quarter?: string;
  name: string;
  building?: string;
  assignee: string;
  totalCount: number;
  checkedCount: number;
  completedCount?: number;
  status: StudentZoneStatus;
  memo: string;
  updatedAt: string;
}

export interface StudentZoneMasterRecord {
  id: string;
  assignee: string;
  name: string;
  building?: string;
  totalCount: number;
  memo?: string;
}

export interface StudentIpMasterRecord {
  ip: string;
  computerName: string;
  labName: string;
  assignee: string;
}

export interface StudentIpCheckRecord {
  ip: string;
  computerName: string;
  labName: string;
  assignee: string;
  score: number | null;
  status: StudentPcStatus;
  vulnerableItems: string[];
  memo: string;
  updatedAt: string;
  manualOverride?: boolean;
}

export interface DriveBackupRecord {
  id: string;
  fileId?: string;
  driveFileId?: string;
  type: 'permanent' | 'manual' | 'snapshot' | 'auto' | 'daily';
  label: string;
  fileName: string;
  folderPath?: string;
  url?: string;
  createdAt: string;
  sizeText?: string;
  memo?: string;
  reason?: string;
  triggerReason?: string;
  summaryJson?: string | Record<string, unknown>;
  summaryText?: string;
  teacherSummary?: string;
  studentSummary?: string;
  privacySummary?: string;
  month?: string;
  quarter?: string;
  createdBy?: string;
}

export type AuditCategory =
  | '교사망'
  | '학생망'
  | '개인정보'
  | '마스터'
  | '백업/복원'
  | '인증'
  | '시스템';

export interface AuditLogRecord {
  id: string;
  timestamp: string;
  actor: string;
  category: AuditCategory;
  action: string;
  target: string;
  detail: string;
}

export interface MonthlyPrivacySheetRow {
  month: string;
  ip: string;
  teacherName: string;
  unprocessedCount: number;
  completionRate: number;
  matchStatus: string;
  notified: boolean;
  notifiedAt: string;
  resolved: boolean;
  resolvedAt: string;
  note: string;
  updatedAt: string;
}

export interface PrivacyTrackingRecord {
  key: string;
  month: string;
  cleanedName: string;
  computerName: string;
  ipAddress: string;
  unprocessedCount: number;
  completionRate?: number;
  matchStatus?: string;
  sent: boolean;
  sentAt: string;
  resolved: boolean;
  resolvedAt: string;
  memo: string;
  updatedAt: string;
}

export interface WidgetSummaryData {
  app: string;
  month: string;
  quarter: string;
  updatedAt: string;
  teacher: {
    targetCount: number;
    completedCount: number;
    pendingCount: number;
    incompleteCount: number;
    excludedCount: number;
    progressPct: number;
  };
  student: {
    totalCount: number;
    checkedCount: number;
    remainingCount: number;
    zoneCount: number;
    completedZoneCount: number;
    progressPct: number;
  };
}

export interface PingResult {
  ok: boolean;
  app: string;
  timestamp: string;
  message: string;
  demo?: boolean;
  latencyMs?: number;
}

export interface AdminSession {
  authenticated: boolean;
  role: string;
  loggedInAt: string;
}

export const EXCLUSION_REASON_PRESETS = [
  '연가',
  '병가',
  '출장',
  '휴직',
  '공용',
  '퇴직',
  '파견',
  '전출',
] as const;

export const STUDENT_MEMO_PRESETS = [
  '부팅 불가',
  'OS 업데이트 중',
  '전원 미투입',
  '수업 중 재방문',
  '수리 요청',
] as const;

export const ADMIN_TEACHER_STATUS_LIST: TeacherCheckStatus[] = [
  '미이행',
  '점수미달',
  '이행완료',
  '제외',
];

export const TEACHER_STATUS_LIST: TeacherCheckStatus[] = [
  '미이행',
  '점수미달',
  '확인요청',
  '이행완료',
  '제외',
];

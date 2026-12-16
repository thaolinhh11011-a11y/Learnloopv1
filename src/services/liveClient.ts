import type {
  AIAnalysisBundle,
  AIAuditLog,
  ApprovalStatus,
  Classroom,
  DiagnosticAssessment,
  DisruptionRecord,
  KnowledgeId,
  LearningLoopPlan,
  LearningMaterial,
  LearnLoopStore,
  LiveBackupEnvelope,
  LiveIssuedCodeResult,
  LiveParentIssuedCodeResult,
  LiveServerStatus,
  LiveTeacherAccountSummary,
  MascotPersona,
  QuestionItem,
  QuestionResponse,
  StudentProfile,
} from '../types/learnloop';

/**
 * Client gọi API Live trên Express (/api/live/*).
 * - Token xác thực chỉ giữ trong bộ nhớ JS (KHÔNG lưu localStorage/sessionStorage).
 * - Tách biệt hoàn toàn với Demo store.
 */

export interface LiveStudentMeResponse {
  classroom: Classroom;
  student: StudentProfile;
  assessment: DiagnosticAssessment | null;
  loop: LearningLoopPlan | null;
  hasPendingTeacherReview: boolean;
  questions: QuestionItem[];
}

export interface LiveParentMeResponse {
  parent: {
    id: string;
    parentCode: string;
    parentName: string;
    relationship: string;
    studentId: string;
    allowViewAssessment: boolean;
    allowViewLoop: boolean;
    allowViewTeacherComment: boolean;
  };
  classroom: Classroom;
  student: StudentProfile;
  disruption: DisruptionRecord | null;
  assessment: DiagnosticAssessment | null;
  loop: LearningLoopPlan | null;
}

export interface LiveTeacherStateResponse extends LearnLoopStore {
  serverStatus: LiveServerStatus;
}

async function apiJson<T>(
  url: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  let res: Response;
  try {
    res = await fetch(url, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new Error('Không thể kết nối tới máy chủ LearnLoop. Kiểm tra lại mạng và thử lại.');
  }

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error || `Lỗi máy chủ (${res.status}).`);
  }
  return data;
}

export function fetchLiveServerStatus(): Promise<LiveServerStatus> {
  return apiJson<LiveServerStatus>('/api/live/status');
}

export function setupInitialTeacherPasscode(
  input: string | { username?: string; displayName?: string; password: string }
): Promise<{
  token: string;
  status: LiveServerStatus;
  teacher?: LiveTeacherAccountSummary;
}> {
  const body =
    typeof input === 'string'
      ? { password: input, passcode: input }
      : {
          username: input.username,
          displayName: input.displayName,
          password: input.password,
        };
  return apiJson('/api/live/teacher/setup-passcode', {
    method: 'POST',
    body,
  });
}

export function loginLiveTeacher(
  input: string | { username?: string; password: string }
): Promise<{
  token: string;
  status: LiveServerStatus;
  teacher?: LiveTeacherAccountSummary;
}> {
  const body =
    typeof input === 'string'
      ? { password: input, passcode: input }
      : { username: input.username, password: input.password };
  return apiJson('/api/live/teacher/login', {
    method: 'POST',
    body,
  });
}

export function logoutLiveTeacher(token: string): Promise<{ ok: boolean }> {
  return apiJson('/api/live/teacher/logout', {
    method: 'POST',
    token,
  });
}

export function changeLiveTeacherPassword(
  token: string,
  payload: { currentPassword: string; newPassword: string; newUsername?: string }
): Promise<{ ok: boolean; token: string; envOverrideNote?: boolean }> {
  return apiJson('/api/live/teacher/change-password', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function fetchLiveTeacherState(token: string): Promise<LiveTeacherStateResponse> {
  return apiJson('/api/live/teacher/state', { token });
}

export function createLiveTeacherAccount(
  token: string,
  payload: {
    username: string;
    displayName: string;
    password: string;
    assignedClassIds: string[];
  }
): Promise<{ teacher: LiveTeacherAccountSummary }> {
  return apiJson('/api/live/teacher/accounts', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function toggleLiveTeacherAccountStatus(
  token: string,
  teacherId: string,
  status: 'active' | 'disabled'
): Promise<{ teacher: LiveTeacherAccountSummary }> {
  return apiJson(`/api/live/teacher/accounts/${encodeURIComponent(teacherId)}/toggle-status`, {
    method: 'POST',
    token,
    body: { status },
  });
}

export function createLiveClass(
  token: string,
  name: string,
  teacherName?: string
): Promise<{ classroom: Classroom }> {
  return apiJson('/api/live/teacher/classes', {
    method: 'POST',
    token,
    body: { name, teacherName },
  });
}

export function addLiveStudents(
  token: string,
  classId: string,
  students: Array<{ anonymousCode: string; fullName?: string }>
): Promise<{ students: StudentProfile[] }> {
  return apiJson('/api/live/teacher/students', {
    method: 'POST',
    token,
    body: { classId, students },
  });
}

export function archiveLiveStudent(token: string, studentId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/live/teacher/students/${encodeURIComponent(studentId)}/archive`, {
    method: 'POST',
    token,
  });
}

export function issueLiveStudentCode(
  token: string,
  studentId: string,
  expiresHours = 72
): Promise<{ issued: LiveIssuedCodeResult }> {
  return apiJson(`/api/live/teacher/students/${encodeURIComponent(studentId)}/access-code`, {
    method: 'POST',
    token,
    body: { expiresHours },
  });
}

export function issueLiveClassCodes(
  token: string,
  classId: string,
  onlyMissing = true,
  expiresHours = 72
): Promise<{ issued: LiveIssuedCodeResult[] }> {
  return apiJson(`/api/live/teacher/classes/${encodeURIComponent(classId)}/issue-codes`, {
    method: 'POST',
    token,
    body: { onlyMissing, expiresHours },
  });
}

export function toggleLiveStudentCode(
  token: string,
  studentId: string,
  status: 'active' | 'disabled'
): Promise<{ ok: boolean }> {
  return apiJson(`/api/live/teacher/students/${encodeURIComponent(studentId)}/toggle-code`, {
    method: 'POST',
    token,
    body: { status },
  });
}

export function revokeLiveStudentCode(token: string, studentId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/live/teacher/students/${encodeURIComponent(studentId)}/revoke-code`, {
    method: 'POST',
    token,
  });
}

// ============ TEACHER PARENT MANAGEMENT ============

export function createLiveParentAccount(
  token: string,
  payload: {
    studentId: string;
    parentName: string;
    relationship: string;
    parentCode?: string;
    allowViewAssessment?: boolean;
    allowViewLoop?: boolean;
    allowViewTeacherComment?: boolean;
    expiresHours?: number;
  }
): Promise<{ issued: LiveParentIssuedCodeResult }> {
  return apiJson('/api/live/teacher/parents', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function issueLiveParentCode(
  token: string,
  parentId: string,
  expiresHours = 168
): Promise<{ issued: LiveParentIssuedCodeResult }> {
  return apiJson(`/api/live/teacher/parents/${encodeURIComponent(parentId)}/access-code`, {
    method: 'POST',
    token,
    body: { expiresHours },
  });
}

export function revokeLiveParentCode(token: string, parentId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/live/teacher/parents/${encodeURIComponent(parentId)}/revoke-code`, {
    method: 'POST',
    token,
  });
}

export function toggleLiveParentStatus(
  token: string,
  parentId: string,
  status: 'active' | 'disabled'
): Promise<{ ok: boolean }> {
  return apiJson(`/api/live/teacher/parents/${encodeURIComponent(parentId)}/toggle-status`, {
    method: 'POST',
    token,
    body: { status },
  });
}

export function updateLiveParentPermissions(
  token: string,
  parentId: string,
  permissions: {
    allowViewAssessment?: boolean;
    allowViewLoop?: boolean;
    allowViewTeacherComment?: boolean;
  }
): Promise<{ ok: boolean }> {
  return apiJson(`/api/live/teacher/parents/${encodeURIComponent(parentId)}/permissions`, {
    method: 'PUT',
    token,
    body: permissions,
  });
}

export function assignLiveDiagnostic(
  token: string,
  payload: {
    studentIds?: string[];
    onlyUnassigned?: boolean;
    startDate?: string;
    endDate?: string;
    sessionsMissed?: number;
    lessonTitle?: string;
    disruptionType?: DisruptionRecord['disruptionType'];
    teacherNote?: string;
    knowledgeIds?: KnowledgeId[];
  }
): Promise<{ assignedCount: number }> {
  return apiJson('/api/live/teacher/assign-diagnostic', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function approveLiveQuestion(
  token: string,
  questionId: string,
  approvalStatus: ApprovalStatus
): Promise<{ ok: boolean }> {
  return apiJson(`/api/live/teacher/questions/${encodeURIComponent(questionId)}/approve`, {
    method: 'POST',
    token,
    body: { approvalStatus },
  });
}

export function addLiveQuestion(token: string, question: QuestionItem): Promise<{ ok: boolean }> {
  return apiJson('/api/live/teacher/questions', {
    method: 'POST',
    token,
    body: question,
  });
}

export function saveLiveMaterial(
  token: string,
  payload: {
    material?: LearningMaterial;
    draftQuestion?: QuestionItem;
    aiLog?: AIAuditLog;
  }
): Promise<{ ok: boolean }> {
  return apiJson('/api/live/teacher/materials', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function approveLiveMaterial(token: string, materialId: string): Promise<{ ok: boolean }> {
  return apiJson(`/api/live/teacher/materials/${encodeURIComponent(materialId)}/approve`, {
    method: 'POST',
    token,
  });
}

export function confirmLiveEssay(
  token: string,
  assessmentId: string,
  questionId: string,
  confirmedCorrect: boolean
): Promise<{ assessment: DiagnosticAssessment }> {
  return apiJson(`/api/live/teacher/assessments/${encodeURIComponent(assessmentId)}/confirm-essay`, {
    method: 'POST',
    token,
    body: { questionId, confirmedCorrect },
  });
}

export function saveLiveAIAnalysisDraft(
  token: string,
  payload: {
    bundle: AIAnalysisBundle;
    draftLoop: LearningLoopPlan;
    aiLog: AIAuditLog;
  }
): Promise<{ ok: boolean }> {
  return apiJson('/api/live/teacher/analyses', {
    method: 'POST',
    token,
    body: payload,
  });
}

export function updateLiveTeacherLoop(
  token: string,
  loopId: string,
  loopPatch: Partial<LearningLoopPlan>
): Promise<{ loop: LearningLoopPlan }> {
  return apiJson(`/api/live/teacher/loops/${encodeURIComponent(loopId)}`, {
    method: 'PUT',
    token,
    body: loopPatch,
  });
}

export function fetchLiveBackupEnvelope(token: string): Promise<LiveBackupEnvelope> {
  return apiJson('/api/live/teacher/backup', { token });
}

export function importLiveBackupEnvelope(
  token: string,
  envelope: LiveBackupEnvelope
): Promise<{
  ok: boolean;
  summary: { studentCount: number; assessmentCount: number; loopCount: number };
}> {
  return apiJson('/api/live/teacher/import', {
    method: 'POST',
    token,
    body: envelope,
  });
}

// ============ STUDENT LIVE CLIENT ============

export function loginLiveStudent(
  anonymousCode: string,
  accessCode: string,
  className?: string
): Promise<{ token: string; student: StudentProfile }> {
  return apiJson('/api/live/student/login', {
    method: 'POST',
    body: { anonymousCode, accessCode, className },
  });
}

export function logoutLiveStudent(token: string): Promise<{ ok: boolean }> {
  return apiJson('/api/live/student/logout', {
    method: 'POST',
    token,
  });
}

export function fetchLiveStudentMe(token: string): Promise<LiveStudentMeResponse> {
  return apiJson('/api/live/student/me', { token });
}

export function updateLiveStudentPersona(
  token: string,
  persona: MascotPersona
): Promise<{ ok: boolean }> {
  return apiJson('/api/live/student/persona', {
    method: 'PUT',
    token,
    body: { persona },
  });
}

function toAnswerPayload(responses: QuestionResponse[]) {
  return responses.map((r) => ({
    questionId: r.questionId,
    studentAnswer: r.studentAnswer,
    timeSpentSec: r.timeSpentSec,
  }));
}

export function saveLiveDiagnosticDraft(
  token: string,
  assessmentId: string,
  responses: QuestionResponse[]
): Promise<{ ok: boolean }> {
  return apiJson('/api/live/student/diagnostic/draft', {
    method: 'POST',
    token,
    body: { assessmentId, answers: toAnswerPayload(responses) },
  });
}

export function submitLiveDiagnostic(
  token: string,
  assessmentId: string,
  responses: QuestionResponse[]
): Promise<{ assessment: DiagnosticAssessment; student: StudentProfile }> {
  return apiJson('/api/live/student/diagnostic/submit', {
    method: 'POST',
    token,
    body: { assessmentId, answers: toAnswerPayload(responses) },
  });
}

export function completeLivePracticeStep(
  token: string,
  loopId: string,
  stepId: string,
  responses: QuestionResponse[]
): Promise<{ loop: LearningLoopPlan; student: StudentProfile }> {
  return apiJson('/api/live/student/practice/complete', {
    method: 'POST',
    token,
    body: { loopId, stepId, answers: toAnswerPayload(responses) },
  });
}

export function submitLiveReassessmentStep(
  token: string,
  loopId: string,
  stepId: string,
  responses: QuestionResponse[]
): Promise<{ loop: LearningLoopPlan; student: StudentProfile }> {
  return apiJson('/api/live/student/reassessment/submit', {
    method: 'POST',
    token,
    body: { loopId, stepId, answers: toAnswerPayload(responses) },
  });
}

// ============ PARENT LIVE CLIENT ============

export function loginLiveParent(
  identifier: string,
  accessCode: string
): Promise<{
  token: string;
  parent: {
    id: string;
    parentCode: string;
    parentName: string;
    relationship: string;
    studentId: string;
  };
}> {
  return apiJson('/api/live/parent/login', {
    method: 'POST',
    body: { identifier, accessCode },
  });
}

export function logoutLiveParent(token: string): Promise<{ ok: boolean }> {
  return apiJson('/api/live/parent/logout', {
    method: 'POST',
    token,
  });
}

export function fetchLiveParentMe(token: string): Promise<LiveParentMeResponse> {
  return apiJson('/api/live/parent/me', { token });
}

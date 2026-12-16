export type UserRole = 'student' | 'teacher' | 'parent';

export type KnowledgeId =
  | 'TP-01'
  | 'TP-02'
  | 'TP-03'
  | 'TP-04'
  | 'TP-05'
  | 'TP-06'
  | 'TP-07'
  | 'TP-08';

export type SubjectName = 'Toán' | 'Tiếng Việt' | 'Khoa học' | 'Lịch sử và Địa lí';

export type MascotPersona = 'minh_nam' | 'an_nu';

export type MascotSceneKey =
  | 'chao'
  | 'lambai'
  | 'bongda'
  | 'docsach'
  | 'nangcup'
  | 'vetranh'
  | 'maytinh'
  | 'thuyettrinh'
  | 'anmung';

export type QuestionType =
  | 'mcq'
  | 'true_false'
  | 'fill_blank'
  | 'matching'
  | 'ordering'
  | 'word_problem'
  | 'short_essay';

export type QuestionLevel = 'nhận_biết' | 'thông_hiểu' | 'vận_dụng';
export type QuestionPhase = 'diagnostic' | 'practice' | 'reassessment';
export type ApprovalStatus = 'approved' | 'pending';

export type LoopStepStatus =
  | 'ai_draft'
  | 'pending_review'
  | 'approved'
  | 'needs_revision'
  | 'in_progress'
  | 'pending_confirmation'
  | 'completed';

export type NodeMasteryStatus =
  | 'mastered'
  | 'needs_reinforcement'
  | 'priority_support'
  | 'insufficient_data';

export type DisruptionType =
  | 'nghỉ_học'
  | 'kỳ_nghỉ'
  | 'chuyển_lớp'
  | 'gián_đoạn_khác';

export interface KnowledgeNode {
  id: KnowledgeId;
  order: number;
  shortTitle: string;
  title: string;
  subject: 'Toán lớp 5';
  topic: 'Số thập phân';
  curriculumRequirement: string;
  prerequisites: KnowledgeId[];
  summary: string;
  workedExample: string;
  materialTitle: string;
  materialBody: string;
  mapPosition: { x: number; y: number };
}

export interface LearningMaterial {
  id: string;
  knowledgeId: KnowledgeId;
  subject: SubjectName;
  title: string;
  format: 'văn_bản' | 'PDF' | 'DOCX' | 'hình_ảnh';
  contentText: string;
  aiSummaryDraft?: string;
  approvalStatus: ApprovalStatus;
  createdAt: string;
  isDemoData: boolean;
}

export interface QuestionItem {
  id: string;
  knowledgeId: KnowledgeId;
  subject?: SubjectName;
  phase: QuestionPhase;
  level: QuestionLevel;
  type: QuestionType;
  prompt: string;
  options?: string[];
  /** Dành cho ghép nối (mỗi cặp dạng "Trái => Phải") hoặc sắp xếp (thứ tự đúng) */
  matchingPairs?: { left: string; right: string }[];
  orderingItems?: string[];
  correctAnswer: string;
  acceptedVariants?: string[];
  solution: string;
  teacherApprovedHint: string;
  commonMistake: string;
  approvalStatus: ApprovalStatus;
}

export interface Classroom {
  id: string;
  name: string;
  grade: string;
  school: string;
  academicYear: string;
  teacherId: string;
  teacherName: string;
  assignedSubjects: SubjectName[];
  archived?: boolean;
}

export interface ParentLink {
  id: string;
  parentId: string;
  parentName: string;
  studentId: string;
  relationship: string;
  verified: boolean;
}

export interface StudentProfile {
  id: string;
  anonymousCode: string;
  fullName: string;
  classId: string;
  className: string;
  loopiPersona: MascotPersona;
  stars: number;
  puzzlePieces: number;
  badges: string[];
  archived?: boolean;
  isDemoData: boolean;
}

export interface DisruptionRecord {
  id: string;
  studentId: string;
  classId: string;
  startDate: string;
  endDate: string;
  sessionsMissed: number;
  subject: SubjectName;
  topic: string;
  lessonTitle: string;
  knowledgeIds: KnowledgeId[];
  curriculumRequirement: string;
  materialsNote: string;
  teacherNote: string;
  disruptionType: DisruptionType;
  createdAt: string;
}

export interface QuestionResponse {
  questionId: string;
  knowledgeId: KnowledgeId;
  studentAnswer: string;
  isBlank: boolean;
  isCorrect: boolean | null;
  needsTeacherReview: boolean;
  teacherConfirmedCorrect?: boolean;
  aiEssayCommentDraft?: string;
  timeSpentSec: number;
}

export interface KnowledgeScoreSummary {
  knowledgeId: KnowledgeId;
  correctCount: number;
  totalCount: number;
  answeredCount: number;
  blankCount: number;
  wrongCount: number;
  essayPendingCount: number;
  insufficientEvidence: boolean;
  masteryStatus: NodeMasteryStatus;
}

export interface DiagnosticAssessment {
  id: string;
  studentId: string;
  disruptionId: string;
  title: string;
  knowledgeIds: KnowledgeId[];
  questionIds: string[];
  status: 'assigned' | 'in_progress' | 'submitted';
  responses: QuestionResponse[];
  knowledgeBreakdown: KnowledgeScoreSummary[];
  totalCorrect: number;
  totalQuestions: number;
  startedAt?: string;
  submittedAt?: string;
  isDemoData: boolean;
}

export interface AINodeAnalysis {
  summary: string;
  knowledgeId: KnowledgeId;
  evidence: string[];
  correctCount: number;
  totalCount: number;
  observedErrors: string[];
  possibleMisconceptions: string[];
  confidenceLevel: 'cao' | 'trung_bình' | 'thấp';
  insufficientEvidence: boolean;
  prerequisiteKnowledge: KnowledgeId[];
  priority: 'ưu_tiên_cao' | 'củng_cố' | 'duy_trì';
  recommendedTasks: string[];
  estimatedDuration: string;
  completionCriteria: string;
  teacherReviewNotes: string;
}

export interface AIAnalysisBundle {
  id: string;
  studentId: string;
  anonymousCode: string;
  assessmentId: string;
  createdAt: string;
  source: 'gemini_api' | 'rule_fallback' | 'pre_saved_demo';
  model: string;
  promptVersion: string;
  latencyMs: number;
  overallSummary: string;
  nodeAnalyses: AINodeAnalysis[];
  teacherConfirmed: boolean;
  isDemoData: boolean;
}

export interface LoopTaskStep {
  id: string;
  order: number;
  knowledgeId: KnowledgeId;
  title: string;
  reason: string;
  prerequisites: KnowledgeId[];
  summary: string;
  workedExample: string;
  practiceQuestionIds: string[];
  reassessmentQuestionIds: string[];
  teacherApprovedHint: string;
  estimatedMinutes: number;
  completionCriteria: string;
  minCorrectRequired: number;
  practiceCompleted: boolean;
  practiceCorrect: number;
  practiceTotal: number;
  reassessmentResponses: QuestionResponse[];
  reassessmentCorrect?: number;
  reassessmentTotal?: number;
  beforeCorrect: number;
  beforeTotal: number;
}

export interface LearningLoopPlan {
  id: string;
  studentId: string;
  disruptionId: string;
  assessmentId: string;
  analysisId: string;
  title: string;
  status: LoopStepStatus;
  dueDate: string;
  steps: LoopTaskStep[];
  teacherComment: string;
  parentNote: string;
  cycleNumber: number;
  updatedAt: string;
  history: {
    timestamp: string;
    actorRole: UserRole | 'ai';
    action: string;
    detail: string;
  }[];
  isDemoData: boolean;
}

export type AIErrorCategory =
  | 'config_error'
  | 'quota_exceeded'
  | 'network_error'
  | 'server_error'
  | 'rate_limited';

export interface AIAuditLog {
  id: string;
  timestamp: string;
  model: string;
  promptVersion: string;
  task: 'diagnostic_analysis' | 'loop_generation' | 'teacher_hint_draft' | 'material_summary' | 'essay_feedback';
  anonymousStudentCode: string;
  status: 'success' | 'fallback' | 'timeout' | 'error' | 'rate_limited';
  errorCategory?: AIErrorCategory;
  httpStatus?: number;
  latencyMs: number;
  source: 'gemini_api' | 'rule_fallback' | 'pre_saved_demo';
  reviewStatus: 'chưa_duyệt' | 'đã_duyệt' | 'đã_chỉnh_sửa';
  summary: string;
  isDemoData: boolean;
}

export type SurveyCategory =
  | 'trước_triển_khai'
  | 'sau_trải_nghiệm'
  | 'phản_hồi_giáo_viên'
  | 'phản_hồi_phụ_huynh';

export type SurveyQuestionType = 'single' | 'multiple' | 'scale' | 'short' | 'open';

export interface SurveyQuestion {
  id: string;
  type: SurveyQuestionType;
  prompt: string;
  options?: string[];
  required: boolean;
}

export interface Survey {
  id: string;
  title: string;
  category: SurveyCategory;
  targetAudience: 'học_sinh' | 'giáo_viên' | 'phụ_huynh';
  allowAnonymous: boolean;
  status: 'nháp' | 'đang_mở' | 'đã_đóng';
  startDate: string;
  endDate: string;
  questions: SurveyQuestion[];
  createdAt: string;
  isDemoData: boolean;
}

export interface SurveyResponse {
  id: string;
  surveyId: string;
  respondentLabel: string;
  isAnonymous: boolean;
  answers: Record<string, string | string[] | number>;
  submittedAt: string;
  isDemoData: boolean;
}

export interface EvidencePhoto {
  id: string;
  title: string;
  activityType: string;
  className: string;
  subject: SubjectName;
  date: string;
  caption: string;
  dataUrl: string;
  uploadedBy: string;
}

export interface TimeComparisonRecord {
  id: string;
  date: string;
  teacherLabel: string;
  conventionalPrepMinutes: number;
  learnLoopPrepMinutes: number;
  aiReviewMinutes: number;
  suitabilityRating: number; // 1-5
  feedback: string;
  limitations: string;
  recommendations: string;
}

export interface SystemAuditLog {
  id: string;
  timestamp: string;
  actorRole: UserRole;
  actorId: string;
  action: string;
  targetId: string;
  allowed: boolean;
  detail: string;
}

export interface SessionContext {
  userId: string;
  role: UserRole;
  displayName: string;
  assignedClassIds: string[];
  linkedStudentIds: string[];
  studentId?: string;
}

export type LiveAccessCodeStatus = 'none' | 'active' | 'revoked' | 'disabled' | 'expired';

export interface LiveStudentCodeSummary {
  studentId: string;
  anonymousCode: string;
  fullName: string;
  className: string;
  accessCodePrefix?: string;
  accessCodeStatus: LiveAccessCodeStatus;
  accessCodeIssuedAt?: string;
  accessCodeExpiresAt?: string;
}

export interface LiveIssuedCodeResult {
  studentId: string;
  anonymousCode: string;
  fullName: string;
  accessCode: string;
  expiresAt: string;
}

export interface LiveTeacherAccountSummary {
  id: string;
  username: string;
  displayName: string;
  assignedClassIds: string[];
  status: 'active' | 'disabled';
  isPrimary?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LiveParentAccountSummary {
  id: string;
  parentCode: string;
  parentName: string;
  relationship: string;
  studentId: string;
  studentAnonymousCode: string;
  studentFullName: string;
  classId: string;
  className: string;
  status: 'active' | 'disabled' | 'revoked';
  accessCodePrefix?: string;
  accessCodeStatus: LiveAccessCodeStatus;
  accessCodeIssuedAt?: string;
  accessCodeExpiresAt?: string;
  allowViewAssessment: boolean;
  allowViewLoop: boolean;
  allowViewTeacherComment: boolean;
}

export interface LiveParentIssuedCodeResult {
  parentId: string;
  parentCode: string;
  parentName: string;
  studentAnonymousCode: string;
  studentFullName: string;
  accessCode: string;
  expiresAt: string;
}

export interface LiveServerStatus {
  mode: 'express_live';
  instanceId: string;
  bootedAt: string;
  lastSavedAt: string;
  lastBackupAt: string | null;
  teacherPasscodeConfigured: boolean;
  requiresInitialSetup: boolean;
  hasLegacyPasscodeOnly?: boolean;
  teacherAccountsCount?: number;
  studentCount: number;
  parentCount?: number;
  classCount: number;
}

export interface LiveBackupEnvelope {
  schemaVersion: 'learnloop-live-v1';
  exportedAt: string;
  instanceId: string;
  note: string;
  data: {
    classroom: Classroom;
    classrooms: Classroom[];
    students: StudentProfile[];
    disruptions: DisruptionRecord[];
    materials: LearningMaterial[];
    questions: QuestionItem[];
    assessments: DiagnosticAssessment[];
    analyses: AIAnalysisBundle[];
    loops: LearningLoopPlan[];
    aiLogs: AIAuditLog[];
    auditLogs: SystemAuditLog[];
  };
}

export interface LearnLoopStore {
  mode: 'demo' | 'live';
  activeRole: UserRole;
  activeStudentId: string;
  activeParentId: string;
  classroom: Classroom;
  classrooms: Classroom[];
  students: StudentProfile[];
  parentLinks: ParentLink[];
  disruptions: DisruptionRecord[];
  materials: LearningMaterial[];
  questions: QuestionItem[];
  assessments: DiagnosticAssessment[];
  analyses: AIAnalysisBundle[];
  loops: LearningLoopPlan[];
  aiLogs: AIAuditLog[];
  surveys: Survey[];
  surveyResponses: SurveyResponse[];
  evidencePhotos: EvidencePhoto[];
  timeRecords: TimeComparisonRecord[];
  auditLogs: SystemAuditLog[];
  customMascots: Partial<Record<MascotSceneKey, string>>;
  customSchoolLogo?: string;
  soundEnabled: boolean;
  reducedMotion: boolean;
  liveCodeSummaries?: Record<string, LiveStudentCodeSummary>;
  liveParentAccounts?: LiveParentAccountSummary[];
  liveTeacherAccounts?: LiveTeacherAccountSummary[];
  liveCurrentTeacher?: LiveTeacherAccountSummary;
  liveLastBackupAt?: string | null;
}

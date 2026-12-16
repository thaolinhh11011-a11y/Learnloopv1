import {
  AIAnalysisBundle,
  AIErrorCategory,
  AINodeAnalysis,
  DiagnosticAssessment,
  DisruptionRecord,
  KnowledgeScoreSummary,
  QuestionItem,
  StudentProfile,
} from '../types/learnloop';
import { INITIAL_QUESTION_BANK, KNOWLEDGE_MAP_BY_ID } from '../data/decimalCurriculum';

export interface AnalyzeDiagnosticResponse {
  source: 'gemini_api' | 'rule_fallback';
  model: string;
  promptVersion: string;
  latencyMs: number;
  status: 'success' | 'fallback' | 'timeout' | 'error' | 'rate_limited';
  errorCategory?: AIErrorCategory;
  httpStatus?: number;
  notice?: string;
  overallSummary: string;
  nodeAnalyses: AINodeAnalysis[];
}

export async function requestDiagnosticAnalysis(params: {
  student: StudentProfile;
  disruption?: DisruptionRecord;
  assessment: DiagnosticAssessment;
  questions?: QuestionItem[];
  practiceHistorySummary?: string;
  authToken?: string | null;
}): Promise<{
  bundle: AIAnalysisBundle;
  notice?: string;
  status: 'success' | 'fallback' | 'timeout' | 'error' | 'rate_limited';
  errorCategory?: AIErrorCategory;
  httpStatus?: number;
}> {
  const { student, disruption, assessment, questions, practiceHistorySummary, authToken } = params;
  const questionLookup = questions && questions.length > 0 ? questions : INITIAL_QUESTION_BANK;

  // CHỈ gửi dữ liệu ẩn danh & chuyên môn; tuyệt đối không gửi tên thật hay thông tin cá nhân không cần thiết
  const anonymizedPayload = {
    grade: 'Lớp 5',
    subject: 'Toán',
    topic: 'Số thập phân',
    anonymousStudentCode: student.anonymousCode,
    disruptionSummary: {
      disruptionType: disruption?.disruptionType ?? 'gián_đoạn_khác',
      sessionsMissed: disruption?.sessionsMissed ?? 0,
      lessonTitle: disruption?.lessonTitle ?? 'Ôn tập số thập phân',
      materialsNote: disruption?.materialsNote ?? '',
    },
    breakdown: assessment.knowledgeBreakdown.map((b: KnowledgeScoreSummary) => {
      const node = KNOWLEDGE_MAP_BY_ID[b.knowledgeId];
      return {
        knowledgeId: b.knowledgeId,
        title: node.title,
        curriculumRequirement: node.curriculumRequirement,
        prerequisites: node.prerequisites,
        correctCount: b.correctCount,
        totalCount: b.totalCount,
        blankCount: b.blankCount,
        wrongCount: b.wrongCount,
        insufficientEvidence: b.insufficientEvidence,
      };
    }),
    questionEvidence: assessment.responses.map((r) => {
      const q = questionLookup.find((item) => item.id === r.questionId);
      return {
        questionId: r.questionId,
        knowledgeId: r.knowledgeId,
        prompt: q?.prompt ?? r.questionId,
        correctAnswer: q?.correctAnswer ?? '',
        studentAnswer: r.studentAnswer,
        isBlank: r.isBlank,
        isCorrect: r.isCorrect,
        commonMistake: q?.commonMistake ?? '',
      };
    }),
    practiceHistorySummary,
  };

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  let res: Response;
  try {
    res = await fetch('/api/ai/analyze-diagnostic', {
      method: 'POST',
      headers,
      body: JSON.stringify(anonymizedPayload),
    });
  } catch {
    throw new Error('Lỗi kết nối mạng: Không thể liên hệ máy chủ LearnLoop (/api/ai/analyze-diagnostic).');
  }

  if (!res.ok) {
    const errBody = (await res.json().catch(() => ({}))) as { error?: string };
    if (res.status === 429) {
      throw new Error(
        errBody.error || 'Lỗi hạn mức (HTTP 429): Quá giới hạn lượt gọi AI trong 1 phút.'
      );
    }
    if (res.status === 400) {
      throw new Error(errBody.error || 'Lỗi dữ liệu gửi lên máy chủ AI (HTTP 400).');
    }
    throw new Error(errBody.error || `Lỗi máy chủ AI (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as AnalyzeDiagnosticResponse;

  const bundle: AIAnalysisBundle = {
    id: `ANA-${Date.now()}`,
    studentId: student.id,
    anonymousCode: student.anonymousCode,
    assessmentId: assessment.id,
    createdAt: new Date().toISOString(),
    source: data.source,
    model: data.model,
    promptVersion: data.promptVersion,
    latencyMs: data.latencyMs,
    overallSummary: data.overallSummary,
    nodeAnalyses: data.nodeAnalyses,
    teacherConfirmed: false,
    isDemoData: student.isDemoData,
  };

  return {
    bundle,
    notice: data.notice,
    status: data.status,
    errorCategory: data.errorCategory,
    httpStatus: data.httpStatus,
  };
}

export async function requestTeacherHintDraft(params: {
  knowledgeId: string;
  prompt: string;
  commonMistake: string;
  authToken?: string | null;
}): Promise<{ hintDraft: string; source: string; model: string }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.authToken) {
    headers.Authorization = `Bearer ${params.authToken}`;
  }
  const res = await fetch('/api/ai/teacher-hint', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      knowledgeId: params.knowledgeId,
      prompt: params.prompt,
      commonMistake: params.commonMistake,
    }),
  });
  if (!res.ok) {
    throw new Error('Không thể tạo gợi ý nháp từ máy chủ.');
  }
  return res.json();
}

export async function requestMaterialSummary(params: {
  knowledgeId: string;
  title: string;
  contentText: string;
  authToken?: string | null;
}): Promise<{
  summaryDraft: string;
  suggestedQuestionPrompt: string;
  source: 'gemini_api' | 'rule_fallback';
  model: string;
  latencyMs: number;
}> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.authToken) {
    headers.Authorization = `Bearer ${params.authToken}`;
  }
  const res = await fetch('/api/ai/summarize-material', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      knowledgeId: params.knowledgeId,
      title: params.title,
      contentText: params.contentText,
    }),
  });
  if (!res.ok) {
    throw new Error('Không thể tóm tắt học liệu từ máy chủ.');
  }
  return res.json();
}

export async function requestEssayFeedbackDraft(params: {
  prompt: string;
  expectedAnswer: string;
  studentAnswer: string;
  authToken?: string | null;
}): Promise<{
  commentDraft: string;
  source: 'gemini_api' | 'rule_fallback';
  model: string;
  latencyMs: number;
}> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (params.authToken) {
    headers.Authorization = `Bearer ${params.authToken}`;
  }
  const res = await fetch('/api/ai/essay-feedback', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      prompt: params.prompt,
      expectedAnswer: params.expectedAnswer,
      studentAnswer: params.studentAnswer,
    }),
  });
  if (!res.ok) {
    throw new Error('Không thể tạo nhận xét nháp cho tự luận.');
  }
  return res.json();
}


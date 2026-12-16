import React, { useMemo, useState } from 'react';
import {
  Award,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  Compass,
  HeartHandshake,
  LogOut,
  Map as MapIcon,
  Play,
  Printer,
  Puzzle,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Star,
  Trophy,
  VolumeX,
} from 'lucide-react';
import {
  DiagnosticAssessment,
  KnowledgeId,
  LearningLoopPlan,
  LearnLoopStore,
  LoopTaskStep,
  MascotPersona,
  QuestionResponse,
  StudentProfile,
} from '../types/learnloop';
import { MascotImage } from '../assets/mascots/mascotCatalog';
import { KnowledgeMapView } from '../components/KnowledgeMapView';
import { AssessmentRunner } from '../components/AssessmentRunner';
import { DemoDataTag, LoopStatusTag } from '../components/LoopBadges';
import { DECIMAL_KNOWLEDGE_NODES, KNOWLEDGE_MAP_BY_ID } from '../data/decimalCurriculum';
import { computeKnowledgeBreakdown } from '../services/gradingService';

type StudentTab =
  | 'home'
  | 'assessment'
  | 'map'
  | 'journey'
  | 'practice'
  | 'loopi'
  | 'achievements';

interface StudentSpacePageProps {
  store: LearnLoopStore;
  isLiveSession?: boolean;
  hasPendingTeacherReview?: boolean;
  liveSyncError?: string | null;
  onRefreshLive?: () => Promise<void>;
  onLogoutLive?: () => void;
  onSelectStudent: (studentId: string) => void;
  onChangeLoopiPersona: (studentId: string, persona: MascotPersona) => void | Promise<void>;
  onSaveAssessmentDraft: (
    assessmentId: string,
    responses: QuestionResponse[]
  ) => void | Promise<void>;
  onSubmitDiagnostic: (
    assessmentId: string,
    responses: QuestionResponse[]
  ) => void | Promise<void>;
  onCompletePracticeStep: (
    loopId: string,
    stepId: string,
    responses: QuestionResponse[]
  ) => void | Promise<void>;
  onSubmitReassessmentStep: (
    loopId: string,
    stepId: string,
    responses: QuestionResponse[]
  ) => void | Promise<void>;
  onToggleReducedMotion: () => void;
}

export const StudentSpacePage: React.FC<StudentSpacePageProps> = ({
  store,
  isLiveSession = false,
  hasPendingTeacherReview = false,
  liveSyncError = null,
  onRefreshLive,
  onLogoutLive,
  onSelectStudent,
  onChangeLoopiPersona,
  onSaveAssessmentDraft,
  onSubmitDiagnostic,
  onCompletePracticeStep,
  onSubmitReassessmentStep,
  onToggleReducedMotion,
}) => {
  const [activeTab, setActiveTab] = useState<StudentTab>('home');
  const [runningDiagnostic, setRunningDiagnostic] = useState(false);
  const [activePracticeStepId, setActivePracticeStepId] = useState<string | null>(null);
  const [activeReassessStepId, setActiveReassessStepId] = useState<string | null>(null);
  const [activeSelfStudyKnowledgeId, setActiveSelfStudyKnowledgeId] = useState<KnowledgeId | null>(
    null
  );
  const [selfStudyDoneMap, setSelfStudyDoneMap] = useState<
    Record<string, { correct: number; total: number }>
  >({});
  const [selectedHintStep, setSelectedHintStep] = useState<KnowledgeId | null>(null);
  const [celebrationBanner, setCelebrationBanner] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const student: StudentProfile =
    store.students.find((s) => s.id === store.activeStudentId && !s.archived) ?? store.students[0];

  const assessment: DiagnosticAssessment | undefined = store.assessments.find(
    (a) => a.studentId === student.id
  );

  const loop: LearningLoopPlan | undefined = store.loops.find(
    (l) => l.studentId === student.id
  );

  // Học sinh CHỈ thấy lộ trình đã được giáo viên duyệt hoặc đang thực hiện / chờ xác nhận / hoàn thành
  const studentVisibleLoop =
    loop &&
    ['approved', 'in_progress', 'pending_confirmation', 'completed'].includes(loop.status)
      ? loop
      : undefined;

  const activePracticeStep: LoopTaskStep | undefined = studentVisibleLoop?.steps.find(
    (s) => s.id === activePracticeStepId
  );
  const activeReassessStep: LoopTaskStep | undefined = studentVisibleLoop?.steps.find(
    (s) => s.id === activeReassessStepId
  );

  const approvedHints = useMemo(() => {
    const targetIds = studentVisibleLoop
      ? studentVisibleLoop.steps.map((s) => s.knowledgeId)
      : (['TP-02', 'TP-03', 'TP-07'] as KnowledgeId[]);
    return targetIds.map((kId) => {
      const node = KNOWLEDGE_MAP_BY_ID[kId];
      const q = store.questions.find(
        (item) =>
          item.knowledgeId === kId &&
          item.phase === 'practice' &&
          item.approvalStatus === 'approved'
      );
      return {
        knowledgeId: kId,
        title: node.title,
        hint: q?.teacherApprovedHint ?? node.materialBody,
        example: node.workedExample,
      };
    });
  }, [store.questions, studentVisibleLoop]);

  const completedStepsCount =
    studentVisibleLoop?.steps.filter(
      (s) => s.reassessmentCorrect !== undefined && s.reassessmentCorrect >= s.minCorrectRequired
    ).length ?? 0;
  const totalStepsCount = studentVisibleLoop?.steps.length ?? 0;

  const nextTodoStep = studentVisibleLoop?.steps.find(
    (s) => s.reassessmentCorrect === undefined || s.reassessmentCorrect < s.minCorrectRequired
  );

  const tabs: { id: StudentTab; label: string; icon: React.FC<{ className?: string }> }[] = [
    { id: 'home', label: 'Trang của em', icon: Sparkles },
    { id: 'assessment', label: 'Bài đánh giá', icon: ClipboardCheck },
    { id: 'map', label: 'Bản đồ kiến thức', icon: MapIcon },
    { id: 'journey', label: 'Hành trình của em', icon: Compass },
    { id: 'practice', label: 'Góc luyện tập', icon: BookOpen },
    { id: 'loopi', label: 'Loopi', icon: HeartHandshake },
    { id: 'achievements', label: 'Thành tích', icon: Trophy },
  ];

  // Nếu đang chạy bài chẩn đoán từng câu (chỉ lấy câu đã duyệt)
  if (runningDiagnostic && assessment) {
    const diagQuestions = assessment.questionIds
      .map((id) =>
        store.questions.find((q) => q.id === id && q.approvalStatus === 'approved')
      )
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    return (
      <div className="space-y-4">
        {actionError && (
          <div className="mx-auto max-w-4xl rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
            {actionError}
          </div>
        )}
        <AssessmentRunner
          title={assessment.title}
          phase="diagnostic"
          questions={diagQuestions}
          initialResponses={assessment.responses}
          persona={student.loopiPersona}
          customMascots={store.customMascots}
          onSaveDraft={async (responses) => {
            setActionError(null);
            try {
              await onSaveAssessmentDraft(assessment.id, responses);
            } catch (err) {
              setActionError(err instanceof Error ? err.message : 'Không thể lưu nháp lên máy chủ.');
            }
          }}
          onSubmit={async (responses) => {
            if (submitting) return;
            setSubmitting(true);
            setActionError(null);
            try {
              await onSubmitDiagnostic(assessment.id, responses);
              setRunningDiagnostic(false);
              setCelebrationBanner(
                'Em đã hoàn thành bài chẩn đoán! Hệ thống đã ghi nhận điểm quy tắc và gửi cô giáo phân tích lộ trình phù hợp.'
              );
              setActiveTab('assessment');
            } catch (err) {
              setActionError(
                err instanceof Error ? err.message : 'Nộp bài chưa thành công. Em kiểm tra mạng và thử lại!'
              );
            } finally {
              setSubmitting(false);
            }
          }}
          onCancel={() => {
            setActionError(null);
            setRunningDiagnostic(false);
          }}
        />
      </div>
    );
  }

  // Nếu đang luyện tập một trạm (chỉ dùng câu hỏi đã duyệt & hiển thị đủ 3 phần: trọng tâm, ví dụ, hướng dẫn)
  if (activePracticeStep && studentVisibleLoop) {
    const pracQuestions = activePracticeStep.practiceQuestionIds
      .map((id) =>
        store.questions.find((q) => q.id === id && q.approvalStatus === 'approved')
      )
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    return (
      <div className="space-y-4">
        {actionError && (
          <div className="mx-auto max-w-4xl rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
            {actionError}
          </div>
        )}
        <div className="mx-auto max-w-4xl rounded-3xl border border-[#E5D5BE] bg-[#FFF5E6] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#0066B3]">
              Học liệu trạm {activePracticeStep.knowledgeId} ·{' '}
              {KNOWLEDGE_MAP_BY_ID[activePracticeStep.knowledgeId].materialTitle}
            </span>
            <span className="text-xs font-bold text-[#65432F]">
              Thời lượng dự kiến: {activePracticeStep.estimatedMinutes} phút
            </span>
          </div>
          <div className="rounded-2xl bg-white p-3.5 text-sm leading-relaxed text-[#243247]">
            <strong className="text-[#0066B3]">1. Kiến thức trọng tâm cần ghi nhớ: </strong>
            {activePracticeStep.summary}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-3.5 text-sm text-[#475569]">
              <strong className="text-[#F37021]">2. Ví dụ minh họa: </strong>
              {activePracticeStep.workedExample}
            </div>
            <div className="rounded-2xl bg-white p-3.5 text-sm text-[#475569]">
              <strong className="text-[#255C18]">3. Hướng dẫn cách giải: </strong>
              {activePracticeStep.teacherApprovedHint}
            </div>
          </div>
        </div>

        <AssessmentRunner
          title={`Luyện tập trạm ${activePracticeStep.knowledgeId}: ${activePracticeStep.title}`}
          phase="practice"
          questions={pracQuestions}
          persona={student.loopiPersona}
          customMascots={store.customMascots}
          onSubmit={async (responses) => {
            if (submitting) return;
            setSubmitting(true);
            setActionError(null);
            try {
              await onCompletePracticeStep(studentVisibleLoop.id, activePracticeStep.id, responses);
              setActivePracticeStepId(null);
              setCelebrationBanner(
                `Hoàn thành luyện tập trạm ${activePracticeStep.knowledgeId}! Giờ em hãy làm bài Đánh giá lại để kiểm chứng sự tiến bộ nhé.`
              );
              setActiveTab('journey');
            } catch (err) {
              setActionError(
                err instanceof Error ? err.message : 'Chưa lưu được kết quả luyện tập lên máy chủ.'
              );
            } finally {
              setSubmitting(false);
            }
          }}
          onCancel={() => {
            setActionError(null);
            setActivePracticeStepId(null);
          }}
        />
      </div>
    );
  }

  // Nếu đang đánh giá lại một trạm bằng câu tương đương mới (chỉ lấy câu đã duyệt)
  if (activeReassessStep && studentVisibleLoop) {
    const reassessQuestions = activeReassessStep.reassessmentQuestionIds
      .map((id) =>
        store.questions.find((q) => q.id === id && q.approvalStatus === 'approved')
      )
      .filter((q): q is NonNullable<typeof q> => Boolean(q));

    return (
      <div className="space-y-4">
        {actionError && (
          <div className="mx-auto max-w-4xl rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
            {actionError}
          </div>
        )}
        <AssessmentRunner
          title={`Đánh giá lại trạm ${activeReassessStep.knowledgeId}: ${activeReassessStep.title}`}
          phase="reassessment"
          questions={reassessQuestions}
          persona={student.loopiPersona}
          customMascots={store.customMascots}
          onSubmit={async (responses) => {
            if (submitting) return;
            setSubmitting(true);
            setActionError(null);
            try {
              await onSubmitReassessmentStep(
                studentVisibleLoop.id,
                activeReassessStep.id,
                responses
              );
              setActiveReassessStepId(null);
              setCelebrationBanner(
                `Đã lưu kết quả đánh giá lại trạm ${activeReassessStep.knowledgeId} và cập nhật Bản đồ Tri thức!`
              );
              setActiveTab('journey');
            } catch (err) {
              setActionError(
                err instanceof Error ? err.message : 'Chưa lưu được bài đánh giá lại lên máy chủ.'
              );
            } finally {
              setSubmitting(false);
            }
          }}
          onCancel={() => {
            setActionError(null);
            setActiveReassessStepId(null);
          }}
        />
      </div>
    );
  }

  // Nếu học sinh đang tự học tự do bất kỳ trạm nào TP-01..TP-08 (chỉ lấy câu luyện tập đã duyệt)
  if (activeSelfStudyKnowledgeId) {
    const nodeMeta = KNOWLEDGE_MAP_BY_ID[activeSelfStudyKnowledgeId];
    const pracQuestions = store.questions.filter(
      (q) =>
        q.knowledgeId === activeSelfStudyKnowledgeId &&
        q.phase === 'practice' &&
        q.approvalStatus === 'approved'
    );
    const approvedHint = pracQuestions[0]?.teacherApprovedHint ?? nodeMeta.materialBody;

    return (
      <div className="space-y-4">
        <div className="mx-auto max-w-4xl rounded-3xl border border-[#E5D5BE] bg-[#FFF5E6] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#0066B3]">
              Tự học trạm {nodeMeta.id} · {nodeMeta.materialTitle}
            </span>
            <span className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-[#255C18]">
              Học liệu đã duyệt · Tự luyện tập trực tiếp
            </span>
          </div>
          <div className="rounded-2xl bg-white p-3.5 text-sm leading-relaxed text-[#243247]">
            <strong className="text-[#0066B3]">1. Kiến thức trọng tâm cần ghi nhớ: </strong>
            {nodeMeta.summary}
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-2xl bg-white p-3.5 text-sm text-[#475569]">
              <strong className="text-[#F37021]">2. Ví dụ minh họa: </strong>
              {nodeMeta.workedExample}
            </div>
            <div className="rounded-2xl bg-white p-3.5 text-sm text-[#475569]">
              <strong className="text-[#255C18]">3. Hướng dẫn cách giải: </strong>
              {approvedHint}
            </div>
          </div>
        </div>

        <AssessmentRunner
          title={`Tự học trạm ${nodeMeta.id}: ${nodeMeta.title}`}
          phase="practice"
          questions={pracQuestions}
          persona={student.loopiPersona}
          customMascots={store.customMascots}
          onSubmit={(responses) => {
            const correct = responses.filter((r) => r.isCorrect === true).length;
            setSelfStudyDoneMap((prev) => ({
              ...prev,
              [nodeMeta.id]: { correct, total: responses.length },
            }));
            setActiveSelfStudyKnowledgeId(null);
            setCelebrationBanner(
              `Em đã tự ôn xong trạm ${nodeMeta.id} (${correct}/${responses.length} câu đúng). Em có thể tự học tiếp các trạm khác hoặc làm bài cô giáo giao!`
            );
            setActiveTab('practice');
          }}
          onCancel={() => {
            setActiveSelfStudyKnowledgeId(null);
          }}
        />
      </div>
    );
  }

  const breakdown =
    assessment?.status === 'submitted'
      ? assessment.knowledgeBreakdown
      : computeKnowledgeBreakdown([], DECIMAL_KNOWLEDGE_NODES.map((n) => n.id));

  return (
    <div className="space-y-6 pb-12">
      {/* Thanh chọn học sinh minh họa (Demo) hoặc thông tin phiên cá nhân (Live) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E5D5BE] bg-white px-5 py-3.5 shadow-sm">
        {isLiveSession ? (
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#E9F6E2] px-2.5 py-1 text-xs font-extrabold text-[#255C18]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Phiên học thực tế · Lớp {student.className}
            </span>
            <span className="text-xs font-bold text-[#243247]">
              Học sinh: <span className="font-mono text-[#0066B3]">{student.anonymousCode}</span>
              {student.fullName !== student.anonymousCode ? ` (${student.fullName})` : ''}
            </span>
            {onRefreshLive && (
              <button
                type="button"
                onClick={() => onRefreshLive()}
                className="inline-flex items-center gap-1 rounded-xl border border-[#0066B3] bg-[#E5F4FD] px-2.5 py-1 text-[11px] font-bold text-[#004A82]"
              >
                <RefreshCw className="h-3 w-3" />
                Cập nhật bài mới
              </button>
            )}
            {onLogoutLive && (
              <button
                type="button"
                onClick={onLogoutLive}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E5D5BE] px-2.5 py-1 text-[11px] font-bold text-[#65432F] hover:bg-[#FFF5E6]"
              >
                <LogOut className="h-3 w-3" />
                Đăng xuất
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <DemoDataTag label="Dữ liệu minh họa · Lớp 5A3" />
            <label className="flex items-center gap-2 text-xs font-bold text-[#65432F]">
              <span>Đang xem với tên:</span>
              <select
                value={student.id}
                onChange={(e) => onSelectStudent(e.target.value)}
                className="rounded-xl border border-[#E5D5BE] bg-[#FFF5E6] px-3 py-1.5 text-xs font-bold text-[#243247] focus:outline-none"
              >
                {store.students
                  .filter((s) => !s.archived)
                  .map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.fullName} ({s.anonymousCode})
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
          <span className="inline-flex items-center gap-1 text-[#D97706]">
            <Star className="h-4 w-4 fill-[#FFD66B] text-[#D97706]" />
            <span className="tabular-nums">{student.stars} sao</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#255C18]">
            <Puzzle className="h-4 w-4" />
            <span className="tabular-nums">{student.puzzlePieces} mảnh ghép</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[#0066B3]">
            <Award className="h-4 w-4" />
            <span className="tabular-nums">{student.badges.length} huy hiệu</span>
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-lg bg-[#FFF5E6] px-2 py-1 text-[11px] text-[#65432F]"
            title="Âm thanh mặc định tắt để trẻ tập trung"
          >
            <VolumeX className="h-3.5 w-3.5" />
            Yên tĩnh
          </span>
          <button
            type="button"
            onClick={onToggleReducedMotion}
            className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors ${
              store.reducedMotion
                ? 'border-[#0066B3] bg-[#E5F4FD] text-[#004A82]'
                : 'border-[#E5D5BE] bg-white text-[#5B677A]'
            }`}
          >
            {store.reducedMotion ? 'Giảm chuyển động: Bật' : 'Giảm chuyển động'}
          </button>
        </div>
      </div>

      {(liveSyncError || actionError) && (
        <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
          {liveSyncError || actionError}
        </div>
      )}

      {/* Điều hướng 7 mục của học sinh */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-[#E5D5BE] bg-[#FFF5E6]/70 p-2">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-bold transition-colors ${
                active
                  ? 'bg-[#F37021] text-white shadow-sm'
                  : 'text-[#65432F] hover:bg-white'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {celebrationBanner && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#5CA347] bg-[#E9F6E2] px-5 py-3.5 text-sm font-bold text-[#255C18]">
          <span>{celebrationBanner}</span>
          <button
            type="button"
            onClick={() => setCelebrationBanner(null)}
            className="text-xs underline"
          >
            Đóng
          </button>
        </div>
      )}

      {/* TAB 1: TRANG CỦA EM */}
      {activeTab === 'home' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-8">
            <div className="rounded-3xl border border-[#E5D5BE] bg-gradient-to-br from-[#FFF5E6] to-white p-6 shadow-sm">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                <MascotImage
                  scene={
                    studentVisibleLoop?.status === 'completed'
                      ? 'anmung'
                      : assessment?.status !== 'submitted'
                        ? 'chao'
                        : 'docsach'
                  }
                  persona={student.loopiPersona}
                  customMascots={store.customMascots}
                  className="h-32 w-36 shrink-0 border-2 border-[#E5D5BE]"
                />
                <div className="space-y-2">
                  <p className="text-xs font-bold text-[#0066B3]">
                    Chào bạn {student.fullName} · Lớp {student.className}
                  </p>
                  <h2 className="text-2xl font-extrabold text-[#243247]">
                    Hôm nay mình chỉ ôn đúng phần còn thiếu thôi nhé!
                  </h2>
                  <p className="text-sm leading-relaxed text-[#475569]">
                    {assessment?.status !== 'submitted'
                      ? 'Em vừa trở lại lớp sau kỳ nghỉ. Hãy làm bài đánh giá ngắn để Loopi và cô giáo tìm đúng trạm kiến thức cần ôn.'
                      : studentVisibleLoop
                        ? `Lộ trình của em gồm ${totalStepsCount} trạm trọng tâm. Những phần em đã làm vững rồi sẽ không phải học lại đâu!`
                        : 'Bài chẩn đoán của em đã nộp xong! Cô giáo đang kiểm tra và hoàn thiện lộ trình phù hợp nhất cho em.'}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-3">
                {!assessment ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveTab('practice')}
                      className="inline-flex items-center gap-2 rounded-2xl bg-[#F37021] px-5 py-3 text-sm font-bold text-white hover:bg-[#E85D04]"
                    >
                      <BookOpen className="h-4 w-4" />
                      Tự học ngay (8 trạm Số thập phân)
                    </button>
                    {isLiveSession && onRefreshLive && (
                      <button
                        type="button"
                        onClick={() => onRefreshLive()}
                        className="inline-flex items-center gap-2 rounded-2xl bg-[#0066B3] px-5 py-3 text-sm font-bold text-white hover:bg-[#004E8A]"
                      >
                        <RefreshCw className="h-4 w-4" />
                        Cập nhật bài mới từ cô giáo
                      </button>
                    )}
                  </>
                ) : assessment.status !== 'submitted' ? (
                  <button
                    type="button"
                    onClick={() => setRunningDiagnostic(true)}
                    className="inline-flex items-center gap-2 rounded-2xl bg-[#F37021] px-5 py-3 text-sm font-bold text-white hover:bg-[#E85D04]"
                  >
                    <Play className="h-4 w-4" />
                    {assessment.status === 'in_progress'
                      ? 'Tiếp tục làm bài'
                      : 'Bắt đầu làm bài'}
                  </button>
                ) : nextTodoStep ? (
                  <button
                    type="button"
                    onClick={() => setActivePracticeStepId(nextTodoStep.id)}
                    className="inline-flex items-center gap-2 rounded-2xl bg-[#F37021] px-5 py-3 text-sm font-bold text-white hover:bg-[#E85D04]"
                  >
                    <Play className="h-4 w-4" />
                    Tiếp tục trạm {nextTodoStep.knowledgeId}: {nextTodoStep.title}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveTab(studentVisibleLoop ? 'journey' : 'practice')}
                    className="inline-flex items-center gap-2 rounded-2xl bg-[#5CA347] px-5 py-3 text-sm font-bold text-white hover:bg-[#498737]"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {studentVisibleLoop
                      ? 'Xem kết quả hành trình của em'
                      : 'Tự học thêm trong Góc luyện tập'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setActiveTab('map')}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#E5D5BE] bg-white px-4 py-3 text-sm font-bold text-[#243247] hover:border-[#F37021]"
                >
                  <MapIcon className="h-4 w-4 text-[#0066B3]" />
                  Mở Bản đồ kiến thức
                </button>
              </div>
            </div>

            {/* Nhiệm vụ hôm nay */}
            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-extrabold text-[#243247]">Nhiệm vụ hôm nay</h3>
                {studentVisibleLoop && <LoopStatusTag status={studentVisibleLoop.status} />}
              </div>

              {!assessment ? (
                <div className="mt-4 rounded-2xl border border-[#F0E4D2] bg-[#FFFCF7] p-4 text-sm text-[#475569]">
                  Cô giáo chưa giao bài đánh giá cho em. Em hãy bấm <strong>Cập nhật bài mới</strong> khi cô giáo thông báo nhé!
                </div>
              ) : assessment.status !== 'submitted' ? (
                <div className="mt-4 rounded-2xl border border-[#F0E4D2] bg-[#FFFCF7] p-4 text-sm text-[#475569]">
                  Bước đầu tiên của em là làm bài đánh giá chẩn đoán Số thập phân ({assessment.totalQuestions} câu ngắn).
                </div>
              ) : !studentVisibleLoop ? (
                <div className="mt-4 flex items-center gap-4 rounded-2xl border border-[#E5D5BE] bg-[#FFF5E6]/60 p-4">
                  <MascotImage
                    scene="maytinh"
                    persona={student.loopiPersona}
                    customMascots={store.customMascots}
                    className="h-20 w-20 shrink-0"
                  />
                  <div className="text-sm text-[#475569]">
                    <p className="font-bold text-[#243247]">
                      Chờ giáo viên duyệt lộ trình cho em
                    </p>
                    <p className="mt-1">
                      {hasPendingTeacherReview
                        ? 'Cô giáo đang rà soát bản phân tích AI và sẽ phát hành lộ trình phù hợp nhất cho em ngay.'
                        : 'Mọi nhiệm vụ đều do cô giáo kiểm tra trước khi gửi đến em. Em có thể bấm Cập nhật bài mới khi cô giáo báo đã duyệt nhé!'}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-4 space-y-3">
                  {studentVisibleLoop.steps.map((step) => {
                    const passed =
                      step.reassessmentCorrect !== undefined &&
                      step.reassessmentCorrect >= step.minCorrectRequired;
                    return (
                      <div
                        key={step.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 text-xs font-bold">
                            <span className="font-mono text-[#0066B3]">{step.knowledgeId}</span>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#5B677A]">{step.estimatedMinutes} phút</span>
                            <span aria-hidden="true">·</span>
                            <span className={passed ? 'text-[#255C18]' : 'text-[#F37021]'}>
                              {passed
                                ? 'Đã vượt trạm'
                                : step.practiceCompleted
                                  ? 'Chờ đánh giá lại'
                                  : 'Cần luyện tập'}
                            </span>
                          </div>
                          <p className="text-base font-bold text-[#243247]">{step.title}</p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setActivePracticeStepId(step.id)}
                            className="rounded-xl border border-[#F37021] bg-white px-3.5 py-2 text-xs font-bold text-[#F37021] hover:bg-[#FFF5E6]"
                          >
                            {step.practiceCompleted ? 'Ôn lại' : 'Luyện tập'}
                          </button>
                          {step.practiceCompleted && !passed && (
                            <button
                              type="button"
                              onClick={() => setActiveReassessStepId(step.id)}
                              className="rounded-xl bg-[#0066B3] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#004E8A]"
                            >
                              Đánh giá lại
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Cột tiến độ & nhận xét tích cực */}
          <div className="space-y-5 lg:col-span-4">
            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
              <h3 className="text-base font-extrabold text-[#243247]">Tiến độ vòng lặp</h3>
              <div className="mt-4 space-y-2">
                <div className="flex justify-between text-xs font-bold text-[#5B677A]">
                  <span>Số trạm đã vượt qua</span>
                  <span className="font-mono tabular-nums text-[#243247]">
                    {completedStepsCount}/{totalStepsCount || 0}
                  </span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-[#FFF5E6]">
                  <div
                    className="h-full rounded-full bg-[#5CA347] transition-all"
                    style={{
                      width: `${
                        totalStepsCount > 0
                          ? Math.round((completedStepsCount / totalStepsCount) * 100)
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </div>

              {studentVisibleLoop?.teacherComment && (
                <div className="mt-4 rounded-2xl bg-[#FFF5E6] p-4 text-xs leading-relaxed text-[#65432F]">
                  <p className="font-bold">Lời nhắn của cô giáo:</p>
                  <p className="mt-1">{studentVisibleLoop.teacherComment}</p>
                </div>
              )}
            </div>

            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
              <h3 className="text-base font-extrabold text-[#243247]">Huy hiệu của em</h3>
              <div className="mt-3 space-y-2">
                {student.badges.map((badge) => (
                  <div
                    key={badge}
                    className="flex items-center gap-2.5 rounded-2xl bg-[#E9F6E2] px-3.5 py-2.5 text-xs font-bold text-[#255C18]"
                  >
                    <Trophy className="h-4 w-4 shrink-0 text-[#D97706]" />
                    <span>{badge}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: BÀI ĐÁNH GIÁ */}
      {activeTab === 'assessment' && (
        <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
          {!assessment ? (
            <p className="text-sm text-[#475569]">Chưa có bài đánh giá nào được giao.</p>
          ) : assessment.status !== 'submitted' ? (
            <div className="flex flex-col items-center gap-5 py-6 text-center">
              <MascotImage
                scene="lambai"
                persona={student.loopiPersona}
                customMascots={store.customMascots}
                className="h-44 w-44 border-2 border-[#E5D5BE]"
              />
              <div className="max-w-lg space-y-2">
                <h3 className="text-2xl font-extrabold text-[#243247]">{assessment.title}</h3>
                <p className="text-sm text-[#475569]">
                  Gồm {assessment.totalQuestions} câu hỏi ngắn phủ 8 mạch Số thập phân. Không tính
                  điểm thi đua, chỉ để giúp em tìm đúng kiến thức cần ôn lại.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRunningDiagnostic(true)}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#F37021] px-6 py-3.5 text-base font-bold text-white hover:bg-[#E85D04]"
              >
                <Play className="h-5 w-5" />
                {assessment.status === 'in_progress' ? 'Tiếp tục làm bài' : 'Bắt đầu làm bài'}
              </button>
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#F0E4D2] pb-4">
                <div>
                  <p className="font-mono text-xs font-bold text-[#0066B3]">
                    Đã nộp bài · Chấm tự động theo quy tắc
                  </p>
                  <h3 className="text-xl font-extrabold text-[#243247]">{assessment.title}</h3>
                </div>
                <div className="rounded-2xl bg-[#FFF5E6] px-4 py-2 text-right">
                  <span className="block text-xs font-semibold text-[#65432F]">Tổng số câu đúng</span>
                  <span className="font-mono text-2xl font-extrabold tabular-nums text-[#F37021]">
                    {assessment.totalCorrect}/{assessment.totalQuestions}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {assessment.knowledgeBreakdown.map((item) => {
                  const node = KNOWLEDGE_MAP_BY_ID[item.knowledgeId];
                  return (
                    <div
                      key={item.knowledgeId}
                      className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-[#0066B3]">
                          {item.knowledgeId}
                        </span>
                        <span className="font-mono text-sm font-extrabold tabular-nums text-[#243247]">
                          {item.correctCount}/{item.totalCount}
                        </span>
                      </div>
                      <p className="mt-1 text-sm font-bold text-[#243247]">{node.shortTitle}</p>
                      <p className="mt-1 text-xs text-[#5B677A]">
                        {item.blankCount > 0
                          ? `Bỏ trống ${item.blankCount} câu`
                          : item.masteryStatus === 'mastered'
                            ? 'Rất vững, không cần học lại'
                            : 'Nên ôn thêm ở hành trình'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 3: BẢN ĐỒ KIẾN THỨC */}
      {activeTab === 'map' && (
        <KnowledgeMapView
          breakdown={breakdown}
          loop={studentVisibleLoop}
          persona={student.loopiPersona}
          customMascots={store.customMascots}
          onStartStationPractice={(kId) => {
            const found = studentVisibleLoop?.steps.find((s) => s.knowledgeId === kId);
            if (found) {
              setActivePracticeStepId(found.id);
            } else {
              setActiveSelfStudyKnowledgeId(kId);
            }
          }}
        />
      )}

      {/* TAB 4: HÀNH TRÌNH CỦA EM */}
      {activeTab === 'journey' && (
        <div className="space-y-5">
          {!studentVisibleLoop ? (
            <div className="flex flex-col items-center gap-4 rounded-3xl border border-[#E5D5BE] bg-white p-8 text-center">
              <MascotImage
                scene="maytinh"
                persona={student.loopiPersona}
                customMascots={store.customMascots}
                className="h-36 w-36"
              />
              <h3 className="text-xl font-extrabold text-[#243247]">
                Lộ trình của em đang được cô giáo chuẩn bị
              </h3>
              <p className="max-w-md text-sm text-[#475569]">
                Sau khi em làm bài chẩn đoán và cô giáo duyệt lộ trình cá nhân hóa, từng trạm học
                sẽ mở ra tại đây.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E5D5BE] bg-white p-5">
                <div>
                  <h3 className="text-xl font-extrabold text-[#243247]">
                    {studentVisibleLoop.title}
                  </h3>
                  <p className="mt-1 text-xs text-[#5B677A]">
                    Hạn hoàn thành dự kiến: <span className="font-mono">{studentVisibleLoop.dueDate}</span> ·
                    Vòng lặp lần {studentVisibleLoop.cycleNumber}
                  </p>
                </div>
                <LoopStatusTag status={studentVisibleLoop.status} />
              </div>

              {studentVisibleLoop.steps.map((step) => {
                const passed =
                  step.reassessmentCorrect !== undefined &&
                  step.reassessmentCorrect >= step.minCorrectRequired;
                return (
                  <div
                    key={step.id}
                    className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
                          <span className="rounded-lg bg-[#FFF5E6] px-2.5 py-1 font-mono text-[#F37021]">
                            Bước {step.order} · {step.knowledgeId}
                          </span>
                          <span className="text-[#5B677A]">
                            Thời lượng: {step.estimatedMinutes} phút
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#0066B3]">
                            Trước: {step.beforeCorrect}/{step.beforeTotal} →{' '}
                            {step.reassessmentCorrect !== undefined
                              ? `Sau: ${step.reassessmentCorrect}/${step.reassessmentTotal}`
                              : 'Chưa đánh giá lại'}
                          </span>
                        </div>
                        <h4 className="text-lg font-extrabold text-[#243247]">{step.title}</h4>
                        <p className="text-sm text-[#475569]">{step.reason}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setActivePracticeStepId(step.id)}
                          className="rounded-2xl bg-[#F37021] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#E85D04]"
                        >
                          {step.practiceCompleted ? 'Luyện tập lại' : '1. Học & Luyện tập'}
                        </button>
                        <button
                          type="button"
                          disabled={!step.practiceCompleted}
                          onClick={() => setActiveReassessStepId(step.id)}
                          className="rounded-2xl bg-[#0066B3] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40 hover:bg-[#004E8A]"
                        >
                          2. Đánh giá lại
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 rounded-2xl bg-[#FFFCF7] p-4 text-xs text-[#475569] md:grid-cols-2">
                      <div>
                        <strong className="text-[#243247]">Tiêu chí đạt: </strong>
                        {step.completionCriteria}
                      </div>
                      <div>
                        <strong className="text-[#243247]">Gợi ý đã duyệt: </strong>
                        {step.teacherApprovedHint}
                      </div>
                    </div>

                    {passed && (
                      <div className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#255C18]">
                        <CheckCircle2 className="h-4 w-4" />
                        Em đã đạt tiêu chí trạm {step.knowledgeId}!
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: GÓC LUYỆN TẬP */}
      {activeTab === 'practice' && (
        <div className="space-y-4">
          <div className="rounded-3xl border border-[#E5D5BE] bg-[#FFF5E6]/70 p-4 text-xs text-[#65432F]">
            <strong className="text-[#243247]">Góc Tự học & Luyện tập chủ đề Số thập phân:</strong>{' '}
            Em có thể chọn bất kỳ trạm kiến thức nào dưới đây để đọc phần trọng tâm, xem ví dụ minh họa và làm bài luyện tập tương tác có giải thích từng bước.
          </div>
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            {DECIMAL_KNOWLEDGE_NODES.map((node) => {
              const step = studentVisibleLoop?.steps.find((s) => s.knowledgeId === node.id);
              const selfResult = selfStudyDoneMap[node.id];
              return (
                <div
                  key={node.id}
                  className="flex flex-col justify-between rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0066B3]">{node.id}</span>
                      <div className="flex items-center gap-2">
                        {selfResult && (
                          <span className="rounded-lg bg-[#E9F6E2] px-2 py-0.5 text-[11px] font-bold text-[#255C18]">
                            Đã tự ôn: {selfResult.correct}/{selfResult.total}
                          </span>
                        )}
                        {step && (
                          <span className="text-xs font-bold text-[#F37021]">Trong lộ trình</span>
                        )}
                      </div>
                    </div>
                    <h4 className="mt-1 text-lg font-extrabold text-[#243247]">{node.title}</h4>
                    <p className="mt-2 text-xs leading-relaxed text-[#475569]">{node.summary}</p>
                    <div className="mt-3 rounded-2xl bg-[#FFF5E6] p-3 text-xs text-[#65432F]">
                      <strong>Ví dụ:</strong> {node.workedExample}
                    </div>
                  </div>
                  {step ? (
                    <button
                      type="button"
                      onClick={() => setActivePracticeStepId(step.id)}
                      className="mt-4 inline-flex items-center justify-center gap-2 rounded-2xl bg-[#F37021] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#E85D04]"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Mở bài luyện tập trạm {node.id} (Trong lộ trình)
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setActiveSelfStudyKnowledgeId(node.id)}
                      className="mt-4 inline-flex items-center justify-center gap-2 rounded-2xl border border-[#F37021] bg-[#FFF5E6] px-4 py-2.5 text-xs font-bold text-[#F37021] hover:bg-[#FFEAD0]"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Tự học & Luyện tập trạm {node.id}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 6: LOOPI (Không mở chatbot tự do cho trẻ — chỉ chọn nhân vật & xem gợi ý đã duyệt) */}
      {activeTab === 'loopi' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-5">
            <h3 className="text-lg font-extrabold text-[#243247]">
              Chọn bạn đồng hành Loopi của em
            </h3>
            <p className="mt-1 text-xs text-[#5B677A]">
              Loopi là một trong hai bạn chibi đồng phục FPT Bắc Giang đồng hành nhắc bài nhẹ nhàng,
              chỉ dùng gợi ý đã được cô giáo duyệt.
            </p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              {[
                {
                  id: 'minh_nam' as MascotPersona,
                  name: 'Minh Loopi',
                  desc: 'Polo cam FPT, quần đùi nâu',
                  scene: 'lambai' as const,
                },
                {
                  id: 'an_nu' as MascotPersona,
                  name: 'An Loopi',
                  desc: 'Kẹp hoa trắng, váy nâu xếp ly',
                  scene: 'docsach' as const,
                },
              ].map((choice) => {
                const selected = student.loopiPersona === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    onClick={() => onChangeLoopiPersona(student.id, choice.id)}
                    className={`rounded-2xl border-2 p-3 text-left transition-colors ${
                      selected
                        ? 'border-[#F37021] bg-[#FFF5E6]'
                        : 'border-[#E2E8F0] bg-[#FFFCF7] hover:border-[#F37021]/60'
                    }`}
                  >
                    <MascotImage
                      scene={choice.scene}
                      persona={choice.id}
                      customMascots={store.customMascots}
                      className="aspect-square w-full"
                    />
                    <p className="mt-2 text-sm font-extrabold text-[#243247]">{choice.name}</p>
                    <p className="text-[11px] text-[#5B677A]">{choice.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-7">
            <h3 className="text-lg font-extrabold text-[#243247]">
              Kho gợi ý an toàn đã được cô giáo duyệt
            </h3>
            <p className="mt-1 text-xs text-[#5B677A]">
              Để bảo vệ học sinh tiểu học, LearnLoop không mở trò chuyện AI tự do mà cung cấp các
              thẻ gợi ý sư phạm đã kiểm duyệt theo đúng trạm kiến thức.
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {approvedHints.map((item) => (
                <button
                  key={item.knowledgeId}
                  type="button"
                  onClick={() => setSelectedHintStep(item.knowledgeId)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition-colors ${
                    (selectedHintStep ?? approvedHints[0]?.knowledgeId) === item.knowledgeId
                      ? 'border-[#0066B3] bg-[#E5F4FD] text-[#004A82]'
                      : 'border-[#E5D5BE] bg-[#FFFCF7] text-[#475569]'
                  }`}
                >
                  {item.knowledgeId} · {item.title}
                </button>
              ))}
            </div>

            {(() => {
              const currentHint =
                approvedHints.find((h) => h.knowledgeId === selectedHintStep) ?? approvedHints[0];
              if (!currentHint) return null;
              return (
                <div className="mt-4 rounded-2xl border border-[#F0E4D2] bg-[#FFF5E6] p-5 space-y-2.5">
                  <p className="font-mono text-xs font-bold text-[#0066B3]">
                    Gợi ý đã duyệt · {currentHint.knowledgeId}
                  </p>
                  <p className="text-base font-bold text-[#243247]">{currentHint.hint}</p>
                  <p className="text-xs text-[#65432F]">
                    <strong>Ví dụ nhắc nhanh:</strong> {currentHint.example}
                  </p>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* TAB 7: THÀNH TÍCH */}
      {activeTab === 'achievements' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="flex flex-col items-center justify-center rounded-3xl border border-[#E5D5BE] bg-gradient-to-b from-[#FFF5E6] to-white p-8 text-center lg:col-span-5">
            <MascotImage
              scene={studentVisibleLoop?.status === 'completed' ? 'anmung' : 'nangcup'}
              persona={student.loopiPersona}
              customMascots={store.customMascots}
              className="h-52 w-52 border-2 border-[#E5D5BE]"
            />
            <h3 className="mt-4 text-2xl font-extrabold text-[#243247]">{student.fullName}</h3>
            <p className="mt-1 text-sm font-semibold text-[#F37021]">
              {student.stars} Ngôi sao kiên trì · {student.puzzlePieces} Mảnh ghép ·{' '}
              {student.badges.length} Huy hiệu
            </p>
            {studentVisibleLoop?.status === 'completed' && (
              <div className="mt-5 w-full rounded-2xl border-2 border-[#5CA347] bg-[#E9F6E2] p-4 text-left text-xs text-[#255C18]">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold">CHỨNG NHẬN HOÀN THÀNH VÒNG LẶP</span>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 font-bold text-[#255C18] shadow-sm"
                  >
                    <Printer className="h-3.5 w-3.5" />
                    In chứng nhận
                  </button>
                </div>
                <p className="mt-1.5 font-extrabold text-[#243247]">
                  {student.fullName} · Lớp {student.className}
                </p>
                <p className="mt-1">
                  Đã hoàn tất vòng lặp củng cố và được giáo viên xác nhận tiến bộ. Không học lại
                  tất cả – Học đúng điều còn thiếu!
                </p>
              </div>
            )}
          </div>

          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-7">
            <h3 className="text-lg font-extrabold text-[#243247]">Bảng huy hiệu & Tiến bộ</h3>
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {student.badges.map((badge) => (
                <div
                  key={badge}
                  className="flex items-center gap-3 rounded-2xl border border-[#B9DDA8] bg-[#E9F6E2] p-4"
                >
                  <Trophy className="h-6 w-6 shrink-0 text-[#D97706]" />
                  <span className="text-sm font-bold text-[#255C18]">{badge}</span>
                </div>
              ))}
            </div>

            {studentVisibleLoop && (
              <div className="mt-6 space-y-2 border-t border-[#F0E4D2] pt-4">
                <h4 className="text-sm font-extrabold text-[#243247]">
                  Nhật ký hành trình gần đây
                </h4>
                {studentVisibleLoop.history.map((h, i) => (
                  <div
                    key={i}
                    className="flex items-center justify-between gap-2 rounded-xl bg-[#FFFCF7] px-3 py-2 text-xs text-[#475569]"
                  >
                    <span>
                      <strong className="text-[#243247]">{h.action}:</strong> {h.detail}
                    </span>
                    <span className="font-mono text-[11px] text-[#94A3B8]">
                      {new Date(h.timestamp).toLocaleDateString('vi-VN')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

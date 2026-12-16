import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Ban,
  BarChart3,
  BookOpen,
  CalendarX2,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Compass,
  Copy,
  Cpu,
  Database,
  FileCheck2,
  GitCompareArrows,
  HeartHandshake,
  KeyRound,
  Layers,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
  Upload,
  Users,
} from 'lucide-react';
import {
  AIAnalysisBundle,
  AIAuditLog,
  ApprovalStatus,
  Classroom,
  DiagnosticAssessment,
  DisruptionRecord,
  DisruptionType,
  EvidencePhoto,
  KnowledgeId,
  LearningLoopPlan,
  LearningMaterial,
  LearnLoopStore,
  LiveIssuedCodeResult,
  LiveParentIssuedCodeResult,
  LiveServerStatus,
  LoopTaskStep,
  MascotSceneKey,
  QuestionItem,
  QuestionLevel,
  QuestionPhase,
  QuestionType,
  StudentProfile,
  SubjectName,
  Survey,
  SurveyResponse,
  TimeComparisonRecord,
} from '../types/learnloop';
import {
  ALL_KNOWLEDGE_IDS,
  DECIMAL_KNOWLEDGE_NODES,
  KNOWLEDGE_MAP_BY_ID,
} from '../data/decimalCurriculum';
import { DemoDataTag, LoopStatusTag } from '../components/LoopBadges';
import { EvidenceSurveyCenter } from '../components/EvidenceSurveyCenter';
import {
  LiveBackupAndExportPanel,
  LiveClassQrPanel,
  LiveTeacherAuthGate,
  LiveTeacherSecurityPanel,
} from '../components/LiveTeacherControls';
import {
  requestDiagnosticAnalysis,
  requestEssayFeedbackDraft,
  requestMaterialSummary,
  requestTeacherHintDraft,
} from '../services/aiClient';
import {
  addLiveQuestion,
  addLiveStudents,
  approveLiveMaterial,
  approveLiveQuestion,
  archiveLiveStudent,
  assignLiveDiagnostic,
  confirmLiveEssay,
  createLiveClass,
  createLiveParentAccount,
  fetchLiveBackupEnvelope,
  importLiveBackupEnvelope,
  issueLiveClassCodes,
  issueLiveParentCode,
  issueLiveStudentCode,
  revokeLiveParentCode,
  revokeLiveStudentCode,
  saveLiveAIAnalysisDraft,
  saveLiveMaterial,
  toggleLiveParentStatus,
  toggleLiveStudentCode,
  updateLiveParentPermissions,
  updateLiveTeacherLoop,
} from '../services/liveClient';
import { getFirebaseReadinessStatus } from '../services/firebaseConfig';
import { computeKnowledgeBreakdown } from '../services/gradingService';
import { MASCOT_SCENE_CATALOG, MascotImage } from '../assets/mascots/mascotCatalog';

export type TeacherSection =
  | 'overview'
  | 'classes'
  | 'disruptions'
  | 'knowledge'
  | 'questions'
  | 'assessments'
  | 'ai_compare'
  | 'loops'
  | 'evidence'
  | 'settings';

interface TeacherSpacePageProps {
  store: LearnLoopStore;
  initialSection?: TeacherSection;
  liveMode?: boolean;
  onToggleLiveMode?: (nextLive: boolean) => void;
  liveTeacherToken?: string | null;
  liveServerStatus?: LiveServerStatus | null;
  liveAuthLoading?: boolean;
  liveAuthError?: string | null;
  onSetupLiveTeacherPasscode?: (payload: {
    username: string;
    displayName: string;
    password: string;
  }) => Promise<void>;
  onLoginLiveTeacher?: (payload: { username: string; password: string }) => Promise<void>;
  onTokenRotated?: (newToken: string) => Promise<void>;
  onLogoutLiveTeacher?: () => void;
  onRefreshLiveTeacher?: () => Promise<void>;
  onUpdateStore: (updater: (prev: LearnLoopStore) => LearnLoopStore) => void;
  onResetDemo: () => void;
}

export const TeacherSpacePage: React.FC<TeacherSpacePageProps> = ({
  store,
  initialSection = 'overview',
  liveMode = false,
  onToggleLiveMode,
  liveTeacherToken = null,
  liveServerStatus = null,
  liveAuthLoading = false,
  liveAuthError = null,
  onSetupLiveTeacherPasscode,
  onLoginLiveTeacher,
  onTokenRotated,
  onLogoutLiveTeacher,
  onRefreshLiveTeacher,
  onUpdateStore,
  onResetDemo,
}) => {
  const [section, setSection] = useState<TeacherSection>(initialSection);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [issuedBatch, setIssuedBatch] = useState<LiveIssuedCodeResult[]>([]);
  const [liveOpError, setLiveOpError] = useState<string | null>(null);
  const [liveOpNotice, setLiveOpNotice] = useState<string | null>(null);

  // Parent management states (Live)
  const [parStudentId, setParStudentId] = useState('');
  const [parName, setParName] = useState('');
  const [parRel, setParRel] = useState('Mẹ');
  const [parAllowAsm, setParAllowAsm] = useState(true);
  const [parAllowLoop, setParAllowLoop] = useState(true);
  const [parAllowComment, setParAllowComment] = useState(true);
  const [issuedParentSlip, setIssuedParentSlip] = useState<LiveParentIssuedCodeResult | null>(null);
  const [copiedParentSlip, setCopiedParentSlip] = useState(false);
  const [creatingParent, setCreatingParent] = useState(false);

  // Filters on overview
  const [filterClassId, setFilterClassId] = useState<string>('all');
  const [filterSubject, setFilterSubject] = useState<string>('all');
  const [searchStudent, setSearchStudent] = useState('');

  // Class & Student form states
  const [newClassName, setNewClassName] = useState('');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentCode, setNewStudentCode] = useState('');
  const [bulkCsvText, setBulkCsvText] = useState('');
  const [deleteTargetStudent, setDeleteTargetStudent] = useState<StudentProfile | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Disruption form state (KHÔNG có trường bệnh lý/y tế!)
  const [disStudentIds, setDisStudentIds] = useState<string[]>([
    store.students[2]?.id ?? store.students[0]?.id ?? '',
  ]);
  const [disStart, setDisStart] = useState('2026-12-07');
  const [disEnd, setDisEnd] = useState('2026-12-11');
  const [disSessions, setDisSessions] = useState('4');
  const [disSubject, setDisSubject] = useState<SubjectName>('Toán');
  const [disTopic, setDisTopic] = useState('Số thập phân');
  const [disLesson, setDisLesson] = useState('So sánh & Chia số thập phân');
  const [disType, setDisType] = useState<DisruptionType>('nghỉ_học');
  const [disNote, setDisNote] = useState('');
  const [disKnowledgeIds, setDisKnowledgeIds] = useState<KnowledgeId[]>(ALL_KNOWLEDGE_IDS);

  // Material form state
  const [matTitle, setMatTitle] = useState('');
  const [matKnowledgeId, setMatKnowledgeId] = useState<KnowledgeId>('TP-03');
  const [matFormat, setMatFormat] = useState<LearningMaterial['format']>('văn_bản');
  const [matContent, setMatContent] = useState('');
  const [matAiLoading, setMatAiLoading] = useState(false);
  const [matSearch, setMatSearch] = useState('');

  // Question bank form state
  const [qFilterKnowledge, setQFilterKnowledge] = useState<string>('all');
  const [qFilterPhase, setQFilterPhase] = useState<string>('all');
  const [qSearch, setQSearch] = useState('');
  const [qKnowledgeId, setQKnowledgeId] = useState<KnowledgeId>('TP-03');
  const [qPhase, setQPhase] = useState<QuestionPhase>('practice');
  const [qType, setQType] = useState<QuestionType>('mcq');
  const [qLevel, setQLevel] = useState<QuestionLevel>('thông_hiểu');
  const [qPrompt, setQPrompt] = useState('');
  const [qOptionsRaw, setQOptionsRaw] = useState('Đáp án A; Đáp án B; Đáp án C; Đáp án D');
  const [qCorrect, setQCorrect] = useState('Đáp án A');
  const [qSolution, setQSolution] = useState('');
  const [qHint, setQHint] = useState('');
  const [qMistake, setQMistake] = useState('');
  const [qHintLoading, setQHintLoading] = useState(false);

  // AI running state
  const [aiStudentId, setAiStudentId] = useState<string>(store.students[0]?.id ?? '');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Loop editor & Assessment detail state
  const [selectedLoopId, setSelectedLoopId] = useState<string>(store.loops[0]?.id ?? '');
  const [addStepKnowledgeId, setAddStepKnowledgeId] = useState<KnowledgeId>('TP-01');
  const [essayDrafts, setEssayDrafts] = useState<Record<string, string>>({});
  const [expandedAssessmentStudentId, setExpandedAssessmentStudentId] = useState<string | null>(null);
  const [assigningDiagnostic, setAssigningDiagnostic] = useState(false);
  const [quickAssignTitle, setQuickAssignTitle] = useState(
    'Đánh giá chẩn đoán Số thập phân (16 câu)'
  );

  const activeStudents = useMemo(
    () => store.students.filter((s) => !s.archived),
    [store.students]
  );

  const effectiveAiStudentId = useMemo(
    () =>
      activeStudents.some((s) => s.id === aiStudentId)
        ? aiStudentId
        : (activeStudents[0]?.id ?? ''),
    [activeStudents, aiStudentId]
  );

  const validDisStudentIds = useMemo(
    () => disStudentIds.filter((id) => activeStudents.some((s) => s.id === id)),
    [activeStudents, disStudentIds]
  );

  // Dashboard real-data calculations
  const dashboardStats = useMemo(() => {
    const filteredStudents = activeStudents.filter((s) =>
      filterClassId === 'all' ? true : s.classId === filterClassId
    );
    const totalStudents = filteredStudents.length;
    const loopsForSet = store.loops.filter((l) =>
      filteredStudents.some((s) => s.id === l.studentId)
    );
    const completedLoops = loopsForSet.filter((l) => l.status === 'completed').length;
    const pendingReview = loopsForSet.filter((l) =>
      ['ai_draft', 'pending_review', 'pending_confirmation'].includes(l.status)
    ).length;
    const learningCount = loopsForSet.filter((l) =>
      ['approved', 'in_progress'].includes(l.status)
    ).length;

    const allSteps = loopsForSet.flatMap((l) => l.steps);
    const doneSteps = allSteps.filter((st) => st.practiceCompleted).length;
    const taskRate = allSteps.length > 0 ? Math.round((doneSteps / allSteps.length) * 100) : 0;

    // Nhóm kiến thức cần hỗ trợ tính từ bài đánh giá thực tế
    const knowledgeNeedSupport = DECIMAL_KNOWLEDGE_NODES.map((node) => {
      const count = store.assessments.reduce((acc, asm) => {
        if (asm.status !== 'submitted') return acc;
        const found = asm.knowledgeBreakdown.find((b) => b.knowledgeId === node.id);
        if (found && (found.masteryStatus === 'priority_support' || found.masteryStatus === 'needs_reinforcement')) {
          return acc + 1;
        }
        return acc;
      }, 0);
      return {
        code: node.id,
        name: node.shortTitle,
        studentsNeedingSupport: count,
      };
    });

    const needSupportStudents = filteredStudents.filter((s) => {
      const l = store.loops.find((item) => item.studentId === s.id);
      return !l || l.status !== 'completed';
    }).length;

    return {
      totalStudents,
      needSupportStudents,
      learningCount,
      completedLoops,
      pendingReview,
      taskRate,
      knowledgeNeedSupport,
    };
  }, [activeStudents, filterClassId, store.assessments, store.loops]);

  const navItems: {
    id: TeacherSection;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: 'overview', label: 'Tổng quan', icon: BarChart3 },
    { id: 'classes', label: 'Lớp học & Học sinh', icon: Users },
    { id: 'disruptions', label: 'Gián đoạn học tập', icon: CalendarX2 },
    { id: 'knowledge', label: 'Kho kiến thức & Học liệu', icon: BookOpen },
    { id: 'questions', label: 'Ngân hàng câu hỏi', icon: Layers },
    { id: 'assessments', label: 'Đánh giá & Chấm bài', icon: ClipboardCheck },
    { id: 'ai_compare', label: 'AI & Đối chiếu 2 hồ sơ', icon: GitCompareArrows },
    { id: 'loops', label: 'Lộ trình cá nhân hóa', icon: Compass },
    { id: 'evidence', label: 'Báo cáo & Minh chứng', icon: FileCheck2 },
    { id: 'settings', label: 'Cài đặt & Bảo mật', icon: Settings },
  ];

  const isLive = Boolean(liveMode && liveTeacherToken);

  // Handlers
  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    setLiveOpError(null);
    if (isLive && liveTeacherToken) {
      try {
        await createLiveClass(liveTeacherToken, newClassName.trim(), store.classroom.teacherName);
        setNewClassName('');
        await onRefreshLiveTeacher?.();
        setLiveOpNotice(`Đã tạo lớp ${newClassName.trim()} trên máy chủ Live.`);
      } catch (err) {
        setLiveOpError(err instanceof Error ? err.message : 'Không thể tạo lớp Live.');
      }
      return;
    }
    const newCls: Classroom = {
      id: `CLS-${Date.now()}`,
      name: newClassName.trim(),
      grade: 'Lớp 5',
      school: store.classroom.school,
      academicYear: '2026–2027',
      teacherId: 'TCH-5A3-01',
      teacherName: store.classroom.teacherName,
      assignedSubjects: ['Toán', 'Tiếng Việt', 'Khoa học', 'Lịch sử và Địa lí'],
    };
    onUpdateStore((prev) => ({
      ...prev,
      classrooms: [...prev.classrooms, newCls],
    }));
    setNewClassName('');
  };

  const handleAddSingleStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStudentName.trim() && !newStudentCode.trim()) return;
    setLiveOpError(null);
    const nextIdx = store.students.length + 1;
    const code =
      newStudentCode.trim().toUpperCase() || `HS-5A3-${String(nextIdx).padStart(2, '0')}`;
    const displayName = newStudentName.trim() || code;

    if (isLive && liveTeacherToken) {
      try {
        await addLiveStudents(liveTeacherToken, store.classroom.id, [
          { anonymousCode: code, fullName: displayName },
        ]);
        setNewStudentName('');
        setNewStudentCode('');
        await onRefreshLiveTeacher?.();
        setLiveOpNotice(`Đã thêm hồ sơ ${code} vào lớp ${store.classroom.name}.`);
      } catch (err) {
        setLiveOpError(err instanceof Error ? err.message : 'Không thể thêm học sinh Live.');
      }
      return;
    }

    const newStudent: StudentProfile = {
      id: `STU-${Date.now()}`,
      anonymousCode: code,
      fullName: displayName,
      classId: store.classroom.id,
      className: store.classroom.name,
      loopiPersona: nextIdx % 2 === 0 ? 'minh_nam' : 'an_nu',
      stars: 0,
      puzzlePieces: 0,
      badges: ['Nhà thám hiểm tri thức'],
      isDemoData: true,
    };
    onUpdateStore((prev) => ({
      ...prev,
      students: [...prev.students, newStudent],
    }));
    setNewStudentName('');
    setNewStudentCode('');
  };

  const handleBulkImportStudents = async (rawOverride?: string) => {
    const sourceText = typeof rawOverride === 'string' ? rawOverride : bulkCsvText;
    const rawLines = sourceText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    // Loại bỏ dòng tiêu đề CSV nếu có (VD: "Họ tên, Mã" hoặc "fullName, anonymousCode")
    const lines = rawLines.filter((line, idx) => {
      if (idx > 0) return true;
      const lower = line.toLowerCase();
      return !(
        lower.includes('họ tên') ||
        lower.includes('ho ten') ||
        lower.includes('anonymous') ||
        lower.includes('mã định danh')
      );
    });
    if (lines.length === 0) return;
    setLiveOpError(null);

    if (isLive && liveTeacherToken) {
      try {
        const list = lines.map((line, i) => {
          const parts = line.split(/[,\t;]/).map((s) => s.trim());
          const idx = store.students.length + i + 1;
          if (parts.length === 1) {
            const token = parts[0];
            const looksLikeCode = /^[A-Z0-9_-]{3,32}$/i.test(token);
            return looksLikeCode
              ? { anonymousCode: token.toUpperCase(), fullName: token.toUpperCase() }
              : {
                  anonymousCode: `HS-5A3-${String(idx).padStart(2, '0')}`,
                  fullName: token,
                };
          }
          return {
            anonymousCode: (parts[1] || `HS-5A3-${String(idx).padStart(2, '0')}`).toUpperCase(),
            fullName: parts[0] || parts[1],
          };
        });
        await addLiveStudents(liveTeacherToken, store.classroom.id, list);
        setBulkCsvText('');
        await onRefreshLiveTeacher?.();
        setLiveOpNotice(`Đã nhập ${list.length} học sinh vào lớp ${store.classroom.name}.`);
      } catch (err) {
        setLiveOpError(err instanceof Error ? err.message : 'Lỗi nhập danh sách học sinh Live.');
      }
      return;
    }

    const imported: StudentProfile[] = lines.map((line, i) => {
      const [namePart, codePart] = line.split(/[,\t;]/).map((s) => s.trim());
      const idx = store.students.length + i + 1;
      return {
        id: `STU-${Date.now()}-${i}`,
        anonymousCode: codePart || `HS-5A3-${String(idx).padStart(2, '0')}`,
        fullName: namePart || `Học sinh ${idx}`,
        classId: store.classroom.id,
        className: store.classroom.name,
        loopiPersona: idx % 2 === 0 ? 'minh_nam' : 'an_nu',
        stars: 0,
        puzzlePieces: 0,
        badges: ['Nhà thám hiểm tri thức'],
        isDemoData: true,
      };
    });

    onUpdateStore((prev) => ({
      ...prev,
      students: [...prev.students, ...imported],
    }));
    setBulkCsvText('');
  };

  const handleCsvFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    setBulkCsvText(text);
  };

  const handleCreateLiveParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isLive || !liveTeacherToken) return;
    const targetStuId = parStudentId || activeStudents[0]?.id || '';
    if (!targetStuId || !parName.trim()) {
      setLiveOpError('Vui lòng chọn học sinh và nhập họ tên phụ huynh.');
      return;
    }
    setLiveOpError(null);
    setCreatingParent(true);
    try {
      const res = await createLiveParentAccount(liveTeacherToken, {
        studentId: targetStuId,
        parentName: parName.trim(),
        relationship: parRel.trim() || 'Phụ huynh',
        allowViewAssessment: parAllowAsm,
        allowViewLoop: parAllowLoop,
        allowViewTeacherComment: parAllowComment,
      });
      setIssuedParentSlip(res.issued);
      setParName('');
      await onRefreshLiveTeacher?.();
      setLiveOpNotice(`Đã tạo liên kết phụ huynh cho ${res.issued.studentAnonymousCode}.`);
    } catch (err) {
      setLiveOpError(err instanceof Error ? err.message : 'Không thể tạo tài khoản phụ huynh.');
    } finally {
      setCreatingParent(false);
    }
  };

  const handleCreateDisruptionAndAssessment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validDisStudentIds.length === 0 || disKnowledgeIds.length === 0) {
      setLiveOpError('Vui lòng chọn ít nhất 1 học sinh và 1 mã kiến thức trước khi giao bài.');
      return;
    }
    setLiveOpError(null);

    if (isLive && liveTeacherToken) {
      try {
        const res = await assignLiveDiagnostic(liveTeacherToken, {
          studentIds: validDisStudentIds,
          startDate: disStart,
          endDate: disEnd,
          sessionsMissed: Math.max(1, Number(disSessions) || 1),
          lessonTitle: disLesson,
          disruptionType: disType,
          teacherNote: disNote,
          knowledgeIds: disKnowledgeIds,
        });
        setDisNote('');
        await onRefreshLiveTeacher?.();
        setAiStatusMsg({
          type: 'success',
          text: `Đã giao bài đánh giá chẩn đoán thực tế cho ${res.assignedCount} học sinh qua máy chủ Live.`,
        });
        setLiveOpNotice(`Đã giao bài chẩn đoán cho ${res.assignedCount} học sinh.`);
      } catch (err) {
        setLiveOpError(err instanceof Error ? err.message : 'Không thể giao bài đánh giá Live.');
      }
      return;
    }

    const diagQuestions = store.questions.filter(
      (q) => q.phase === 'diagnostic' && disKnowledgeIds.includes(q.knowledgeId)
    );

    const newDisruptions: DisruptionRecord[] = [];
    const newAssessments: DiagnosticAssessment[] = [];

    validDisStudentIds.forEach((stuId, idx) => {
      const disId = `DIS-${Date.now()}-${idx}`;
      newDisruptions.push({
        id: disId,
        studentId: stuId,
        classId: store.classroom.id,
        startDate: disStart,
        endDate: disEnd,
        sessionsMissed: Math.max(1, Number(disSessions) || 1),
        subject: disSubject,
        topic: disTopic,
        lessonTitle: disLesson,
        knowledgeIds: disKnowledgeIds,
        curriculumRequirement: disKnowledgeIds
          .map((k) => `${k}: ${KNOWLEDGE_MAP_BY_ID[k].shortTitle}`)
          .join('; '),
        materialsNote: 'Bộ học liệu đã duyệt trên LearnLoop',
        teacherNote: disNote || 'Ghi nhận gián đoạn học tập (không lưu dữ liệu bệnh lý).',
        disruptionType: disType,
        createdAt: new Date().toISOString(),
      });

      newAssessments.push({
        id: `ASM-${Date.now()}-${idx}`,
        studentId: stuId,
        disruptionId: disId,
        title: `Đánh giá chẩn đoán: ${disLesson}`,
        knowledgeIds: disKnowledgeIds,
        questionIds: diagQuestions.map((q) => q.id),
        status: 'assigned',
        responses: [],
        knowledgeBreakdown: [],
        totalCorrect: 0,
        totalQuestions: diagQuestions.length,
        isDemoData: true,
      });
    });

    onUpdateStore((prev) => ({
      ...prev,
      disruptions: [...newDisruptions, ...prev.disruptions],
      // Thay thế bài đánh giá đang chờ của cùng học sinh để dễ làm ngay ở Không gian Học sinh
      assessments: [
        ...newAssessments,
        ...prev.assessments.filter((a) => !validDisStudentIds.includes(a.studentId) || a.status === 'submitted'),
      ],
    }));
    setDisNote('');
    setAiStatusMsg({
      type: 'success',
      text: `Đã ghi nhận gián đoạn và tạo bài đánh giá chẩn đoán (${diagQuestions.length} câu) cho ${validDisStudentIds.length} học sinh.`,
    });
  };

  const handleAssignDiagnosticQuick = async (
    targetStudentIds: string[],
    onlyUnassigned: boolean
  ) => {
    const cleanTargets = onlyUnassigned
      ? targetStudentIds.filter((id) => !store.assessments.some((a) => a.studentId === id))
      : targetStudentIds;

    if (cleanTargets.length === 0) {
      setLiveOpNotice('Tất cả học sinh được chọn đã có bài đánh giá rồi.');
      return;
    }

    setAssigningDiagnostic(true);
    setLiveOpError(null);
    setLiveOpNotice(null);
    try {
      const title =
        quickAssignTitle.trim() || 'Đánh giá chẩn đoán Số thập phân (16 câu)';
      if (isLive && liveTeacherToken) {
        const res = await assignLiveDiagnostic(liveTeacherToken, {
          studentIds: cleanTargets,
          onlyUnassigned,
          lessonTitle: title,
          knowledgeIds: ALL_KNOWLEDGE_IDS,
        });
        await onRefreshLiveTeacher?.();
        setLiveOpNotice(
          `Đã giao bài đánh giá chẩn đoán 16 câu cho ${res.assignedCount} học sinh qua máy chủ Live.`
        );
        return;
      }

      const diagQuestions = store.questions.filter(
        (q) =>
          q.phase === 'diagnostic' &&
          q.approvalStatus === 'approved' &&
          ALL_KNOWLEDGE_IDS.includes(q.knowledgeId)
      );

      const newDisruptions: DisruptionRecord[] = [];
      const newAssessments: DiagnosticAssessment[] = [];
      cleanTargets.forEach((stuId, idx) => {
        const disId = `DIS-${Date.now()}-${idx}`;
        newDisruptions.push({
          id: disId,
          studentId: stuId,
          classId: store.classroom.id,
          startDate: disStart,
          endDate: disEnd,
          sessionsMissed: Math.max(1, Number(disSessions) || 1),
          subject: 'Toán',
          topic: 'Số thập phân',
          lessonTitle: title,
          knowledgeIds: ALL_KNOWLEDGE_IDS,
          curriculumRequirement: ALL_KNOWLEDGE_IDS.map(
            (k) => `${k}: ${KNOWLEDGE_MAP_BY_ID[k].shortTitle}`
          ).join('; '),
          materialsNote: 'Bộ học liệu đã duyệt trên LearnLoop',
          teacherNote: 'Giao bài chẩn đoán 16 câu trực tuyến.',
          disruptionType: 'nghỉ_học',
          createdAt: new Date().toISOString(),
        });
        newAssessments.push({
          id: `ASM-${Date.now()}-${idx}`,
          studentId: stuId,
          disruptionId: disId,
          title: `Đánh giá chẩn đoán: ${title}`,
          knowledgeIds: ALL_KNOWLEDGE_IDS,
          questionIds: diagQuestions.map((q) => q.id),
          status: 'assigned',
          responses: [],
          knowledgeBreakdown: [],
          totalCorrect: 0,
          totalQuestions: diagQuestions.length,
          isDemoData: true,
        });
      });

      onUpdateStore((prev) => ({
        ...prev,
        disruptions: [...newDisruptions, ...prev.disruptions],
        assessments: [
          ...newAssessments,
          ...prev.assessments.filter(
            (a) => !cleanTargets.includes(a.studentId) || a.status === 'submitted'
          ),
        ],
      }));
      setLiveOpNotice(
        `Đã giao bài đánh giá chẩn đoán (${diagQuestions.length} câu) cho ${cleanTargets.length} học sinh.`
      );
    } catch (err) {
      setLiveOpError(
        err instanceof Error ? err.message : 'Không thể giao bài đánh giá chẩn đoán.'
      );
    } finally {
      setAssigningDiagnostic(false);
    }
  };

  const handleRunLiveGeminiAnalysis = async (targetStudentId: string) => {
    const student = activeStudents.find((s) => s.id === targetStudentId);
    const assessment = store.assessments.find(
      (a) => a.studentId === targetStudentId && a.status === 'submitted'
    );
    if (!student || !assessment) {
      setAiStatusMsg({
        type: 'warning',
        text: 'Học sinh này chưa nộp bài đánh giá chẩn đoán nên chưa có dữ liệu để AI phân tích.',
      });
      return;
    }

    const disruption = store.disruptions.find((d) => d.id === assessment.disruptionId);
    setAiLoading(true);
    setAiStatusMsg(null);

    try {
      const { bundle, notice, status, errorCategory, httpStatus } = await requestDiagnosticAnalysis({
        student,
        disruption,
        assessment,
        questions: store.questions,
        authToken: isLive ? liveTeacherToken : undefined,
      });

      // Chuyển phân tích thành bản nháp lộ trình AI (CHỜ GIÁO VIÊN DUYỆT — học sinh chưa thấy ngay!)
      const candidateNodes = bundle.nodeAnalyses
        .filter((n) => n.priority !== 'duy_trì' || n.correctCount < n.totalCount)
        .slice(0, 4);

      const draftSteps: LoopTaskStep[] = candidateNodes.map((n, idx) => {
        const nodeMeta = KNOWLEDGE_MAP_BY_ID[n.knowledgeId];
        const pracIds = store.questions
          .filter(
            (q) =>
              q.knowledgeId === n.knowledgeId &&
              q.phase === 'practice' &&
              q.approvalStatus === 'approved'
          )
          .map((q) => q.id);
        const reassIds = store.questions
          .filter(
            (q) =>
              q.knowledgeId === n.knowledgeId &&
              q.phase === 'reassessment' &&
              q.approvalStatus === 'approved'
          )
          .map((q) => q.id);
        const ruleSummary = assessment.knowledgeBreakdown.find(
          (b) => b.knowledgeId === n.knowledgeId
        );

        return {
          id: `STEP-${n.knowledgeId}-${Date.now()}-${idx}`,
          order: idx + 1,
          knowledgeId: n.knowledgeId,
          title: nodeMeta.title,
          reason: n.summary,
          prerequisites: n.prerequisiteKnowledge,
          summary: nodeMeta.summary,
          workedExample: nodeMeta.workedExample,
          practiceQuestionIds: pracIds,
          reassessmentQuestionIds: reassIds,
          teacherApprovedHint:
            store.questions.find(
              (q) =>
                q.knowledgeId === n.knowledgeId &&
                q.phase === 'practice' &&
                q.approvalStatus === 'approved'
            )?.teacherApprovedHint ?? nodeMeta.materialBody,
          estimatedMinutes: Number.parseInt(n.estimatedDuration, 10) || 12,
          completionCriteria: n.completionCriteria,
          minCorrectRequired: Math.max(2, reassIds.length),
          practiceCompleted: false,
          practiceCorrect: 0,
          practiceTotal: pracIds.length,
          reassessmentResponses: [],
          beforeCorrect: ruleSummary?.correctCount ?? n.correctCount,
          beforeTotal: ruleSummary?.totalCount ?? n.totalCount,
        };
      });

      const draftLoop: LearningLoopPlan = {
        id: `LOOP-${Date.now()}`,
        studentId: student.id,
        disruptionId: assessment.disruptionId,
        assessmentId: assessment.id,
        analysisId: bundle.id,
        title: `Lộ trình đề xuất · ${student.fullName}`,
        status: 'pending_review',
        dueDate: '2026-12-28',
        steps: draftSteps,
        teacherComment: 'Đang chờ giáo viên rà soát và duyệt trước khi giao cho học sinh.',
        parentNote: 'Phụ huynh đợi giáo viên xác nhận lộ trình chính thức.',
        cycleNumber: 1,
        updatedAt: new Date().toISOString(),
        isDemoData: !isLive,
        history: [
          {
            timestamp: new Date().toISOString(),
            actorRole: 'ai',
            action:
              bundle.source === 'gemini_api'
                ? `Gemini (${bundle.model}) tạo bản nháp lộ trình`
                : 'Phương án quy tắc tạo bản nháp lộ trình',
            detail: bundle.overallSummary.slice(0, 120),
          },
        ],
      };

      const logEntry: AIAuditLog = {
        id: `LOG-${Date.now()}`,
        timestamp: bundle.createdAt,
        model: bundle.model,
        promptVersion: bundle.promptVersion,
        task: 'diagnostic_analysis',
        anonymousStudentCode: bundle.anonymousCode,
        status,
        errorCategory,
        httpStatus,
        latencyMs: bundle.latencyMs,
        source: bundle.source,
        reviewStatus: 'chưa_duyệt',
        summary: bundle.overallSummary.slice(0, 140),
        isDemoData: !isLive,
      };

      if (isLive && liveTeacherToken) {
        await saveLiveAIAnalysisDraft(liveTeacherToken, {
          bundle: { ...bundle, isDemoData: false },
          draftLoop,
          aiLog: logEntry,
        });
        await onRefreshLiveTeacher?.();
      } else {
        onUpdateStore((prev) => ({
          ...prev,
          analyses: [bundle, ...prev.analyses.filter((a) => a.studentId !== student.id)],
          loops: [draftLoop, ...prev.loops.filter((l) => l.studentId !== student.id)],
          aiLogs: [logEntry, ...prev.aiLogs],
        }));
      }
      setSelectedLoopId(draftLoop.id);

      setAiStatusMsg({
        type: bundle.source === 'gemini_api' ? 'success' : 'warning',
        text:
          bundle.source === 'gemini_api'
            ? notice
              ? `Đã nhận phân tích thật từ ${bundle.model} (${bundle.latencyMs}ms). ${notice}`
              : `Đã nhận phân tích thật từ ${bundle.model} (${bundle.latencyMs}ms) và tạo bản nháp lộ trình chờ duyệt.`
            : notice || 'Đã dùng phương án quy tắc (rule-engine-fallback) để tạo bản nháp lộ trình.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi khi gọi máy chủ AI.';
      setAiStatusMsg({
        type: 'error',
        text: msg,
      });
    } finally {
      setAiLoading(false);
    }
  };

  const handleMaterialAiSummarize = async () => {
    if (!matContent.trim()) return;
    setMatAiLoading(true);
    try {
      const res = await requestMaterialSummary({
        knowledgeId: matKnowledgeId,
        title: matTitle || matKnowledgeId,
        contentText: matContent,
        authToken: isLive ? liveTeacherToken : undefined,
      });

      const newMat: LearningMaterial = {
        id: `MAT-${Date.now()}`,
        knowledgeId: matKnowledgeId,
        subject: 'Toán',
        title: matTitle.trim() || `Học liệu ${matKnowledgeId}`,
        format: matFormat,
        contentText: matContent.trim(),
        aiSummaryDraft: res.summaryDraft,
        approvalStatus: 'pending',
        createdAt: new Date().toISOString(),
        isDemoData: !isLive,
      };

      const draftQuestion: QuestionItem = {
        id: `Q-MAT-${Date.now()}`,
        knowledgeId: matKnowledgeId,
        phase: 'practice',
        level: 'thông_hiểu',
        type: 'short_essay',
        prompt: res.suggestedQuestionPrompt,
        correctAnswer: 'Giáo viên xác nhận theo học liệu',
        solution: res.summaryDraft,
        teacherApprovedHint: 'Đọc kỹ lại phần tóm tắt học liệu trước khi trả lời.',
        commonMistake: 'Bỏ sót dữ kiện trong học liệu.',
        approvalStatus: 'pending',
      };

      const aiLog: AIAuditLog = {
        id: `LOG-${Date.now()}`,
        timestamp: new Date().toISOString(),
        model: res.model,
        promptVersion: 'learnloop-v1.2',
        task: 'material_summary',
        anonymousStudentCode: 'TEACHER-MAT',
        status: res.source === 'gemini_api' ? 'success' : 'fallback',
        latencyMs: res.latencyMs,
        source: res.source,
        reviewStatus: 'chưa_duyệt',
        summary: `Tóm tắt học liệu ${matKnowledgeId} & đề xuất 1 câu hỏi chờ duyệt.`,
        isDemoData: !isLive,
      };

      if (isLive && liveTeacherToken) {
        await saveLiveMaterial(liveTeacherToken, { material: newMat, draftQuestion, aiLog });
        await onRefreshLiveTeacher?.();
      } else {
        onUpdateStore((prev) => ({
          ...prev,
          materials: [newMat, ...prev.materials],
          questions: [draftQuestion, ...prev.questions],
          aiLogs: [aiLog, ...prev.aiLogs],
        }));
      }
      setMatTitle('');
      setMatContent('');
    } finally {
      setMatAiLoading(false);
    }
  };

  const handleGenerateHintDraft = async () => {
    if (!qPrompt.trim()) return;
    setQHintLoading(true);
    try {
      const res = await requestTeacherHintDraft({
        knowledgeId: qKnowledgeId,
        prompt: qPrompt,
        commonMistake: qMistake,
        authToken: isLive ? liveTeacherToken : undefined,
      });
      setQHint(res.hintDraft);
    } finally {
      setQHintLoading(false);
    }
  };

  const handleAddQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qPrompt.trim()) return;
    const options =
      qType === 'mcq'
        ? qOptionsRaw
            .split(';')
            .map((s) => s.trim())
            .filter(Boolean)
        : qType === 'true_false'
          ? ['Đúng', 'Sai']
          : undefined;

    const newQ: QuestionItem = {
      id: `Q-CUS-${Date.now()}`,
      knowledgeId: qKnowledgeId,
      phase: qPhase,
      level: qLevel,
      type: qType,
      prompt: qPrompt.trim(),
      options,
      correctAnswer: qCorrect.trim(),
      acceptedVariants: [qCorrect.trim(), qCorrect.trim().replace(',', '.')],
      solution: qSolution.trim() || 'Xem hướng dẫn của giáo viên.',
      teacherApprovedHint: qHint.trim() || 'Đọc kỹ yêu cầu câu hỏi và kiểm tra vị trí dấu phẩy.',
      commonMistake: qMistake.trim() || 'Nhầm vị trí dấu phẩy.',
      approvalStatus: 'approved',
    };

    if (isLive && liveTeacherToken) {
      await addLiveQuestion(liveTeacherToken, newQ);
      await onRefreshLiveTeacher?.();
    } else {
      onUpdateStore((prev) => ({
        ...prev,
        questions: [newQ, ...prev.questions],
      }));
    }
    setQPrompt('');
    setQSolution('');
  };

  // Loop editing helpers
  const activeLoop = store.loops.find((l) => l.id === selectedLoopId) ?? store.loops[0];

  const updateActiveLoop = async (fn: (loop: LearningLoopPlan) => LearningLoopPlan) => {
    if (!activeLoop) return;
    const updated = fn(activeLoop);
    if (isLive && liveTeacherToken) {
      setLiveOpError(null);
      try {
        await updateLiveTeacherLoop(liveTeacherToken, activeLoop.id, updated);
        await onRefreshLiveTeacher?.();
      } catch (err) {
        setLiveOpError(err instanceof Error ? err.message : 'Không thể cập nhật lộ trình Live.');
      }
      return;
    }
    onUpdateStore((prev) => {
      const targetStudent = prev.students.find((s) => s.id === updated.studentId);
      const isApproved = updated.status === 'approved' || updated.status === 'completed';
      return {
        ...prev,
        loops: prev.loops.map((l) => (l.id === activeLoop.id ? updated : l)),
        analyses: isApproved
          ? prev.analyses.map((a) =>
              a.id === updated.analysisId || a.studentId === updated.studentId
                ? { ...a, teacherConfirmed: true }
                : a
            )
          : prev.analyses,
        aiLogs:
          isApproved && targetStudent
            ? prev.aiLogs.map((log, idx) =>
                idx ===
                  prev.aiLogs.findIndex(
                    (item) =>
                      item.anonymousStudentCode === targetStudent.anonymousCode &&
                      item.task === 'diagnostic_analysis'
                  )
                  ? { ...log, reviewStatus: 'đã_duyệt' }
                  : log
              )
            : prev.aiLogs,
      };
    });
  };

  const firebaseReady = getFirebaseReadinessStatus();

  return (
    <div className="flex flex-col gap-6 pb-12 lg:flex-row lg:items-start">
      {/* Sidebar thu gọn */}
      <aside
        className={`shrink-0 rounded-3xl border border-[#E5D5BE] bg-white p-3 shadow-sm transition-all ${
          sidebarCollapsed ? 'lg:w-20' : 'lg:w-64'
        }`}
      >
        <div className="flex items-center justify-between px-2 pb-3">
          {!sidebarCollapsed && (
            <div>
              <p className="text-xs font-extrabold text-[#0066B3]">
                Giáo viên · Lớp {store.classroom.name}
              </p>
              <p className="text-[11px] text-[#5B677A]">
                {store.liveCurrentTeacher?.displayName || store.classroom.teacherName}
                {isLive && store.liveCurrentTeacher?.username
                  ? ` (${store.liveCurrentTeacher.username})`
                  : ''}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            aria-label={sidebarCollapsed ? 'Mở rộng thanh điều hướng' : 'Thu gọn thanh điều hướng'}
            className="rounded-xl border border-[#E5D5BE] p-1.5 text-[#475569] hover:bg-[#FFF5E6]"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex flex-row gap-1.5 overflow-x-auto lg:flex-col">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                title={item.label}
                className={`flex items-center gap-2.5 whitespace-nowrap rounded-2xl px-3 py-2.5 text-left text-xs font-bold transition-colors ${
                  active
                    ? 'bg-[#0066B3] text-white'
                    : 'text-[#475569] hover:bg-[#FFF5E6] hover:text-[#243247]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main content area */}
      <div className="min-w-0 flex-1 space-y-6">
        {/* Thanh chuyển đổi gọn giữa Chế độ Minh họa (Demo) và Triển khai thực tế (Live) */}
        {onToggleLiveMode && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E5D5BE] bg-white px-4 py-2.5 text-xs shadow-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-bold text-[#65432F]">Chế độ làm việc:</span>
              <button
                type="button"
                onClick={() => onToggleLiveMode(false)}
                className={`rounded-xl px-3 py-1.5 font-bold transition-colors ${
                  !liveMode
                    ? 'bg-[#FFF5E6] text-[#F37021] ring-1 ring-[#F37021]'
                    : 'text-[#5B677A] hover:bg-[#F8FAFC]'
                }`}
              >
                Minh họa (Demo)
              </button>
              <button
                type="button"
                onClick={() => onToggleLiveMode(true)}
                className={`rounded-xl px-3 py-1.5 font-bold transition-colors ${
                  liveMode
                    ? 'bg-[#E9F6E2] text-[#255C18] ring-1 ring-[#5CA347]'
                    : 'text-[#5B677A] hover:bg-[#F8FAFC]'
                }`}
              >
                Triển khai thực tế (Live)
              </button>
            </div>

            {isLive && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] text-[#5B677A]">
                  Sao lưu gần nhất:{' '}
                  <strong className="font-mono text-[#0066B3]">
                    {liveServerStatus?.lastBackupAt
                      ? new Date(liveServerStatus.lastBackupAt).toLocaleTimeString('vi-VN')
                      : 'Chưa sao lưu'}
                  </strong>
                </span>
                {onRefreshLiveTeacher && (
                  <button
                    type="button"
                    onClick={() => onRefreshLiveTeacher()}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#0066B3] bg-[#E5F4FD] px-2.5 py-1 font-bold text-[#004A82]"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Đồng bộ
                  </button>
                )}
                {onLogoutLiveTeacher && (
                  <button
                    type="button"
                    onClick={onLogoutLiveTeacher}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E5D5BE] px-2.5 py-1 font-bold text-[#65432F]"
                  >
                    <LogOut className="h-3 w-3" />
                    Đăng xuất Live
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {liveOpError && (
          <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
            {liveOpError}
          </div>
        )}
        {liveOpNotice && (
          <div className="rounded-2xl border border-[#5CA347] bg-[#E9F6E2] px-4 py-3 text-xs font-bold text-[#255C18]">
            {liveOpNotice}
          </div>
        )}

        {liveMode && !liveTeacherToken && onSetupLiveTeacherPasscode && onLoginLiveTeacher && (
          <LiveTeacherAuthGate
            serverStatus={liveServerStatus}
            loading={liveAuthLoading}
            error={liveAuthError}
            onSetupPasscode={onSetupLiveTeacherPasscode}
            onLogin={onLoginLiveTeacher}
            onBackToDemo={() => onToggleLiveMode?.(false)}
          />
        )}

        {(!liveMode || Boolean(liveTeacherToken)) && (
          <>
        {/* SECTION 1: TỔNG QUAN */}
        {section === 'overview' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-extrabold text-[#243247]">
                    Bảng điều hành Giáo viên · Lớp {store.classroom.name}
                  </h2>
                  {isLive ? (
                    <span className="inline-flex items-center gap-1 rounded-lg bg-[#E9F6E2] px-2.5 py-1 text-xs font-extrabold text-[#255C18]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Dữ liệu thực tế · Live
                    </span>
                  ) : (
                    <DemoDataTag />
                  )}
                </div>
                <p className="mt-1 text-xs text-[#5B677A]">
                  Toàn bộ số liệu được tính trực tiếp từ hồ sơ học sinh, bài đánh giá và lộ trình hiện có.
                </p>
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={filterClassId}
                  onChange={(e) => setFilterClassId(e.target.value)}
                  className="rounded-xl border border-[#E5D5BE] bg-[#FFF5E6] px-3 py-2 text-xs font-bold"
                >
                  <option value="all">Tất cả lớp ({store.classrooms.length})</option>
                  {store.classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      Lớp {c.name}
                    </option>
                  ))}
                </select>
                <select
                  value={filterSubject}
                  onChange={(e) => setFilterSubject(e.target.value)}
                  className="rounded-xl border border-[#E5D5BE] bg-white px-3 py-2 text-xs font-bold"
                >
                  <option value="all">Tất cả môn</option>
                  <option value="Toán">Toán (Số thập phân)</option>
                  <option value="Tiếng Việt">Tiếng Việt (Sẵn sàng mở rộng)</option>
                  <option value="Khoa học">Khoa học (Sẵn sàng mở rộng)</option>
                  <option value="Lịch sử và Địa lí">Lịch sử và Địa lí (Sẵn sàng mở rộng)</option>
                </select>
              </div>
            </div>

            {dashboardStats.totalStudents === 0 ? (
              <div className="rounded-3xl border border-dashed border-[#CBD5E1] bg-white p-10 text-center space-y-3">
                <p className="text-base font-bold text-[#243247]">
                  {isLive ? 'Chưa có học sinh trong lớp Live' : 'Chưa có dữ liệu học sinh'}
                </p>
                <p className="text-xs text-[#5B677A]">
                  {isLive
                    ? 'Hãy vào mục Lớp học & Học sinh để thêm danh sách lớp 5A3, lấy mã QR chung và cấp mã truy cập cho từng em.'
                    : 'Hãy thêm học sinh hoặc khôi phục dữ liệu minh họa ở mục Lớp học & Học sinh.'}
                </p>
                {isLive && (
                  <button
                    type="button"
                    onClick={() => setSection('classes')}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#0066B3] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#004E8A]"
                  >
                    <Users className="h-4 w-4" />
                    Mở Lớp học & Học sinh để lấy QR và cấp mã
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
                  {[
                    { label: 'Tổng học sinh', value: dashboardStats.totalStudents, color: 'text-[#243247]' },
                    { label: 'Cần hỗ trợ', value: dashboardStats.needSupportStudents, color: 'text-[#E85D04]' },
                    { label: 'Đang học', value: dashboardStats.learningCount, color: 'text-[#0066B3]' },
                    { label: 'Hoàn thành', value: dashboardStats.completedLoops, color: 'text-[#255C18]' },
                    { label: 'Chờ duyệt / XN', value: dashboardStats.pendingReview, color: 'text-[#D97706]' },
                    { label: 'Tỷ lệ nhiệm vụ', value: `${dashboardStats.taskRate}%`, color: 'text-[#F37021]' },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className="rounded-2xl border border-[#E5D5BE] bg-white p-4 shadow-sm"
                    >
                      <p className="text-xs font-semibold text-[#5B677A]">{kpi.label}</p>
                      <p className={`mt-1 font-mono text-2xl font-extrabold tabular-nums ${kpi.color}`}>
                        {kpi.value}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-7">
                    <h3 className="text-base font-extrabold text-[#243247]">
                      Nhóm kiến thức cần hỗ trợ (từ kết quả chẩn đoán thực tế)
                    </h3>
                    <div className="mt-4 h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={dashboardStats.knowledgeNeedSupport}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#EFE4D2" />
                          <XAxis dataKey="code" tick={{ fontSize: 12 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 12 }} />
                          <Tooltip />
                          <Bar
                            dataKey="studentsNeedingSupport"
                            name="Số học sinh cần hỗ trợ"
                            fill="#F37021"
                            radius={[6, 6, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-5 space-y-3">
                    <h3 className="text-base font-extrabold text-[#243247]">
                      Lối tắt điều phối nhanh
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSection('ai_compare')}
                      className="flex w-full items-center justify-between rounded-2xl border border-[#0066B3] bg-[#E5F4FD] px-4 py-3 text-left text-xs font-bold text-[#004A82] hover:bg-[#D2ECFC]"
                    >
                      <span>Đối chiếu 2 hồ sơ cùng 10/16 điểm nhưng khác lỗi sai</span>
                      <GitCompareArrows className="h-4 w-4 shrink-0" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection('disruptions')}
                      className="flex w-full items-center justify-between rounded-2xl border border-[#E5D5BE] bg-[#FFF5E6] px-4 py-3 text-left text-xs font-bold text-[#65432F] hover:bg-[#FFEAD0]"
                    >
                      <span>Ghi nhận gián đoạn mới & phát đề chẩn đoán</span>
                      <CalendarX2 className="h-4 w-4 shrink-0 text-[#F37021]" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setSection('loops')}
                      className="flex w-full items-center justify-between rounded-2xl border border-[#E5D5BE] bg-white px-4 py-3 text-left text-xs font-bold text-[#243247] hover:bg-[#FFFCF7]"
                    >
                      <span>Duyệt bản nháp lộ trình AI & xác nhận hoàn thành</span>
                      <Compass className="h-4 w-4 shrink-0 text-[#5CA347]" />
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* SECTION 2: LỚP HỌC & HỌC SINH */}
        {section === 'classes' && (
          <div className="space-y-6">
            {isLive && liveTeacherToken && (
              <LiveClassQrPanel
                classNameLabel={store.classroom.name}
                studentCount={activeStudents.length}
                issuedBatch={issuedBatch}
                onClearIssuedBatch={() => setIssuedBatch([])}
                onIssueClassCodes={async (onlyMissing) => {
                  const res = await issueLiveClassCodes(
                    liveTeacherToken,
                    store.classroom.id,
                    onlyMissing
                  );
                  setIssuedBatch(res.issued);
                  await onRefreshLiveTeacher?.();
                }}
              />
            )}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm lg:col-span-4 space-y-4">
                <h3 className="text-base font-extrabold text-[#243247]">Tạo lớp / Thêm học sinh</h3>
                <form onSubmit={handleAddClass} className="flex gap-2">
                  <input
                    type="text"
                    value={newClassName}
                    onChange={(e) => setNewClassName(e.target.value)}
                    placeholder="Tên lớp mới (VD: 5A4)"
                    className="flex-1 rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    className="rounded-xl bg-[#243247] px-3 py-2 text-xs font-bold text-white"
                  >
                    Tạo lớp
                  </button>
                </form>

                <form onSubmit={handleAddSingleStudent} className="space-y-2 border-t border-[#F0E4D2] pt-3">
                  <p className="text-xs font-bold text-[#65432F]">Thêm 1 học sinh vào lớp {store.classroom.name}</p>
                  <input
                    type="text"
                    value={newStudentName}
                    onChange={(e) => setNewStudentName(e.target.value)}
                    placeholder={isLive ? 'Tên hiển thị hoặc để trống theo mã' : 'Họ và tên học sinh'}
                    className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={newStudentCode}
                    onChange={(e) => setNewStudentCode(e.target.value)}
                    placeholder="Mã định danh (VD: HS-5A3-04)"
                    className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="submit"
                    className="w-full rounded-xl bg-[#F37021] px-3 py-2 text-xs font-bold text-white"
                  >
                    Thêm học sinh
                  </button>
                </form>

                <div className="space-y-2 border-t border-[#F0E4D2] pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-bold text-[#65432F]">
                      {isLive
                        ? 'Nhập hàng loạt (mỗi dòng: Mã hoặc Họ tên, Mã)'
                        : 'Nhập nhiều học sinh (mỗi dòng: Họ tên, Mã ẩn danh)'}
                    </p>
                    <label className="cursor-pointer rounded-lg border border-[#0066B3] bg-[#E5F4FD] px-2.5 py-1 text-[11px] font-bold text-[#004A82] hover:bg-[#D0EAFA]">
                      Chọn file .csv
                      <input
                        type="file"
                        accept=".csv,text/csv,text/plain"
                        className="hidden"
                        onChange={handleCsvFileSelected}
                      />
                    </label>
                  </div>
                  <textarea
                    rows={3}
                    value={bulkCsvText}
                    onChange={(e) => setBulkCsvText(e.target.value)}
                    placeholder={
                      isLive
                        ? 'HS-5A3-01\nNguyễn Minh Anh, HS-5A3-02\nLê Gia Bảo, HS-5A3-03'
                        : 'Phạm Hải Đăng, HS-5A3-04\nVũ Thảo Vy, HS-5A3-05'
                    }
                    className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => handleBulkImportStudents()}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#0066B3] px-3 py-2 text-xs font-bold text-white"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Nhập danh sách CSV
                  </button>
                </div>
              </div>

              <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm lg:col-span-8 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-base font-extrabold text-[#243247]">
                    Danh sách học sinh ({activeStudents.length})
                  </h3>
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#94A3B8]" />
                    <input
                      type="text"
                      value={searchStudent}
                      onChange={(e) => setSearchStudent(e.target.value)}
                      placeholder="Tìm theo tên hoặc mã..."
                      className="rounded-xl border border-[#E5D5BE] pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5D5BE] text-[#65432F]">
                        <th className="py-2 pr-3 font-bold">Mã định danh</th>
                        <th className="py-2 pr-3 font-bold">Họ tên</th>
                        {isLive && <th className="py-2 pr-3 font-bold">Mã truy cập</th>}
                        <th className="py-2 pr-3 font-bold">Chẩn đoán</th>
                        <th className="py-2 pr-3 font-bold">Lộ trình</th>
                        <th className="py-2 font-bold">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeStudents
                        .filter(
                          (s) =>
                            s.fullName.toLowerCase().includes(searchStudent.toLowerCase()) ||
                            s.anonymousCode.toLowerCase().includes(searchStudent.toLowerCase())
                        )
                        .map((stu) => {
                          const asm = store.assessments.find((a) => a.studentId === stu.id);
                          const lp = store.loops.find((l) => l.studentId === stu.id);
                          const codeMeta = store.liveCodeSummaries?.[stu.id];
                          return (
                            <tr key={stu.id} className="border-b border-[#F5ECE0]">
                              <td className="py-2.5 pr-3 font-mono font-bold text-[#0066B3]">
                                {stu.anonymousCode}
                              </td>
                              <td className="py-2.5 pr-3 font-bold text-[#243247]">{stu.fullName}</td>
                              {isLive && (
                                <td className="py-2.5 pr-3">
                                  <span
                                    className={`inline-block rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold ${
                                      codeMeta?.accessCodeStatus === 'active'
                                        ? 'bg-[#E9F6E2] text-[#255C18]'
                                        : codeMeta?.accessCodeStatus === 'disabled'
                                          ? 'bg-[#FFF9E6] text-[#92400E]'
                                          : codeMeta?.accessCodeStatus === 'revoked'
                                            ? 'bg-[#FEF2F2] text-[#B91C1C]'
                                            : 'bg-[#F1F5F9] text-[#475569]'
                                    }`}
                                  >
                                    {codeMeta?.accessCodeStatus === 'active'
                                      ? `Hoạt động (${codeMeta.accessCodePrefix}***)`
                                      : codeMeta?.accessCodeStatus === 'disabled'
                                        ? `Tạm khóa (${codeMeta.accessCodePrefix}***)`
                                        : codeMeta?.accessCodeStatus === 'revoked'
                                          ? 'Đã thu hồi'
                                          : codeMeta?.accessCodeStatus === 'expired'
                                            ? 'Hết hạn'
                                            : 'Chưa cấp'}
                                  </span>
                                </td>
                              )}
                              <td className="py-2.5 pr-3 font-mono tabular-nums">
                                {asm?.status === 'submitted'
                                  ? `${asm.totalCorrect}/${asm.totalQuestions}`
                                  : asm?.status === 'in_progress'
                                    ? 'Đang làm'
                                    : asm?.status === 'assigned'
                                      ? 'Đã giao'
                                      : 'Chưa giao'}
                              </td>
                              <td className="py-2.5 pr-3">
                                {lp ? <LoopStatusTag status={lp.status} /> : 'Chưa có'}
                              </td>
                              <td className="py-2.5">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {isLive && liveTeacherToken && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          const res = await issueLiveStudentCode(
                                            liveTeacherToken,
                                            stu.id
                                          );
                                          setIssuedBatch([res.issued]);
                                          await onRefreshLiveTeacher?.();
                                        }}
                                        className="inline-flex items-center gap-1 rounded-lg border border-[#0066B3] bg-[#E5F4FD] px-2 py-1 text-[11px] font-bold text-[#004A82]"
                                      >
                                        <KeyRound className="h-3 w-3" />
                                        {codeMeta?.accessCodeStatus === 'active' ? 'Đổi mã' : 'Cấp mã'}
                                      </button>
                                      {(codeMeta?.accessCodeStatus === 'active' ||
                                        codeMeta?.accessCodeStatus === 'disabled') && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await toggleLiveStudentCode(
                                              liveTeacherToken,
                                              stu.id,
                                              codeMeta.accessCodeStatus === 'active'
                                                ? 'disabled'
                                                : 'active'
                                            );
                                            await onRefreshLiveTeacher?.();
                                          }}
                                          className="inline-flex items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-bold text-[#475569]"
                                        >
                                          {codeMeta.accessCodeStatus === 'active' ? (
                                            <>
                                              <Ban className="h-3 w-3" />
                                              Vô hiệu hóa
                                            </>
                                          ) : (
                                            <>
                                              <Unlock className="h-3 w-3 text-[#255C18]" />
                                              Mở khóa
                                            </>
                                          )}
                                        </button>
                                      )}
                                      {codeMeta?.accessCodeStatus === 'active' && (
                                        <button
                                          type="button"
                                          onClick={async () => {
                                            await revokeLiveStudentCode(liveTeacherToken, stu.id);
                                            await onRefreshLiveTeacher?.();
                                          }}
                                          className="rounded-lg border border-[#F5D782] bg-[#FFF9E6] px-2 py-1 text-[11px] font-bold text-[#8C3300]"
                                        >
                                          Thu hồi
                                        </button>
                                      )}
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setDeleteTargetStudent(stu)}
                                    className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1 text-[11px] font-bold text-[#B91C1C]"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                    Lưu trữ / Xóa
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Quản lý tài khoản Phụ huynh (Live) */}
            {isLive && liveTeacherToken && (
              <div className="rounded-3xl border border-[#B9DDA8] bg-white p-6 shadow-sm space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="flex items-center gap-2 text-lg font-extrabold text-[#243247]">
                      <HeartHandshake className="h-5 w-5 text-[#255C18]" />
                      Quản lý tài khoản Phụ huynh liên kết (Live)
                    </h3>
                    <p className="mt-1 text-xs text-[#5B677A]">
                      Cấp mã truy cập riêng cho phụ huynh theo từng học sinh. Phụ huynh chỉ xem được tiến độ và nhận xét giáo viên cho phép, không sửa được điểm hay bài làm.
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleCreateLiveParent}
                  className="grid grid-cols-1 gap-3 rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4 sm:grid-cols-12 text-xs"
                >
                  <label className="space-y-1 sm:col-span-4">
                    <span className="font-bold text-[#65432F]">Học sinh liên kết</span>
                    <select
                      value={parStudentId || activeStudents[0]?.id || ''}
                      onChange={(e) => setParStudentId(e.target.value)}
                      className="w-full rounded-xl border border-[#E5D5BE] bg-white px-3 py-2 font-semibold"
                    >
                      {activeStudents.length === 0 && (
                        <option value="">Chưa có học sinh trong lớp</option>
                      )}
                      {activeStudents.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.anonymousCode} · {s.fullName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="space-y-1 sm:col-span-3">
                    <span className="font-bold text-[#65432F]">Họ tên phụ huynh</span>
                    <input
                      type="text"
                      value={parName}
                      onChange={(e) => setParName(e.target.value)}
                      placeholder="VD: Chị Trần Thu Hà"
                      className="w-full rounded-xl border border-[#E5D5BE] bg-white px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1 sm:col-span-2">
                    <span className="font-bold text-[#65432F]">Quan hệ</span>
                    <input
                      type="text"
                      value={parRel}
                      onChange={(e) => setParRel(e.target.value)}
                      placeholder="Mẹ / Bố"
                      className="w-full rounded-xl border border-[#E5D5BE] bg-white px-3 py-2"
                    />
                  </label>
                  <div className="flex items-end sm:col-span-3">
                    <button
                      type="submit"
                      disabled={creatingParent || activeStudents.length === 0}
                      className="w-full rounded-xl bg-[#255C18] px-4 py-2 font-bold text-white hover:bg-[#1D4A13] disabled:opacity-40"
                    >
                      {creatingParent ? 'Đang tạo...' : 'Tạo & Cấp mã Phụ huynh'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1 sm:col-span-12">
                    <span className="font-bold text-[#65432F]">Quyền xem được phép:</span>
                    <label className="inline-flex items-center gap-1.5 font-semibold text-[#243247]">
                      <input
                        type="checkbox"
                        checked={parAllowAsm}
                        onChange={(e) => setParAllowAsm(e.target.checked)}
                      />
                      Kết quả chẩn đoán
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold text-[#243247]">
                      <input
                        type="checkbox"
                        checked={parAllowLoop}
                        onChange={(e) => setParAllowLoop(e.target.checked)}
                      />
                      Lộ trình & Tiến độ
                    </label>
                    <label className="inline-flex items-center gap-1.5 font-semibold text-[#243247]">
                      <input
                        type="checkbox"
                        checked={parAllowComment}
                        onChange={(e) => setParAllowComment(e.target.checked)}
                      />
                      Nhận xét giáo viên
                    </label>
                  </div>
                </form>

                {issuedParentSlip && (
                  <div className="rounded-2xl border-2 border-[#5CA347] bg-[#F7FCF5] p-4 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-extrabold text-[#255C18]">
                          Phiếu mã Phụ huynh vừa cấp (chỉ hiển thị 1 lần)
                        </p>
                        <p className="text-xs text-[#475569]">
                          Phụ huynh <strong>{issuedParentSlip.parentName}</strong> theo dõi em{' '}
                          <strong>{issuedParentSlip.studentFullName}</strong> ({issuedParentSlip.studentAnonymousCode})
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await navigator.clipboard.writeText(
                              `Mã học sinh/phụ huynh: ${issuedParentSlip.parentCode} (hoặc ${issuedParentSlip.studentAnonymousCode})\nMã truy cập phụ huynh: ${issuedParentSlip.accessCode}`
                            );
                            setCopiedParentSlip(true);
                            setTimeout(() => setCopiedParentSlip(false), 2000);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-[#255C18] px-3 py-1.5 text-xs font-bold text-white"
                        >
                          {copiedParentSlip ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedParentSlip ? 'Đã chép' : 'Sao chép mã'}
                        </button>
                        <button
                          type="button"
                          onClick={() => window.print()}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#E5D5BE] bg-white px-3 py-1.5 text-xs font-bold text-[#243247]"
                        >
                          <Printer className="h-3.5 w-3.5" />
                          In phiếu
                        </button>
                        <button
                          type="button"
                          onClick={() => setIssuedParentSlip(null)}
                          className="rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-xs font-bold text-[#475569]"
                        >
                          Đóng
                        </button>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-4 rounded-xl bg-white px-4 py-2.5 text-xs border border-[#B9DDA8]">
                      <span>
                        Mã phụ huynh: <strong className="font-mono text-[#0066B3]">{issuedParentSlip.parentCode}</strong>
                      </span>
                      <span>
                        Mã truy cập: <strong className="font-mono text-sm text-[#F37021]">{issuedParentSlip.accessCode}</strong>
                      </span>
                      <span className="text-[#5B677A]">
                        Hết hạn: {new Date(issuedParentSlip.expiresAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E5D5BE] text-[#65432F]">
                        <th className="py-2 pr-3 font-bold">Mã phụ huynh</th>
                        <th className="py-2 pr-3 font-bold">Phụ huynh</th>
                        <th className="py-2 pr-3 font-bold">Học sinh con</th>
                        <th className="py-2 pr-3 font-bold">Trạng thái mã</th>
                        <th className="py-2 pr-3 font-bold">Quyền xem</th>
                        <th className="py-2 font-bold">Thao tác</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(store.liveParentAccounts ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-4 text-center text-[#5B677A]">
                            Chưa có tài khoản phụ huynh nào được cấp trong lớp này.
                          </td>
                        </tr>
                      ) : (
                        (store.liveParentAccounts ?? []).map((p) => (
                          <tr key={p.id} className="border-b border-[#F5ECE0]">
                            <td className="py-2.5 pr-3 font-mono font-bold text-[#0066B3]">
                              {p.parentCode}
                            </td>
                            <td className="py-2.5 pr-3 font-semibold text-[#243247]">
                              {p.parentName} <span className="text-[#5B677A]">({p.relationship})</span>
                            </td>
                            <td className="py-2.5 pr-3 font-mono font-bold text-[#F37021]">
                              {p.studentAnonymousCode} · {p.studentFullName}
                            </td>
                            <td className="py-2.5 pr-3">
                              <span
                                className={`inline-block rounded-lg px-2 py-0.5 font-mono text-[11px] font-bold ${
                                  p.accessCodeStatus === 'active'
                                    ? 'bg-[#E9F6E2] text-[#255C18]'
                                    : p.accessCodeStatus === 'disabled'
                                      ? 'bg-[#FFF9E6] text-[#92400E]'
                                      : 'bg-[#FEF2F2] text-[#B91C1C]'
                                }`}
                              >
                                {p.accessCodeStatus === 'active'
                                  ? `Hoạt động (${p.accessCodePrefix}***)`
                                  : p.accessCodeStatus === 'disabled'
                                    ? 'Vô hiệu hóa'
                                    : p.accessCodeStatus === 'revoked'
                                      ? 'Đã thu hồi'
                                      : 'Hết hạn'}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="flex flex-wrap gap-2 text-[11px]">
                                <label className="inline-flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={p.allowViewAssessment}
                                    onChange={async (e) => {
                                      await updateLiveParentPermissions(liveTeacherToken, p.id, {
                                        allowViewAssessment: e.target.checked,
                                      });
                                      await onRefreshLiveTeacher?.();
                                    }}
                                  />
                                  Đánh giá
                                </label>
                                <label className="inline-flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={p.allowViewLoop}
                                    onChange={async (e) => {
                                      await updateLiveParentPermissions(liveTeacherToken, p.id, {
                                        allowViewLoop: e.target.checked,
                                      });
                                      await onRefreshLiveTeacher?.();
                                    }}
                                  />
                                  Lộ trình
                                </label>
                                <label className="inline-flex items-center gap-1">
                                  <input
                                    type="checkbox"
                                    checked={p.allowViewTeacherComment}
                                    onChange={async (e) => {
                                      await updateLiveParentPermissions(liveTeacherToken, p.id, {
                                        allowViewTeacherComment: e.target.checked,
                                      });
                                      await onRefreshLiveTeacher?.();
                                    }}
                                  />
                                  Nhận xét
                                </label>
                              </div>
                            </td>
                            <td className="py-2.5">
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res = await issueLiveParentCode(liveTeacherToken, p.id);
                                    setIssuedParentSlip(res.issued);
                                    await onRefreshLiveTeacher?.();
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg border border-[#0066B3] bg-[#E5F4FD] px-2 py-1 text-[11px] font-bold text-[#004A82]"
                                >
                                  <KeyRound className="h-3 w-3" />
                                  {p.accessCodeStatus === 'active' ? 'Đổi mã' : 'Cấp lại'}
                                </button>
                                {(p.accessCodeStatus === 'active' || p.accessCodeStatus === 'disabled') && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await toggleLiveParentStatus(
                                        liveTeacherToken,
                                        p.id,
                                        p.accessCodeStatus === 'active' ? 'disabled' : 'active'
                                      );
                                      await onRefreshLiveTeacher?.();
                                    }}
                                    className="rounded-lg border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-bold text-[#475569]"
                                  >
                                    {p.accessCodeStatus === 'active' ? 'Vô hiệu hóa' : 'Mở khóa'}
                                  </button>
                                )}
                                {p.accessCodeStatus === 'active' && (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await revokeLiveParentCode(liveTeacherToken, p.id);
                                      await onRefreshLiveTeacher?.();
                                    }}
                                    className="rounded-lg border border-[#F5D782] bg-[#FFF9E6] px-2 py-1 text-[11px] font-bold text-[#8C3300]"
                                  >
                                    Thu hồi
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* SECTION 3: GHI NHẬN GIÁN ĐOẠN */}
        {section === 'disruptions' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleCreateDisruptionAndAssessment}
              className="space-y-4 rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-6"
            >
              <div>
                <h3 className="text-lg font-extrabold text-[#243247]">
                  Ghi nhận gián đoạn & Tạo bài đánh giá chẩn đoán
                </h3>
                <p className="mt-1 text-xs text-[#5B677A]">
                  Chỉ lưu thông tin thời gian và kiến thức bỏ lỡ; tuyệt đối không yêu cầu thông tin bệnh lý cá nhân.
                </p>
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-[#65432F]">
                    Chọn một hoặc nhiều học sinh:
                  </p>
                  <div className="flex gap-2 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setDisStudentIds(activeStudents.map((s) => s.id))}
                      className="font-bold text-[#0066B3] hover:underline"
                    >
                      Chọn cả lớp ({activeStudents.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisStudentIds([])}
                      className="font-bold text-[#5B677A] hover:underline"
                    >
                      Bỏ chọn
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeStudents.map((s) => {
                    const checked = disStudentIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          setDisStudentIds((prev) =>
                            checked ? prev.filter((id) => id !== s.id) : [...prev, s.id]
                          )
                        }
                        className={`rounded-xl border px-3 py-1.5 text-xs font-bold ${
                          checked
                            ? 'border-[#F37021] bg-[#FFF5E6] text-[#F37021]'
                            : 'border-[#E2E8F0] bg-white text-[#475569]'
                        }`}
                      >
                        {s.fullName}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <label className="space-y-1">
                  <span className="font-bold">Từ ngày</span>
                  <input
                    type="date"
                    value={disStart}
                    onChange={(e) => setDisStart(e.target.value)}
                    className="w-full rounded-xl border border-[#E5D5BE] px-2.5 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Đến ngày</span>
                  <input
                    type="date"
                    value={disEnd}
                    onChange={(e) => setDisEnd(e.target.value)}
                    className="w-full rounded-xl border border-[#E5D5BE] px-2.5 py-2"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold">Số buổi lỡ</span>
                  <input
                    type="number"
                    min={1}
                    value={disSessions}
                    onChange={(e) => setDisSessions(e.target.value)}
                    className="w-full rounded-xl border border-[#E5D5BE] px-2.5 py-2"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <select
                  value={disSubject}
                  onChange={(e) => setDisSubject(e.target.value as SubjectName)}
                  className="rounded-xl border border-[#E5D5BE] px-3 py-2 font-semibold"
                >
                  <option value="Toán">Toán</option>
                  <option value="Tiếng Việt">Tiếng Việt</option>
                  <option value="Khoa học">Khoa học</option>
                  <option value="Lịch sử và Địa lí">Lịch sử và Địa lí</option>
                </select>
                <select
                  value={disType}
                  onChange={(e) => setDisType(e.target.value as DisruptionType)}
                  className="rounded-xl border border-[#E5D5BE] px-3 py-2 font-semibold"
                >
                  <option value="nghỉ_học">Nghỉ học ngắn ngày</option>
                  <option value="kỳ_nghỉ">Sau kỳ nghỉ</option>
                  <option value="chuyển_lớp">Chuyển lớp / Chuyển trường</option>
                  <option value="gián_đoạn_khác">Gián đoạn khác</option>
                </select>
              </div>

              <input
                type="text"
                value={disLesson}
                onChange={(e) => setDisLesson(e.target.value)}
                placeholder="Bài học / nội dung cần rà soát"
                className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
              />

              <div>
                <p className="mb-1.5 text-xs font-bold text-[#65432F]">
                  Mã kiến thức đưa vào bài chẩn đoán:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_KNOWLEDGE_IDS.map((kId) => {
                    const active = disKnowledgeIds.includes(kId);
                    return (
                      <button
                        key={kId}
                        type="button"
                        onClick={() =>
                          setDisKnowledgeIds((prev) =>
                            active ? prev.filter((id) => id !== kId) : [...prev, kId]
                          )
                        }
                        className={`rounded-lg px-2.5 py-1 font-mono text-xs font-bold ${
                          active
                            ? 'bg-[#0066B3] text-white'
                            : 'border border-[#E2E8F0] text-[#475569]'
                        }`}
                      >
                        {kId}
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="text"
                value={disNote}
                onChange={(e) => setDisNote(e.target.value)}
                placeholder="Ghi chú sư phạm (không nhập thông tin y tế)"
                className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
              />

              <button
                type="submit"
                className="w-full rounded-2xl bg-[#F37021] px-4 py-3 text-sm font-bold text-white hover:bg-[#E85D04]"
              >
                Lưu gián đoạn & Giao bài đánh giá chẩn đoán
              </button>
            </form>

            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-6">
              <h3 className="text-lg font-extrabold text-[#243247]">
                Lịch sử ghi nhận gián đoạn ({store.disruptions.length})
              </h3>
              <div className="mt-4 space-y-3">
                {store.disruptions.map((d) => {
                  const stu = store.students.find((s) => s.id === d.studentId);
                  return (
                    <div
                      key={d.id}
                      className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4 text-xs"
                    >
                      <div className="flex items-center justify-between font-bold text-[#243247]">
                        <span>
                          {stu?.fullName ?? d.studentId} ({stu?.anonymousCode})
                        </span>
                        <span className="font-mono text-[#0066B3]">
                          {d.sessionsMissed} buổi · {d.disruptionType}
                        </span>
                      </div>
                      <p className="mt-1 font-semibold text-[#65432F]">
                        {d.subject} · {d.lessonTitle}
                      </p>
                      <p className="mt-1 text-[#5B677A]">
                        Từ {d.startDate} đến {d.endDate} · {d.teacherNote}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* SECTION 4: KHO KIẾN THỨC & HỌC LIỆU */}
        {section === 'knowledge' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {DECIMAL_KNOWLEDGE_NODES.map((node) => (
                <div
                  key={node.id}
                  className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-bold text-[#0066B3]">{node.id}</span>
                    <span className="text-xs font-semibold text-[#5B677A]">
                      Tiên quyết:{' '}
                      {node.prerequisites.length > 0 ? node.prerequisites.join(', ') : 'Không'}
                    </span>
                  </div>
                  <h4 className="mt-1 text-base font-extrabold text-[#243247]">{node.title}</h4>
                  <p className="mt-1.5 text-xs text-[#475569]">
                    <strong>Yêu cầu cần đạt:</strong> {node.curriculumRequirement}
                  </p>
                  <p className="mt-1.5 rounded-xl bg-[#FFF5E6] p-3 text-xs text-[#65432F]">
                    {node.workedExample}
                  </p>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-5 space-y-3">
                <h3 className="text-base font-extrabold text-[#243247]">
                  Thêm học liệu & Nhờ Gemini tóm tắt chờ duyệt
                </h3>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <select
                    value={matKnowledgeId}
                    onChange={(e) => setMatKnowledgeId(e.target.value as KnowledgeId)}
                    className="rounded-xl border border-[#E5D5BE] px-3 py-2 font-mono font-bold"
                  >
                    {ALL_KNOWLEDGE_IDS.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                  <select
                    value={matFormat}
                    onChange={(e) => setMatFormat(e.target.value as LearningMaterial['format'])}
                    className="rounded-xl border border-[#E5D5BE] px-3 py-2 font-semibold"
                  >
                    <option value="văn_bản">Văn bản</option>
                    <option value="PDF">Tài liệu PDF (trích văn bản)</option>
                    <option value="DOCX">Tài liệu DOCX</option>
                    <option value="hình_ảnh">Hình ảnh minh họa</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={matTitle}
                  onChange={(e) => setMatTitle(e.target.value)}
                  placeholder="Tiêu đề học liệu"
                  className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
                />
                <textarea
                  rows={4}
                  value={matContent}
                  onChange={(e) => setMatContent(e.target.value)}
                  placeholder="Dán nội dung học liệu để lưu và nhờ Gemini AI tóm tắt + gợi ý câu hỏi..."
                  className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={matAiLoading || !matContent.trim()}
                  onClick={handleMaterialAiSummarize}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#0066B3] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
                >
                  <Sparkles className="h-4 w-4" />
                  {matAiLoading ? 'Đang tóm tắt bằng Gemini...' : 'Lưu & Tạo tóm tắt AI (chờ duyệt)'}
                </button>
              </div>

              <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-7 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-base font-extrabold text-[#243247]">
                    Kho học liệu ({store.materials.length})
                  </h3>
                  <div className="relative">
                    <Search className="absolute left-3 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
                    <input
                      type="text"
                      value={matSearch}
                      onChange={(e) => setMatSearch(e.target.value)}
                      placeholder="Tìm học liệu..."
                      className="rounded-xl border border-[#E5D5BE] pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>
                </div>
                <div className="max-h-96 space-y-2.5 overflow-y-auto pr-1">
                  {store.materials
                    .filter(
                      (m) =>
                        !matSearch.trim() ||
                        m.title.toLowerCase().includes(matSearch.toLowerCase()) ||
                        m.knowledgeId.toLowerCase().includes(matSearch.toLowerCase()) ||
                        m.contentText.toLowerCase().includes(matSearch.toLowerCase())
                    )
                    .map((m) => (
                      <div
                        key={m.id}
                        className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-3.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-mono font-bold text-[#0066B3]">
                            {m.knowledgeId} · {m.format}
                          </span>
                          <div className="flex items-center gap-2">
                            <span
                              className={`font-bold ${
                                m.approvalStatus === 'approved' ? 'text-[#255C18]' : 'text-[#D97706]'
                              }`}
                            >
                              {m.approvalStatus === 'approved' ? 'Đã duyệt' : 'Chờ duyệt'}
                            </span>
                            {m.approvalStatus === 'pending' && (
                              <button
                                type="button"
                                onClick={async () => {
                                  if (isLive && liveTeacherToken) {
                                    await approveLiveMaterial(liveTeacherToken, m.id);
                                    await onRefreshLiveTeacher?.();
                                    return;
                                  }
                                  onUpdateStore((prev) => ({
                                    ...prev,
                                    materials: prev.materials.map((item) =>
                                      item.id === m.id ? { ...item, approvalStatus: 'approved' } : item
                                    ),
                                  }));
                                }}
                                className="rounded-lg bg-[#5CA347] px-2.5 py-1 font-bold text-white"
                              >
                                Duyệt dùng
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateStore((prev) => ({
                                  ...prev,
                                  materials: prev.materials.filter((item) => item.id !== m.id),
                                }))
                              }
                              aria-label="Xóa học liệu"
                              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-1 text-[#B91C1C]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="mt-1 font-bold text-[#243247]">{m.title}</p>
                        <p className="mt-1 text-[#475569]">{m.aiSummaryDraft || m.contentText}</p>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 5: NGÂN HÀNG CÂU HỎI */}
        {section === 'questions' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleAddQuestion}
              className="space-y-3 rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm lg:col-span-5"
            >
              <h3 className="text-base font-extrabold text-[#243247]">Tạo câu hỏi mới</h3>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <select
                  value={qKnowledgeId}
                  onChange={(e) => setQKnowledgeId(e.target.value as KnowledgeId)}
                  className="rounded-xl border border-[#E5D5BE] px-2.5 py-2 font-mono font-bold"
                >
                  {ALL_KNOWLEDGE_IDS.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
                <select
                  value={qPhase}
                  onChange={(e) => setQPhase(e.target.value as QuestionPhase)}
                  className="rounded-xl border border-[#E5D5BE] px-2.5 py-2 font-semibold"
                >
                  <option value="diagnostic">Chẩn đoán</option>
                  <option value="practice">Luyện tập</option>
                  <option value="reassessment">Đánh giá lại</option>
                </select>
                <select
                  value={qType}
                  onChange={(e) => setQType(e.target.value as QuestionType)}
                  className="rounded-xl border border-[#E5D5BE] px-2.5 py-2 font-semibold"
                >
                  <option value="mcq">Trắc nghiệm</option>
                  <option value="true_false">Đúng / Sai</option>
                  <option value="fill_blank">Điền đáp án</option>
                  <option value="word_problem">Bài toán có lời văn</option>
                  <option value="matching">Ghép nối</option>
                  <option value="ordering">Sắp xếp</option>
                  <option value="short_essay">Tự luận ngắn</option>
                </select>
                <select
                  value={qLevel}
                  onChange={(e) => setQLevel(e.target.value as QuestionLevel)}
                  className="rounded-xl border border-[#E5D5BE] px-2.5 py-2 font-semibold"
                >
                  <option value="nhận_biết">Nhận biết</option>
                  <option value="thông_hiểu">Thông hiểu</option>
                  <option value="vận_dụng">Vận dụng</option>
                </select>
              </div>
              <textarea
                rows={2}
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                placeholder="Nội dung câu hỏi..."
                className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
              />
              {qType === 'mcq' && (
                <input
                  type="text"
                  value={qOptionsRaw}
                  onChange={(e) => setQOptionsRaw(e.target.value)}
                  placeholder="Các lựa chọn cách nhau bằng dấu ;"
                  className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
                />
              )}
              <input
                type="text"
                value={qCorrect}
                onChange={(e) => setQCorrect(e.target.value)}
                placeholder="Đáp án đúng"
                className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={qMistake}
                onChange={(e) => setQMistake(e.target.value)}
                placeholder="Lỗi sai thường gặp"
                className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
              />
              <div className="flex gap-2">
                <input
                  type="text"
                  value={qHint}
                  onChange={(e) => setQHint(e.target.value)}
                  placeholder="Gợi ý cho Loopi"
                  className="flex-1 rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={qHintLoading || !qPrompt.trim()}
                  onClick={handleGenerateHintDraft}
                  className="rounded-xl bg-[#FFF5E6] px-3 py-2 text-xs font-bold text-[#F37021] disabled:opacity-40"
                >
                  {qHintLoading ? '...' : 'AI gợi ý'}
                </button>
              </div>
              <input
                type="text"
                value={qSolution}
                onChange={(e) => setQSolution(e.target.value)}
                placeholder="Lời giải chi tiết"
                className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="w-full rounded-xl bg-[#F37021] px-4 py-2.5 text-xs font-bold text-white"
              >
                Lưu vào ngân hàng câu hỏi
              </button>
            </form>

            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm lg:col-span-7 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-extrabold text-[#243247]">
                  Ngân hàng câu hỏi ({store.questions.length})
                </h3>
                <div className="flex flex-wrap gap-2 text-xs">
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-[#94A3B8]" />
                    <input
                      type="text"
                      value={qSearch}
                      onChange={(e) => setQSearch(e.target.value)}
                      placeholder="Tìm câu hỏi..."
                      className="rounded-xl border border-[#E5D5BE] pl-7 pr-2.5 py-1.5 text-xs"
                    />
                  </div>
                  <select
                    value={qFilterKnowledge}
                    onChange={(e) => setQFilterKnowledge(e.target.value)}
                    className="rounded-xl border border-[#E5D5BE] px-2.5 py-1.5 font-mono font-bold"
                  >
                    <option value="all">Tất cả mã</option>
                    {ALL_KNOWLEDGE_IDS.map((id) => (
                      <option key={id} value={id}>
                        {id}
                      </option>
                    ))}
                  </select>
                  <select
                    value={qFilterPhase}
                    onChange={(e) => setQFilterPhase(e.target.value)}
                    className="rounded-xl border border-[#E5D5BE] px-2.5 py-1.5 font-semibold"
                  >
                    <option value="all">Mọi vòng</option>
                    <option value="diagnostic">Chẩn đoán</option>
                    <option value="practice">Luyện tập</option>
                    <option value="reassessment">Đánh giá lại</option>
                  </select>
                </div>
              </div>

              <div className="max-h-[480px] space-y-2.5 overflow-y-auto pr-1">
                {store.questions
                  .filter(
                    (q) =>
                      (qFilterKnowledge === 'all' || q.knowledgeId === qFilterKnowledge) &&
                      (qFilterPhase === 'all' || q.phase === qFilterPhase) &&
                      (!qSearch.trim() ||
                        q.prompt.toLowerCase().includes(qSearch.toLowerCase()) ||
                        q.id.toLowerCase().includes(qSearch.toLowerCase()))
                  )
                  .map((q) => (
                    <div
                      key={q.id}
                      className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono font-bold text-[#0066B3]">
                          {q.id} · {q.knowledgeId} · {q.phase} · {q.type}
                        </span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-bold ${
                              q.approvalStatus === 'approved' ? 'text-[#255C18]' : 'text-[#D97706]'
                            }`}
                          >
                            {q.approvalStatus === 'approved' ? 'Đã duyệt' : 'Chờ duyệt'}
                          </span>
                          {q.approvalStatus === 'pending' && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (isLive && liveTeacherToken) {
                                  await approveLiveQuestion(liveTeacherToken, q.id, 'approved');
                                  await onRefreshLiveTeacher?.();
                                  return;
                                }
                                onUpdateStore((prev) => ({
                                  ...prev,
                                  questions: prev.questions.map((item) =>
                                    item.id === q.id
                                      ? { ...item, approvalStatus: 'approved' as ApprovalStatus }
                                      : item
                                  ),
                                }));
                              }}
                              className="rounded-lg bg-[#5CA347] px-2 py-0.5 font-bold text-white"
                            >
                              Duyệt
                            </button>
                          )}
                          {q.id.startsWith('Q-CUS-') || q.id.startsWith('Q-MAT-') ? (
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateStore((prev) => ({
                                  ...prev,
                                  questions: prev.questions.filter((item) => item.id !== q.id),
                                }))
                              }
                              aria-label="Xóa câu hỏi"
                              className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-1 text-[#B91C1C]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          ) : null}
                        </div>
                      </div>
                      <p className="mt-1 font-bold text-[#243247]">{q.prompt}</p>
                      <p className="mt-1 text-[#5B677A]">
                        Đáp án: <strong>{q.correctAnswer}</strong> · Lỗi thường gặp: {q.commonMistake}
                      </p>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        )}

        {/* SECTION 6: ĐÁNH GIÁ & CHẤM BÀI (GIAO BÀI 16 CÂU, TRẠNG THÁI, CHI TIẾT & SO SÁNH TRƯỚC/SAU) */}
        {section === 'assessments' && (() => {
          const studentAssessmentRows = activeStudents.map((stu) => ({
            student: stu,
            assessment: store.assessments.find((a) => a.studentId === stu.id),
            loop: store.loops.find((l) => l.studentId === stu.id),
          }));

          const unassignedIds = studentAssessmentRows
            .filter((r) => !r.assessment)
            .map((r) => r.student.id);
          const assignedCount = studentAssessmentRows.filter(
            (r) => r.assessment?.status === 'assigned'
          ).length;
          const inProgressCount = studentAssessmentRows.filter(
            (r) => r.assessment?.status === 'in_progress'
          ).length;
          const submittedCount = studentAssessmentRows.filter(
            (r) => r.assessment?.status === 'submitted'
          ).length;

          return (
            <div className="space-y-5">
              {/* Khung giao bài nhanh & thống kê trạng thái */}
              <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h3 className="text-lg font-extrabold text-[#243247]">
                      Giao bài Đánh giá chẩn đoán 16 câu & Theo dõi bài làm
                    </h3>
                    <p className="mt-1 text-xs text-[#5B677A]">
                      Sử dụng bộ 16 câu chẩn đoán gốc (TP-01 đến TP-08). Học sinh nhận bài ngay trên
                      điện thoại/máy tính bảng và máy chủ tự động chấm điểm khi nộp.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 text-xs font-bold">
                    <span className="rounded-xl bg-[#F1F5F9] px-3 py-1.5 text-[#475569]">
                      Chưa giao: {unassignedIds.length}
                    </span>
                    <span className="rounded-xl bg-[#E5F4FD] px-3 py-1.5 text-[#004A82]">
                      Đã giao: {assignedCount}
                    </span>
                    <span className="rounded-xl bg-[#FFF5D6] px-3 py-1.5 text-[#734F00]">
                      Đang làm: {inProgressCount}
                    </span>
                    <span className="rounded-xl bg-[#E9F6E2] px-3 py-1.5 text-[#255C18]">
                      Đã nộp bài: {submittedCount}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 border-t border-[#F0E4D2] pt-4">
                  <input
                    type="text"
                    value={quickAssignTitle}
                    onChange={(e) => setQuickAssignTitle(e.target.value)}
                    placeholder="Tên bài đánh giá chẩn đoán 16 câu..."
                    className="min-w-[240px] flex-1 rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 text-xs font-semibold"
                  />
                  <button
                    type="button"
                    disabled={assigningDiagnostic || unassignedIds.length === 0}
                    onClick={() =>
                      handleAssignDiagnosticQuick(
                        activeStudents.map((s) => s.id),
                        true
                      )
                    }
                    className="inline-flex items-center gap-2 rounded-xl bg-[#F37021] px-4 py-2.5 text-xs font-extrabold text-white hover:bg-[#E85D04] disabled:opacity-45"
                  >
                    <ClipboardCheck className="h-4 w-4" />
                    {assigningDiagnostic
                      ? 'Đang giao bài...'
                      : `Giao bài cho tất cả học sinh (${unassignedIds.length} chưa giao)`}
                  </button>
                </div>
              </div>

              {studentAssessmentRows.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#CBD5E1] bg-white p-8 text-center text-xs text-[#5B677A]">
                  Chưa có học sinh trong lớp. Cô giáo vui lòng thêm học sinh ở mục{' '}
                  <strong>Lớp học & Học sinh</strong> trước khi giao bài.
                </div>
              ) : (
                studentAssessmentRows.map(({ student: stu, assessment: asm, loop: stuLoop }) => {
                  const essayResponses =
                    asm?.responses.filter((r) => r.needsTeacherReview) ?? [];
                  const expanded = expandedAssessmentStudentId === stu.id;
                  const statusLabel = !asm
                    ? 'Chưa giao'
                    : asm.status === 'submitted'
                      ? 'Đã nộp bài'
                      : asm.status === 'in_progress'
                        ? 'Đang làm'
                        : 'Đã giao';
                  const statusStyle = !asm
                    ? 'bg-[#F1F5F9] text-[#475569]'
                    : asm.status === 'submitted'
                      ? 'bg-[#E9F6E2] text-[#255C18]'
                      : asm.status === 'in_progress'
                        ? 'bg-[#FFF5D6] text-[#734F00]'
                        : 'bg-[#E5F4FD] text-[#004A82]';

                  const answeredDraftCount = asm
                    ? asm.responses.filter((r) => (r.studentAnswer ?? '').trim().length > 0).length
                    : 0;

                  return (
                    <div
                      key={stu.id}
                      className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[#0066B3]">
                              {stu.fullName} ({stu.anonymousCode})
                            </span>
                            <span className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${statusStyle}`}>
                              {statusLabel}
                            </span>
                          </div>
                          <h4 className="text-base font-extrabold text-[#243247]">
                            {asm ? asm.title : 'Chưa giao bài đánh giá chẩn đoán'}
                          </h4>
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5">
                          {asm?.status === 'submitted' ? (
                            <>
                              <span className="font-mono text-lg font-extrabold tabular-nums text-[#F37021]">
                                {asm.totalCorrect}/{asm.totalQuestions} đúng
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedAssessmentStudentId(expanded ? null : stu.id)
                                }
                                className="rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3 py-2 text-xs font-bold text-[#243247] hover:bg-[#FFF5E6]"
                              >
                                {expanded
                                  ? 'Thu gọn chi tiết'
                                  : 'Chi tiết 16 câu & Trước/Sau'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAiStudentId(stu.id);
                                  setSection('ai_compare');
                                }}
                                className="rounded-xl bg-[#0066B3] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#004E8A]"
                              >
                                Phân tích bằng Gemini AI
                              </button>
                            </>
                          ) : asm ? (
                            <span className="text-xs font-semibold text-[#5B677A]">
                              {asm.status === 'in_progress'
                                ? `Đã lưu nháp ${answeredDraftCount}/${asm.totalQuestions} câu`
                                : `Chờ học sinh mở làm (${asm.totalQuestions} câu)`}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={assigningDiagnostic}
                              onClick={() => handleAssignDiagnosticQuick([stu.id], false)}
                              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F37021] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#E85D04] disabled:opacity-45"
                            >
                              <ClipboardCheck className="h-3.5 w-3.5" />
                              Giao bài 16 câu
                            </button>
                          )}
                        </div>
                      </div>

                      {expanded && asm?.status === 'submitted' && (
                        <div className="space-y-4 border-t border-[#F0E4D2] pt-4">
                          {/* Mức độ đạt theo 8 mã kiến thức */}
                          <div>
                            <p className="mb-2 text-xs font-extrabold text-[#243247]">
                              Mức độ đạt theo từng mã kiến thức (Chẩn đoán):
                            </p>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                              {asm.knowledgeBreakdown.map((kb) => (
                                <div
                                  key={kb.knowledgeId}
                                  className="rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] p-2.5 text-xs"
                                >
                                  <div className="flex items-center justify-between font-mono font-bold">
                                    <span className="text-[#0066B3]">{kb.knowledgeId}</span>
                                    <span className="text-[#243247]">
                                      {kb.correctCount}/{kb.totalCount}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 text-[11px] font-semibold text-[#5B677A]">
                                    {KNOWLEDGE_MAP_BY_ID[kb.knowledgeId].shortTitle}
                                  </p>
                                  <p
                                    className={`mt-1 text-[11px] font-bold ${
                                      kb.masteryStatus === 'mastered'
                                        ? 'text-[#255C18]'
                                        : kb.masteryStatus === 'priority_support'
                                          ? 'text-[#B91C1C]'
                                          : 'text-[#D97706]'
                                    }`}
                                  >
                                    {kb.masteryStatus === 'mastered'
                                      ? 'Vững'
                                      : kb.masteryStatus === 'priority_support'
                                        ? 'Ưu tiên hỗ trợ'
                                        : kb.masteryStatus === 'needs_reinforcement'
                                          ? 'Cần củng cố'
                                          : 'Thiếu dữ liệu'}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>

                          {/* So sánh Trước & Sau luyện tập theo từng trạm */}
                          {stuLoop && (
                            <div className="rounded-2xl border border-[#B9DDA8] bg-[#F7FCF5] p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-extrabold text-[#255C18]">
                                  So sánh Trước & Sau luyện tập ({stuLoop.title})
                                </p>
                                <div className="flex items-center gap-2">
                                  <LoopStatusTag status={stuLoop.status} />
                                  {stuLoop.status === 'pending_confirmation' && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        if (isLive && liveTeacherToken) {
                                          await updateLiveTeacherLoop(
                                            liveTeacherToken,
                                            stuLoop.id,
                                            { status: 'completed' }
                                          );
                                          await onRefreshLiveTeacher?.();
                                          return;
                                        }
                                        onUpdateStore((prev) => ({
                                          ...prev,
                                          loops: prev.loops.map((l) =>
                                            l.id === stuLoop.id
                                              ? {
                                                  ...l,
                                                  status: 'completed',
                                                  updatedAt: new Date().toISOString(),
                                                }
                                              : l
                                          ),
                                        }));
                                      }}
                                      className="rounded-lg bg-[#5CA347] px-3 py-1.5 text-[11px] font-bold text-white hover:bg-[#498737]"
                                    >
                                      Xác nhận tiến bộ & Hoàn thành
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                  <thead>
                                    <tr className="border-b border-[#D8EAC9] text-[#255C18]">
                                      <th className="py-1.5 pr-3">Mã KT</th>
                                      <th className="py-1.5 pr-3">Trước (Chẩn đoán)</th>
                                      <th className="py-1.5 pr-3">Luyện tập</th>
                                      <th className="py-1.5 pr-3">Sau (Đánh giá lại)</th>
                                      <th className="py-1.5">Tiến bộ</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {stuLoop.steps.map((st) => {
                                      const passed =
                                        st.reassessmentCorrect !== undefined &&
                                        st.reassessmentCorrect >= st.minCorrectRequired;
                                      return (
                                        <tr key={st.id} className="border-b border-[#E9F6E2]">
                                          <td className="py-1.5 pr-3 font-mono font-bold text-[#0066B3]">
                                            {st.knowledgeId}
                                          </td>
                                          <td className="py-1.5 pr-3 font-mono">
                                            {st.beforeCorrect}/{st.beforeTotal}
                                          </td>
                                          <td className="py-1.5 pr-3">
                                            {st.practiceCompleted
                                              ? `Xong (${st.practiceCorrect}/${st.practiceTotal})`
                                              : 'Chưa xong'}
                                          </td>
                                          <td className="py-1.5 pr-3 font-mono font-bold">
                                            {st.reassessmentCorrect !== undefined
                                              ? `${st.reassessmentCorrect}/${st.reassessmentTotal}`
                                              : 'Chưa làm'}
                                          </td>
                                          <td className="py-1.5 font-bold">
                                            {passed ? (
                                              <span className="text-[#255C18]">Đạt tiêu chí</span>
                                            ) : st.reassessmentCorrect !== undefined ? (
                                              <span className="text-[#D97706]">Cần ôn lại</span>
                                            ) : (
                                              <span className="text-[#5B677A]">Đang học</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          )}

                          {/* Đáp án từng câu trong bài 16 câu */}
                          <div>
                            <p className="mb-2 text-xs font-extrabold text-[#243247]">
                              Chi tiết bài làm từng câu ({asm.responses.length} câu):
                            </p>
                            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs">
                              {asm.responses.map((r, idx) => {
                                const qObj = store.questions.find((q) => q.id === r.questionId);
                                return (
                                  <div
                                    key={r.questionId}
                                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#F0E4D2] bg-[#FFFCF7] px-3 py-2"
                                  >
                                    <div className="min-w-[200px] flex-1">
                                      <span className="font-mono font-bold text-[#0066B3]">
                                        Câu {idx + 1} ({r.knowledgeId}):
                                      </span>{' '}
                                      <span className="text-[#243247]">{qObj?.prompt ?? r.questionId}</span>
                                    </div>
                                    <div className="flex items-center gap-3">
                                      <span>
                                        HS chọn:{' '}
                                        <strong className="font-mono">
                                          {r.isBlank ? 'Bỏ trống' : r.studentAnswer}
                                        </strong>
                                      </span>
                                      <span
                                        className={`rounded-md px-2 py-0.5 font-bold ${
                                          r.isCorrect === true
                                            ? 'bg-[#E9F6E2] text-[#255C18]'
                                            : r.isBlank
                                              ? 'bg-[#FFF5D6] text-[#734F00]'
                                              : 'bg-[#FEF2F2] text-[#B91C1C]'
                                        }`}
                                      >
                                        {r.isCorrect === true
                                          ? 'Đúng'
                                          : r.isBlank
                                            ? 'Bỏ trống'
                                            : 'Sai'}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}

                      {essayResponses.length > 0 && (
                        <div className="mt-3 space-y-2 border-t border-[#F0E4D2] pt-3">
                          <p className="text-xs font-bold text-[#65432F]">
                            Câu tự luận ngắn chờ giáo viên xác nhận:
                          </p>
                          {essayResponses.map((er) => {
                            const qObj = store.questions.find((q) => q.id === er.questionId);
                            return (
                              <div
                                key={er.questionId}
                                className="rounded-xl bg-[#FFF5E6] p-3 text-xs space-y-2"
                              >
                                <p className="font-bold text-[#243247]">{qObj?.prompt}</p>
                                <p>Bài làm: {er.studentAnswer}</p>
                                {essayDrafts[er.questionId] && (
                                  <p className="rounded-lg bg-white p-2 text-[#0066B3]">
                                    {essayDrafts[er.questionId]}
                                  </p>
                                )}
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-[#65432F]">
                                    {er.teacherConfirmedCorrect === true
                                      ? 'Đã xác nhận: Đạt'
                                      : er.teacherConfirmedCorrect === false
                                        ? 'Đã xác nhận: Cần ôn thêm'
                                        : 'Chờ giáo viên xác nhận'}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (!qObj) return;
                                      const draft = await requestEssayFeedbackDraft({
                                        prompt: qObj.prompt,
                                        expectedAnswer: qObj.correctAnswer,
                                        studentAnswer: er.studentAnswer,
                                        authToken: isLive ? liveTeacherToken : undefined,
                                      });
                                      setEssayDrafts((prev) => ({
                                        ...prev,
                                        [er.questionId]: draft.commentDraft,
                                      }));
                                    }}
                                    className="rounded-lg border border-[#0066B3] bg-white px-2.5 py-1 font-bold text-[#0066B3]"
                                  >
                                    AI gợi ý nhận xét
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (isLive && liveTeacherToken) {
                                        await confirmLiveEssay(
                                          liveTeacherToken,
                                          asm!.id,
                                          er.questionId,
                                          true
                                        );
                                        await onRefreshLiveTeacher?.();
                                        return;
                                      }
                                      onUpdateStore((prev) => ({
                                        ...prev,
                                        assessments: prev.assessments.map((a) => {
                                          if (a.id !== asm!.id) return a;
                                          const updatedResponses = a.responses.map((r) =>
                                            r.questionId === er.questionId
                                              ? { ...r, teacherConfirmedCorrect: true }
                                              : r
                                          );
                                          const breakdown = computeKnowledgeBreakdown(
                                            updatedResponses,
                                            a.knowledgeIds.length > 0
                                              ? a.knowledgeIds
                                              : ALL_KNOWLEDGE_IDS
                                          );
                                          const totalCorrect = updatedResponses.filter(
                                            (r) =>
                                              r.isCorrect === true ||
                                              r.teacherConfirmedCorrect === true
                                          ).length;
                                          return {
                                            ...a,
                                            responses: updatedResponses,
                                            knowledgeBreakdown: breakdown,
                                            totalCorrect,
                                          };
                                        }),
                                      }));
                                    }}
                                    className="rounded-lg bg-[#5CA347] px-2.5 py-1 font-bold text-white"
                                  >
                                    Xác nhận Đạt
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      if (isLive && liveTeacherToken) {
                                        await confirmLiveEssay(
                                          liveTeacherToken,
                                          asm!.id,
                                          er.questionId,
                                          false
                                        );
                                        await onRefreshLiveTeacher?.();
                                        return;
                                      }
                                      onUpdateStore((prev) => ({
                                        ...prev,
                                        assessments: prev.assessments.map((a) => {
                                          if (a.id !== asm!.id) return a;
                                          const updatedResponses = a.responses.map((r) =>
                                            r.questionId === er.questionId
                                              ? { ...r, teacherConfirmedCorrect: false }
                                              : r
                                          );
                                          const breakdown = computeKnowledgeBreakdown(
                                            updatedResponses,
                                            a.knowledgeIds.length > 0
                                              ? a.knowledgeIds
                                              : ALL_KNOWLEDGE_IDS
                                          );
                                          const totalCorrect = updatedResponses.filter(
                                            (r) =>
                                              r.isCorrect === true ||
                                              r.teacherConfirmedCorrect === true
                                          ).length;
                                          return {
                                            ...a,
                                            responses: updatedResponses,
                                            knowledgeBreakdown: breakdown,
                                            totalCorrect,
                                          };
                                        }),
                                      }));
                                    }}
                                    className="rounded-lg border border-[#E85D04] bg-white px-2.5 py-1 font-bold text-[#8C3300]"
                                  >
                                    Cần ôn thêm
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          );
        })()}

        {/* SECTION 7: AI PHÂN TÍCH & ĐỐI CHIẾU 2 HỒ SƠ CÙNG ĐIỂM KHÁC LỖI SAI */}
        {section === 'ai_compare' && (
          <div className="space-y-6">
            {/* Đối chiếu 2 hồ sơ 10/16 điểm (chỉ hiển thị trong Demo Mode để bảo toàn dữ liệu minh họa) */}
            {!isLive && (
              <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-lg font-extrabold text-[#243247]">
                      Đối chiếu 2 hồ sơ cùng tổng điểm (10/16) nhưng khác khoảng trống kiến thức
                    </h3>
                    <DemoDataTag />
                  </div>
                  <p className="mt-1 text-xs text-[#5B677A]">
                    Minh chứng giá trị cốt lõi của LearnLoop: không đánh đồng các em cùng tổng điểm vào chung một bài ôn tập.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {['STU-5A3-01', 'STU-5A3-02'].map((sid) => {
                  const stu = store.students.find((s) => s.id === sid);
                  const asm = store.assessments.find((a) => a.studentId === sid);
                  const ana = store.analyses.find((a) => a.studentId === sid);
                  const lp = store.loops.find((l) => l.studentId === sid);
                  if (!stu || !asm || !ana) return null;

                  return (
                    <div
                      key={sid}
                      className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-5 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <span className="font-mono text-xs font-bold text-[#0066B3]">
                            {stu.anonymousCode}
                          </span>
                          <h4 className="text-base font-extrabold text-[#243247]">{stu.fullName}</h4>
                        </div>
                        <span className="rounded-xl bg-[#FFF5E6] px-3 py-1.5 font-mono text-sm font-extrabold text-[#F37021]">
                          Tổng: {asm.totalCorrect}/{asm.totalQuestions}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#5B677A]">
                        <span>
                          Mô hình: <span className="font-mono text-[#243247]">{ana.model}</span>
                        </span>
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                            ana.source === 'gemini_api'
                              ? 'bg-[#E9F6E2] text-[#255C18]'
                              : ana.source === 'rule_fallback'
                                ? 'bg-[#FFF5D6] text-[#734F00]'
                                : 'bg-[#E5F4FD] text-[#004A82]'
                          }`}
                        >
                          {ana.source === 'gemini_api'
                            ? 'Gemini AI thật (API trực tiếp)'
                            : ana.source === 'rule_fallback'
                              ? 'Phương án quy tắc (Fallback)'
                              : 'Kết quả lưu trước (Demo)'}
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-[#475569]">{ana.overallSummary}</p>

                      <div className="rounded-xl bg-white p-3 border border-[#F0E4D2]">
                        <p className="text-xs font-bold text-[#65432F]">
                          Lộ trình cá nhân hóa được tạo ra:
                        </p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {lp?.steps.map((st) => (
                            <span
                              key={st.id}
                              className="rounded-lg bg-[#E5F4FD] px-2.5 py-1 font-mono text-xs font-bold text-[#004A82]"
                            >
                              {st.order}. {st.knowledgeId} ({st.beforeCorrect}/{st.beforeTotal})
                            </span>
                          ))}
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={aiLoading}
                        onClick={() => handleRunLiveGeminiAnalysis(stu.id)}
                        className="inline-flex items-center gap-2 rounded-xl bg-[#0066B3] px-4 py-2 text-xs font-bold text-white hover:bg-[#004E8A] disabled:opacity-40"
                      >
                        <Cpu className="h-3.5 w-3.5" />
                        Chạy lại bằng Gemini AI thật (Server-side)
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
            )}

            {/* Chạy Gemini AI thật cho bất kỳ học sinh nào đã nộp chẩn đoán */}
            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-extrabold text-[#243247]">
                    Chạy Gemini AI thật phân tích bài chẩn đoán (Ẩn danh)
                  </h3>
                  <p className="mt-1 text-xs text-[#5B677A]">
                    Hệ thống chỉ gửi mã ẩn danh, mã kiến thức và bài làm lên máy chủ Express; AI
                    không bao giờ sửa điểm quy tắc.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={effectiveAiStudentId}
                    onChange={(e) => setAiStudentId(e.target.value)}
                    className="rounded-xl border border-[#E5D5BE] bg-[#FFF5E6] px-3 py-2 text-xs font-bold"
                  >
                    {activeStudents.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.fullName} ({s.anonymousCode})
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={aiLoading || !effectiveAiStudentId}
                    onClick={() => handleRunLiveGeminiAnalysis(effectiveAiStudentId)}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#F37021] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#E85D04] disabled:opacity-40"
                  >
                    <Sparkles className="h-4 w-4" />
                    {aiLoading ? 'Đang gọi Gemini AI...' : 'Phân tích bằng Gemini AI'}
                  </button>
                </div>
              </div>

              {aiStatusMsg && (
                <div
                  className={`rounded-2xl border px-4 py-3 text-xs font-bold ${
                    aiStatusMsg.type === 'success'
                      ? 'border-[#5CA347] bg-[#E9F6E2] text-[#255C18]'
                      : aiStatusMsg.type === 'warning'
                        ? 'border-[#D99B00] bg-[#FFF5D6] text-[#734F00]'
                        : 'border-[#DC2626] bg-[#FEF2F2] text-[#991B1B]'
                  }`}
                >
                  {aiStatusMsg.text}
                </div>
              )}

              {/* Hiển thị chi tiết kết quả phân tích của học sinh đang chọn */}
              {(() => {
                const selectedStu = activeStudents.find((s) => s.id === effectiveAiStudentId);
                const selectedAna = store.analyses.find((a) => a.studentId === effectiveAiStudentId);
                if (!selectedStu || !selectedAna) return null;
                return (
                  <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#0066B3]">
                          {selectedStu.anonymousCode}
                        </span>
                        <span className="text-sm font-extrabold text-[#243247]">
                          {selectedStu.fullName}
                        </span>
                        <span
                          className={`rounded-lg px-2.5 py-0.5 text-[11px] font-bold ${
                            selectedAna.source === 'gemini_api'
                              ? 'bg-[#E9F6E2] text-[#255C18]'
                              : selectedAna.source === 'rule_fallback'
                                ? 'bg-[#FFF5D6] text-[#734F00]'
                                : 'bg-[#E5F4FD] text-[#004A82]'
                          }`}
                        >
                          {selectedAna.source === 'gemini_api'
                            ? `Gemini AI thật · ${selectedAna.model}`
                            : selectedAna.source === 'rule_fallback'
                              ? 'Phương án quy tắc (Fallback)'
                              : 'Kết quả AI lưu trước (Demo)'}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-[11px] font-bold">
                        <span className="font-mono text-[#5B677A]">{selectedAna.latencyMs}ms</span>
                        <span
                          className={`rounded-lg px-2 py-0.5 ${
                            selectedAna.teacherConfirmed
                              ? 'bg-[#E9F6E2] text-[#255C18]'
                              : 'bg-[#FFF5E6] text-[#9A4B00]'
                          }`}
                        >
                          {selectedAna.teacherConfirmed ? 'Đã kiểm duyệt' : 'Chờ giáo viên duyệt'}
                        </span>
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-[#334155]">
                      {selectedAna.overallSummary}
                    </p>

                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                      {selectedAna.nodeAnalyses.map((node) => (
                        <div
                          key={node.knowledgeId}
                          className="rounded-xl border border-[#F0E4D2] bg-white p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs font-extrabold text-[#0066B3]">
                              {node.knowledgeId} ({node.correctCount}/{node.totalCount})
                            </span>
                            <span className="rounded-md bg-[#FFF5E6] px-2 py-0.5 text-[10px] font-bold text-[#65432F]">
                              {node.priority} · tin cậy {node.confidenceLevel}
                            </span>
                          </div>
                          <p className="text-xs font-semibold text-[#243247]">{node.summary}</p>
                          {node.observedErrors.length > 0 && (
                            <p className="text-[11px] text-[#5B677A]">
                              <span className="font-bold text-[#65432F]">Lỗi ghi nhận:</span>{' '}
                              {node.observedErrors.join('; ')}
                            </p>
                          )}
                          {node.recommendedTasks.length > 0 && (
                            <p className="text-[11px] text-[#5B677A]">
                              <span className="font-bold text-[#0066B3]">Đề xuất:</span>{' '}
                              {node.recommendedTasks.join(' • ')}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* Nhật ký AI */}
              <div className="overflow-x-auto pt-2">
                <h4 className="mb-2 text-sm font-extrabold text-[#243247]">
                  Nhật ký gọi AI & Kiểm duyệt ({store.aiLogs.length})
                </h4>
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E5D5BE] text-[#65432F]">
                      <th className="py-2 pr-3 font-bold">Thời điểm</th>
                      <th className="py-2 pr-3 font-bold">Mã ẩn danh</th>
                      <th className="py-2 pr-3 font-bold">Mô hình / Nguồn</th>
                      <th className="py-2 pr-3 font-bold">Độ trễ</th>
                      <th className="py-2 pr-3 font-bold">Kiểm duyệt</th>
                      <th className="py-2 font-bold">Tóm tắt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {store.aiLogs.map((log) => (
                      <tr key={log.id} className="border-b border-[#F5ECE0]">
                        <td className="py-2 pr-3 font-mono text-[11px]">
                          {new Date(log.timestamp).toLocaleString('vi-VN')}
                        </td>
                        <td className="py-2 pr-3 font-mono font-bold text-[#0066B3]">
                          {log.anonymousStudentCode}
                        </td>
                        <td className="py-2 pr-3">
                          <span className="font-mono font-semibold">{log.model}</span>
                          <span
                            className={`mt-0.5 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              log.source === 'gemini_api'
                                ? 'bg-[#E9F6E2] text-[#255C18]'
                                : log.source === 'rule_fallback'
                                  ? 'bg-[#FFF5D6] text-[#734F00]'
                                  : 'bg-[#E5F4FD] text-[#004A82]'
                            }`}
                          >
                            {log.source === 'gemini_api'
                              ? 'Gemini AI thật'
                              : log.source === 'rule_fallback'
                                ? 'Dự phòng quy tắc'
                                : 'Lưu trước Demo'}{' '}
                            · {log.status}
                            {log.errorCategory ? ` (${log.errorCategory})` : ''}
                            {log.httpStatus ? ` · HTTP ${log.httpStatus}` : ''}
                          </span>
                        </td>
                        <td className="py-2 pr-3 font-mono tabular-nums">{log.latencyMs}ms</td>
                        <td className="py-2 pr-3 font-bold text-[#65432F]">{log.reviewStatus}</td>
                        <td className="py-2 text-[#475569]">{log.summary}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* SECTION 8: LỘ TRÌNH CÁ NHÂN HÓA (DUYỆT, SỬA, SẮP XẾP, XÁC NHẬN HOÀN THÀNH) */}
        {section === 'loops' && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-sm font-extrabold text-[#243247]">Chọn lộ trình:</span>
                <select
                  value={activeLoop?.id ?? ''}
                  onChange={(e) => setSelectedLoopId(e.target.value)}
                  className="rounded-xl border border-[#E5D5BE] bg-[#FFF5E6] px-3 py-2 text-xs font-bold text-[#243247]"
                >
                  {store.loops.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.title} ({l.status})
                    </option>
                  ))}
                </select>
                {activeLoop && <LoopStatusTag status={activeLoop.status} />}
              </div>

              {activeLoop && (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleRunLiveGeminiAnalysis(activeLoop.studentId)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066B3] px-3 py-2 text-xs font-bold text-[#0066B3]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    AI tạo lại
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveLoop((l) => ({
                        ...l,
                        status: 'approved',
                        updatedAt: new Date().toISOString(),
                        history: [
                          ...l.history,
                          {
                            timestamp: new Date().toISOString(),
                            actorRole: 'teacher',
                            action: 'Duyệt & giao lộ trình',
                            detail: `Đã duyệt ${l.steps.length} trạm, hạn ${l.dueDate}`,
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#0066B3] px-3.5 py-2 text-xs font-bold text-white"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Duyệt & Giao cho học sinh
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveLoop((l) => ({
                        ...l,
                        status: 'completed',
                        updatedAt: new Date().toISOString(),
                        history: [
                          ...l.history,
                          {
                            timestamp: new Date().toISOString(),
                            actorRole: 'teacher',
                            action: 'Giáo viên xác nhận hoàn thành',
                            detail: `Hoàn tất vòng lặp ${l.cycleNumber}`,
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#5CA347] px-3.5 py-2 text-xs font-bold text-white"
                  >
                    Xác nhận hoàn thành
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateActiveLoop((l) => ({
                        ...l,
                        status: 'in_progress',
                        cycleNumber: l.cycleNumber + 1,
                        updatedAt: new Date().toISOString(),
                        history: [
                          ...l.history,
                          {
                            timestamp: new Date().toISOString(),
                            actorRole: 'teacher',
                            action: 'Mở vòng lặp củng cố tiếp theo',
                            detail: `Chuyển sang vòng lặp lần ${l.cycleNumber + 1}`,
                          },
                        ],
                      }))
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#F37021] bg-[#FFF5E6] px-3 py-2 text-xs font-bold text-[#F37021]"
                  >
                    Lặp lại vòng mới
                  </button>
                </div>
              )}
            </div>

            {activeLoop && (
              <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm space-y-5">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-3 text-xs">
                  <label className="space-y-1">
                    <span className="font-bold text-[#65432F]">Hạn hoàn thành</span>
                    <input
                      type="date"
                      value={activeLoop.dueDate}
                      onChange={(e) =>
                        updateActiveLoop((l) => ({ ...l, dueDate: e.target.value }))
                      }
                      className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2"
                    />
                  </label>
                  <label className="space-y-1 md:col-span-2">
                    <span className="font-bold text-[#65432F]">Lời nhắn gửi học sinh</span>
                    <input
                      type="text"
                      value={activeLoop.teacherComment}
                      onChange={(e) =>
                        updateActiveLoop((l) => ({ ...l, teacherComment: e.target.value }))
                      }
                      className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2"
                    />
                  </label>
                </div>

                {/* Thêm trạm vào lộ trình */}
                <div className="flex flex-wrap items-center gap-2 border-y border-[#F0E4D2] py-3 text-xs">
                  <span className="font-bold text-[#65432F]">Thêm trạm vào lộ trình:</span>
                  <select
                    value={addStepKnowledgeId}
                    onChange={(e) => setAddStepKnowledgeId(e.target.value as KnowledgeId)}
                    className="rounded-xl border border-[#E5D5BE] px-3 py-1.5 font-mono font-bold"
                  >
                    {ALL_KNOWLEDGE_IDS.map((kId) => (
                      <option key={kId} value={kId}>
                        {kId} · {KNOWLEDGE_MAP_BY_ID[kId].shortTitle}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const node = KNOWLEDGE_MAP_BY_ID[addStepKnowledgeId];
                      const pracIds = store.questions
                        .filter(
                          (q) =>
                            q.knowledgeId === addStepKnowledgeId &&
                            q.phase === 'practice' &&
                            q.approvalStatus === 'approved'
                        )
                        .map((q) => q.id);
                      const reassIds = store.questions
                        .filter(
                          (q) =>
                            q.knowledgeId === addStepKnowledgeId &&
                            q.phase === 'reassessment' &&
                            q.approvalStatus === 'approved'
                        )
                        .map((q) => q.id);

                      const newStep: LoopTaskStep = {
                        id: `STEP-${addStepKnowledgeId}-${Date.now()}`,
                        order: activeLoop.steps.length + 1,
                        knowledgeId: addStepKnowledgeId,
                        title: node.title,
                        reason: 'Giáo viên bổ sung trực tiếp vào lộ trình.',
                        prerequisites: node.prerequisites,
                        summary: node.summary,
                        workedExample: node.workedExample,
                        practiceQuestionIds: pracIds,
                        reassessmentQuestionIds: reassIds,
                        teacherApprovedHint: node.materialBody,
                        estimatedMinutes: 12,
                        completionCriteria: `Đạt tối thiểu 2/2 câu đánh giá lại tại ${addStepKnowledgeId}`,
                        minCorrectRequired: 2,
                        practiceCompleted: false,
                        practiceCorrect: 0,
                        practiceTotal: pracIds.length,
                        reassessmentResponses: [],
                        beforeCorrect: 0,
                        beforeTotal: 2,
                      };
                      updateActiveLoop((l) => ({ ...l, steps: [...l.steps, newStep] }));
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-[#FFF5E6] px-3 py-1.5 font-bold text-[#F37021]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Thêm trạm
                  </button>
                </div>

                {/* Danh sách các trạm có sắp xếp lên/xuống & xóa */}
                <div className="space-y-3">
                  {activeLoop.steps.map((step, index) => (
                    <div
                      key={step.id}
                      className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4 text-xs"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="rounded-lg bg-[#243247] px-2 py-0.5 font-mono font-bold text-white">
                            #{index + 1}
                          </span>
                          <span className="font-mono font-bold text-[#0066B3]">
                            {step.knowledgeId}
                          </span>
                          <span className="text-sm font-extrabold text-[#243247]">
                            {step.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() =>
                              updateActiveLoop((l) => {
                                const arr = [...l.steps];
                                [arr[index - 1], arr[index]] = [arr[index], arr[index - 1]];
                                return {
                                  ...l,
                                  steps: arr.map((s, idx) => ({ ...s, order: idx + 1 })),
                                };
                              })
                            }
                            aria-label="Di chuyển lên"
                            className="rounded-lg border border-[#E5D5BE] bg-white p-1.5 disabled:opacity-40"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index === activeLoop.steps.length - 1}
                            onClick={() =>
                              updateActiveLoop((l) => {
                                const arr = [...l.steps];
                                [arr[index], arr[index + 1]] = [arr[index + 1], arr[index]];
                                return {
                                  ...l,
                                  steps: arr.map((s, idx) => ({ ...s, order: idx + 1 })),
                                };
                              })
                            }
                            aria-label="Di chuyển xuống"
                            className="rounded-lg border border-[#E5D5BE] bg-white p-1.5 disabled:opacity-40"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateActiveLoop((l) => ({
                                ...l,
                                steps: l.steps
                                  .filter((s) => s.id !== step.id)
                                  .map((s, idx) => ({ ...s, order: idx + 1 })),
                              }))
                            }
                            aria-label="Xóa trạm"
                            className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-1.5 text-[#B91C1C]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                      <p className="mt-1.5 text-[#475569]">{step.reason}</p>
                      <p className="mt-1 font-mono text-[11px] text-[#65432F]">
                        Trước: {step.beforeCorrect}/{step.beforeTotal} · Đánh giá lại:{' '}
                        {step.reassessmentCorrect !== undefined
                          ? `${step.reassessmentCorrect}/${step.reassessmentTotal}`
                          : 'Chưa làm'}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* SECTION 9: BÁO CÁO, KHẢO SÁT & MINH CHỨNG */}
        {section === 'evidence' && (
          isLive && liveTeacherToken ? (
            <LiveBackupAndExportPanel
              store={store}
              serverStatus={liveServerStatus}
              onDownloadLiveBackup={() => fetchLiveBackupEnvelope(liveTeacherToken)}
              onImportLiveBackup={async (env) => {
                await importLiveBackupEnvelope(liveTeacherToken, env);
                await onRefreshLiveTeacher?.();
              }}
              onRefreshLive={async () => {
                await onRefreshLiveTeacher?.();
              }}
            />
          ) : (
            <EvidenceSurveyCenter
              store={store}
              onAddSurvey={(survey: Survey) =>
                onUpdateStore((prev) => ({ ...prev, surveys: [survey, ...prev.surveys] }))
              }
              onToggleSurveyStatus={(surveyId, status) =>
                onUpdateStore((prev) => ({
                  ...prev,
                  surveys: prev.surveys.map((s) => (s.id === surveyId ? { ...s, status } : s)),
                }))
              }
              onSubmitSurveyResponse={(resp: SurveyResponse) =>
                onUpdateStore((prev) => ({
                  ...prev,
                  surveyResponses: [resp, ...prev.surveyResponses],
                }))
              }
              onAddEvidencePhoto={(photo: EvidencePhoto) =>
                onUpdateStore((prev) => ({
                  ...prev,
                  evidencePhotos: [photo, ...prev.evidencePhotos],
                }))
              }
              onDeleteEvidencePhoto={(photoId) =>
                onUpdateStore((prev) => ({
                  ...prev,
                  evidencePhotos: prev.evidencePhotos.filter((p) => p.id !== photoId),
                }))
              }
              onAddTimeRecord={(record: TimeComparisonRecord) =>
                onUpdateStore((prev) => ({
                  ...prev,
                  timeRecords: [record, ...prev.timeRecords],
                }))
              }
            />
          )
        )}

        {/* SECTION 10: CÀI ĐẶT CHIBI, LOGO & BẢO MẬT */}
        {section === 'settings' && (
          <div className="space-y-6">
            {isLive && liveTeacherToken && onTokenRotated && (
              <LiveTeacherSecurityPanel
                liveTeacherToken={liveTeacherToken}
                currentTeacher={store.liveCurrentTeacher}
                teacherAccounts={store.liveTeacherAccounts ?? []}
                classrooms={store.classrooms}
                onTokenRotated={onTokenRotated}
                onRefreshLive={async () => {
                  await onRefreshLiveTeacher?.();
                }}
              />
            )}

            {/* Trạng thái Firebase & Bảo mật dữ liệu thật */}
            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#0066B3]" />
                  <h3 className="text-lg font-extrabold text-[#243247]">
                    Chế độ Demo tách biệt & Điều kiện bật Dữ liệu thật
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#E85D04] bg-[#FFF0E5] px-4 py-2 text-xs font-bold text-[#8C3300]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reset dữ liệu Demo
                </button>
              </div>

              <div className="rounded-2xl border border-[#F5D782] bg-[#FFF9E6] p-4 text-xs text-[#734F00]">
                <p className="font-bold">Trạng thái kết nối Firebase / Production:</p>
                <p className="mt-1">{firebaseReady.reason}</p>
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                {[
                  'Xác thực Firebase Auth & kiểm tra vai trò từ backend (không tự nâng quyền)',
                  'Triển khai Firestore Security Rules theo firebase-blueprint.json',
                  'Chính sách bảo vệ trẻ em, ẩn danh khi gửi AI và xác nhận của nhà trường',
                  'Không quảng cáo, không thu thập dữ liệu bệnh lý, giới hạn chi phí gọi AI (15 lượt/phút)',
                ].map((item) => (
                  <div
                    key={item}
                    className="flex items-start gap-2 rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-3"
                  >
                    <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#0066B3]" />
                    <span className="text-[#475569]">{item}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Quản lý 9 hoạt cảnh chibi & Logo FPT Education */}
            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-lg font-extrabold text-[#243247]">
                    Quản lý 9 hoạt cảnh Chibi & Logo ngực áo
                  </h3>
                  <p className="text-xs text-[#5B677A]">
                    Giữ chuẩn chibi 2D đồng phục FPT; cho phép tải ảnh PNG/WebP thay thế từng hoạt cảnh.
                  </p>
                </div>
                <label className="cursor-pointer rounded-xl border border-[#0066B3] bg-[#E5F4FD] px-3.5 py-2 text-xs font-bold text-[#004A82]">
                  Cập nhật Logo trường (PNG)
                  <input
                    type="file"
                    accept="image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const reader = new FileReader();
                      reader.onload = () => {
                        if (typeof reader.result === 'string') {
                          onUpdateStore((prev) => ({
                            ...prev,
                            customSchoolLogo: reader.result as string,
                          }));
                        }
                      };
                      reader.readAsDataURL(file);
                    }}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {(Object.keys(MASCOT_SCENE_CATALOG) as MascotSceneKey[]).map((key) => {
                  const meta = MASCOT_SCENE_CATALOG[key];
                  return (
                    <div
                      key={key}
                      className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-3.5 text-xs space-y-2"
                    >
                      <MascotImage
                        scene={key}
                        customMascots={store.customMascots}
                        schoolLogo={store.customSchoolLogo}
                        className="aspect-square w-full"
                      />
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-bold text-[#243247]">{meta.label}</p>
                          <p className="text-[11px] text-[#5B677A]">{meta.usage}</p>
                        </div>
                        <label className="cursor-pointer rounded-lg border border-[#E5D5BE] bg-white px-2.5 py-1 font-bold text-[#F37021]">
                          Thay ảnh
                          <input
                            type="file"
                            accept="image/png,image/webp,image/jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const reader = new FileReader();
                              reader.onload = () => {
                                if (typeof reader.result === 'string') {
                                  onUpdateStore((prev) => ({
                                    ...prev,
                                    customMascots: {
                                      ...prev.customMascots,
                                      [key]: reader.result as string,
                                    },
                                  }));
                                }
                              };
                              reader.readAsDataURL(file);
                            }}
                          />
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
          </>
        )}
      </div>

      {/* Modal xác nhận xóa/lưu trữ học sinh */}
      {deleteTargetStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#243247]/45 p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-xl">
            <h4 className="flex items-center gap-2 text-lg font-extrabold text-[#243247]">
              <AlertCircle className="h-5 w-5 text-[#E85D04]" />
              Xác nhận lưu trữ hồ sơ học sinh?
            </h4>
            <p className="mt-2 text-sm text-[#475569]">
              Hồ sơ <strong>{deleteTargetStudent.fullName}</strong> ({deleteTargetStudent.anonymousCode})
              sẽ được ẩn khỏi danh sách lớp hiện tại.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTargetStudent(null)}
                className="rounded-xl border border-[#CBD5E1] px-4 py-2 text-xs font-bold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={async () => {
                  const idToArchive = deleteTargetStudent.id;
                  if (isLive && liveTeacherToken) {
                    await archiveLiveStudent(liveTeacherToken, idToArchive);
                    await onRefreshLiveTeacher?.();
                    setDeleteTargetStudent(null);
                    return;
                  }
                  onUpdateStore((prev) => ({
                    ...prev,
                    students: prev.students.map((s) =>
                      s.id === idToArchive ? { ...s, archived: true } : s
                    ),
                  }));
                  setDeleteTargetStudent(null);
                }}
                className="rounded-xl bg-[#DC2626] px-4 py-2 text-xs font-bold text-white"
              >
                Xác nhận lưu trữ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal xác nhận Reset Demo */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#243247]/45 p-4">
          <div className="w-full max-w-md rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-xl">
            <h4 className="text-lg font-extrabold text-[#243247]">
              Khôi phục toàn bộ dữ liệu Minh họa (Demo)?
            </h4>
            <p className="mt-2 text-sm text-[#475569]">
              Thao tác này chỉ đặt lại dữ liệu demo trong trình duyệt về trạng thái chuẩn lớp 5A3 ban đầu, không ảnh hưởng dữ liệu thật.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="rounded-xl border border-[#CBD5E1] px-4 py-2 text-xs font-bold"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmResetOpen(false);
                  onResetDemo();
                }}
                className="rounded-xl bg-[#F37021] px-4 py-2 text-xs font-bold text-white"
              >
                Khôi phục Demo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { LogIn, LogOut, ShieldCheck } from 'lucide-react';
import {
  LearnLoopStore,
  LiveServerStatus,
  MascotPersona,
  QuestionResponse,
  UserRole,
} from './types/learnloop';
import {
  loadDemoStore,
  resetDemoStore,
  saveDemoStore,
} from './services/database/repository';
import { computeKnowledgeBreakdown } from './services/gradingService';
import { ALL_KNOWLEDGE_IDS } from './data/decimalCurriculum';
import { LearnLoopLogo } from './components/LearnLoopLogo';
import { HomePage } from './pages/HomePage';
import { StudentSpacePage } from './pages/StudentSpacePage';
import { TeacherSection, TeacherSpacePage } from './pages/TeacherSpacePage';
import { ParentSpacePage } from './pages/ParentSpacePage';
import { LiveStudentGate } from './components/LiveStudentGate';
import { AuthModal, AuthModalTab } from './components/AuthModal';
import {
  completeLivePracticeStep,
  fetchLiveParentMe,
  fetchLiveServerStatus,
  fetchLiveStudentMe,
  fetchLiveTeacherState,
  LiveParentMeResponse,
  LiveStudentMeResponse,
  loginLiveTeacher,
  logoutLiveParent,
  logoutLiveStudent,
  logoutLiveTeacher,
  saveLiveDiagnosticDraft,
  setupInitialTeacherPasscode,
  submitLiveDiagnostic,
  submitLiveReassessmentStep,
  updateLiveStudentPersona,
} from './services/liveClient';

type AppRoute = 'home' | 'student' | 'teacher' | 'parent';

function readInitialLiveQuery(): { isLiveStudentUrl: boolean; classNameFilter?: string } {
  if (typeof window === 'undefined') {
    return { isLiveStudentUrl: false };
  }
  const params = new URLSearchParams(window.location.search);
  const isLiveStudentUrl = params.get('mode') === 'live';
  const classParam = params.get('class')?.trim();
  return {
    isLiveStudentUrl,
    classNameFilter: classParam || undefined,
  };
}

function clearLiveUrlQuery() {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  if (params.has('mode') || params.has('class')) {
    window.history.replaceState({}, '', window.location.pathname);
  }
}

export default function App() {
  const initialQuery = useMemo(() => readInitialLiveQuery(), []);

  const [store, setStore] = useState<LearnLoopStore>(() => loadDemoStore());
  const [route, setRoute] = useState<AppRoute>(
    initialQuery.isLiveStudentUrl ? 'student' : 'home'
  );
  const [teacherInitSection, setTeacherInitSection] =
    useState<TeacherSection>('overview');
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<AuthModalTab>('student');

  // Live Teacher state (in-memory tokens only; never persisted to localStorage)
  const [liveTeacherMode, setLiveTeacherMode] = useState(false);
  const [liveTeacherToken, setLiveTeacherToken] = useState<string | null>(null);
  const [liveTeacherStore, setLiveTeacherStore] = useState<LearnLoopStore | null>(null);
  const [liveServerStatus, setLiveServerStatus] = useState<LiveServerStatus | null>(null);
  const [liveAuthLoading, setLiveAuthLoading] = useState(false);
  const [liveAuthError, setLiveAuthError] = useState<string | null>(null);

  // Live Student state (strictly in React JS memory; never localStorage/sessionStorage)
  const [liveStudentMode, setLiveStudentMode] = useState(initialQuery.isLiveStudentUrl);
  const [liveClassFilter, setLiveClassFilter] = useState<string | undefined>(
    initialQuery.classNameFilter
  );
  const [liveStudentToken, setLiveStudentToken] = useState<string | null>(null);
  const [liveStudentMe, setLiveStudentMe] = useState<LiveStudentMeResponse | null>(null);
  const [liveStudentSyncError, setLiveStudentSyncError] = useState<string | null>(null);

  // Live Parent state (strictly in React JS memory; read-only linked child view)
  const [liveParentMode, setLiveParentMode] = useState(false);
  const [liveParentToken, setLiveParentToken] = useState<string | null>(null);
  const [liveParentMe, setLiveParentMe] = useState<LiveParentMeResponse | null>(null);
  const [liveParentSyncError, setLiveParentSyncError] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.sessionStorage.removeItem('learnloop_live_student_token');
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    saveDemoStore(store);
  }, [store]);

  const refreshLiveStatus = useCallback(async () => {
    try {
      const status = await fetchLiveServerStatus();
      setLiveServerStatus(status);
    } catch {
      // Keep previous status if offline
    }
  }, []);

  // Refresh server status when unified auth modal opens
  useEffect(() => {
    if (authModalOpen) {
      void refreshLiveStatus();
    }
  }, [authModalOpen, refreshLiveStatus]);

  const refreshLiveTeacher = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? liveTeacherToken;
      if (!token) return;
      try {
        const res = await fetchLiveTeacherState(token);
        const { serverStatus, ...liveStore } = res;
        setLiveTeacherStore({
          ...liveStore,
          customMascots: store.customMascots,
          customSchoolLogo: store.customSchoolLogo,
          soundEnabled: store.soundEnabled,
          reducedMotion: store.reducedMotion,
        });
        setLiveServerStatus(serverStatus);
        setLiveAuthError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể đồng bộ dữ liệu Live.';
        if (
          msg.includes('401') ||
          msg.includes('hết hạn') ||
          msg.includes('hết hiệu lực') ||
          msg.includes('không hợp lệ') ||
          msg.includes('chưa đăng nhập')
        ) {
          setLiveTeacherToken(null);
          setLiveTeacherStore(null);
          setLiveAuthError('Phiên giáo viên Live đã hết hạn. Vui lòng đăng nhập lại.');
        }
      }
    },
    [
      liveTeacherToken,
      store.customMascots,
      store.customSchoolLogo,
      store.soundEnabled,
      store.reducedMotion,
    ]
  );

  const refreshLiveStudent = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? liveStudentToken;
      if (!token) return;
      try {
        const me = await fetchLiveStudentMe(token);
        setLiveStudentMe(me);
        setLiveStudentSyncError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể đồng bộ bài học Live.';
        if (
          msg.includes('thu hồi') ||
          msg.includes('tạm khóa') ||
          msg.includes('hết hạn') ||
          msg.includes('không hợp lệ') ||
          msg.includes('không còn hiệu lực')
        ) {
          setLiveStudentToken(null);
          setLiveStudentMe(null);
          try {
            window.sessionStorage.removeItem('learnloop_live_student_token');
          } catch {
            // ignore
          }
        }
        setLiveStudentSyncError(msg);
      }
    },
    [liveStudentToken]
  );

  const refreshLiveParent = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride ?? liveParentToken;
      if (!token) return;
      try {
        const me = await fetchLiveParentMe(token);
        setLiveParentMe(me);
        setLiveParentSyncError(null);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Không thể đồng bộ hồ sơ phụ huynh.';
        if (
          msg.includes('thu hồi') ||
          msg.includes('tạm khóa') ||
          msg.includes('hết hạn') ||
          msg.includes('hiệu lực') ||
          msg.includes('kết thúc')
        ) {
          setLiveParentToken(null);
          setLiveParentMe(null);
        }
        setLiveParentSyncError(msg);
      }
    },
    [liveParentToken]
  );

  // Fetch student Live profile right after authentication
  useEffect(() => {
    if (liveStudentMode && liveStudentToken && !liveStudentMe) {
      void refreshLiveStudent(liveStudentToken);
    }
  }, [liveStudentMode, liveStudentToken, liveStudentMe, refreshLiveStudent]);

  // Fetch parent Live profile right after authentication
  useEffect(() => {
    if (liveParentMode && liveParentToken && !liveParentMe) {
      void refreshLiveParent(liveParentToken);
    }
  }, [liveParentMode, liveParentToken, liveParentMe, refreshLiveParent]);

  // Auto-poll Live teacher state every 10s when active
  useEffect(() => {
    if (route !== 'teacher' || !liveTeacherMode || !liveTeacherToken) return;
    const timer = window.setInterval(() => {
      void refreshLiveTeacher();
    }, 10_000);
    return () => window.clearInterval(timer);
  }, [route, liveTeacherMode, liveTeacherToken, refreshLiveTeacher]);

  // Auto-poll Live student state every 12s while waiting for approval or synced progress
  useEffect(() => {
    if (route !== 'student' || !liveStudentMode || !liveStudentToken) return;
    const timer = window.setInterval(() => {
      void refreshLiveStudent();
    }, 12_000);
    return () => window.clearInterval(timer);
  }, [route, liveStudentMode, liveStudentToken, refreshLiveStudent]);

  // Auto-poll Live parent state every 15s when active
  useEffect(() => {
    if (route !== 'parent' || !liveParentMode || !liveParentToken) return;
    const timer = window.setInterval(() => {
      void refreshLiveParent();
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [route, liveParentMode, liveParentToken, refreshLiveParent]);

  const isLiveStudentShellLocked = liveStudentMode || Boolean(liveStudentToken);
  const isLiveParentShellLocked = liveParentMode && Boolean(liveParentToken);

  // Ngăn học sinh Live hoặc phụ huynh Live thay đổi URL / hash / popstate để truy cập vai trò khác
  useEffect(() => {
    const enforceShellLock = () => {
      if (liveStudentMode || initialQuery.isLiveStudentUrl) {
        setRoute('student');
        setAuthModalOpen(false);
        return;
      }
      if (isLiveParentShellLocked) {
        setRoute('parent');
        setAuthModalOpen(false);
      }
    };
    enforceShellLock();
    window.addEventListener('popstate', enforceShellLock);
    window.addEventListener('hashchange', enforceShellLock);
    return () => {
      window.removeEventListener('popstate', enforceShellLock);
      window.removeEventListener('hashchange', enforceShellLock);
    };
  }, [liveStudentMode, initialQuery.isLiveStudentUrl, isLiveParentShellLocked]);

  const enterRole = (
    role: UserRole,
    teacherSection: TeacherSection = 'overview',
    options?: { forceLiveStudent?: boolean; forceLiveTeacher?: boolean }
  ) => {
    if (isLiveStudentShellLocked && role !== 'student') {
      setRoute('student');
      setAuthModalOpen(false);
      return;
    }
    if (isLiveParentShellLocked && role !== 'parent') {
      setRoute('parent');
      setAuthModalOpen(false);
      return;
    }

    setStore((prev) => ({ ...prev, activeRole: role }));
    if (role === 'teacher') {
      setTeacherInitSection(teacherSection);
      if (options?.forceLiveTeacher) {
        setLiveTeacherMode(true);
        void refreshLiveStatus();
      }
    }
    if (role === 'student') {
      if (options?.forceLiveStudent) {
        setLiveStudentMode(true);
      } else if (!initialQuery.isLiveStudentUrl) {
        setLiveStudentMode(false);
        clearLiveUrlQuery();
      }
    } else {
      clearLiveUrlQuery();
    }
    if (role === 'parent' && !liveParentToken) {
      setLiveParentMode(false);
    }
    setRoute(role);
    setAuthModalOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleLiveMode = async (nextLive: boolean) => {
    setLiveTeacherMode(nextLive);
    setLiveAuthError(null);
    if (nextLive) {
      await refreshLiveStatus();
      if (liveTeacherToken) {
        await refreshLiveTeacher(liveTeacherToken);
      }
    }
  };

  const handleSetupLiveTeacherPasscode = async (payload: {
    username: string;
    displayName: string;
    password: string;
  }): Promise<boolean> => {
    setLiveAuthLoading(true);
    setLiveAuthError(null);
    try {
      const res = await setupInitialTeacherPasscode(payload);
      setLiveTeacherToken(res.token);
      setLiveServerStatus(res.status);
      await refreshLiveTeacher(res.token);
      return true;
    } catch (err) {
      setLiveAuthError(
        err instanceof Error ? err.message : 'Không thể thiết lập tài khoản giáo viên.'
      );
      await refreshLiveStatus();
      return false;
    } finally {
      setLiveAuthLoading(false);
    }
  };

  const handleLoginLiveTeacher = async (payload: {
    username: string;
    password: string;
  }): Promise<boolean> => {
    setLiveAuthLoading(true);
    setLiveAuthError(null);
    try {
      const res = await loginLiveTeacher(payload);
      setLiveTeacherToken(res.token);
      setLiveServerStatus(res.status);
      await refreshLiveTeacher(res.token);
      return true;
    } catch (err) {
      setLiveAuthError(err instanceof Error ? err.message : 'Đăng nhập Live thất bại.');
      return false;
    } finally {
      setLiveAuthLoading(false);
    }
  };

  const handleTokenRotated = async (newToken: string) => {
    setLiveTeacherToken(newToken);
    await refreshLiveTeacher(newToken);
  };

  const handleLogoutLiveTeacher = async () => {
    const token = liveTeacherToken;
    setLiveTeacherToken(null);
    setLiveTeacherStore(null);
    setLiveAuthError(null);
    if (token) {
      try {
        await logoutLiveTeacher(token);
      } catch {
        // Bỏ qua nếu token đã hết hạn hoặc mất mạng
      }
    }
  };

  const handleLogoutLiveStudent = async () => {
    const token = liveStudentToken;
    setLiveStudentToken(null);
    setLiveStudentMe(null);
    setLiveStudentSyncError(null);
    try {
      window.sessionStorage.removeItem('learnloop_live_student_token');
    } catch {
      // ignore
    }
    if (token) {
      try {
        await logoutLiveStudent(token);
      } catch {
        // Bỏ qua nếu token đã hết hạn hoặc mất mạng
      }
    }
    if (!initialQuery.isLiveStudentUrl) {
      setLiveStudentMode(false);
      setRoute('home');
    } else {
      setLiveStudentMode(true);
      setRoute('student');
    }
  };

  const handleLogoutLiveParent = async () => {
    const token = liveParentToken;
    setLiveParentToken(null);
    setLiveParentMe(null);
    setLiveParentSyncError(null);
    setLiveParentMode(false);
    if (token) {
      try {
        await logoutLiveParent(token);
      } catch {
        // Bỏ qua nếu token đã hết hạn hoặc mất mạng
      }
    }
    setRoute('home');
  };

  // Demo-only mutations (never run when in Live mode)
  const handleSaveAssessmentDraft = (
    assessmentId: string,
    responses: QuestionResponse[]
  ) => {
    setStore((prev) => ({
      ...prev,
      assessments: prev.assessments.map((a) =>
        a.id === assessmentId
          ? { ...a, status: 'in_progress', responses }
          : a
      ),
    }));
  };

  const handleSubmitDiagnostic = (
    assessmentId: string,
    responses: QuestionResponse[]
  ) => {
    setStore((prev) => {
      const target = prev.assessments.find((a) => a.id === assessmentId);
      if (!target) return prev;
      const breakdown = computeKnowledgeBreakdown(
        responses,
        target.knowledgeIds.length > 0 ? target.knowledgeIds : ALL_KNOWLEDGE_IDS
      );
      const totalCorrect = responses.filter((r) => r.isCorrect === true).length;

      return {
        ...prev,
        assessments: prev.assessments.map((a) =>
          a.id === assessmentId
            ? {
                ...a,
                status: 'submitted',
                responses,
                knowledgeBreakdown: breakdown,
                totalCorrect,
                totalQuestions: responses.length,
                submittedAt: new Date().toISOString(),
              }
            : a
        ),
        students: prev.students.map((s) => {
          if (s.id !== target.studentId) return s;
          const badges = s.badges.includes('Nhà thám hiểm tri thức')
            ? s.badges
            : [...s.badges, 'Nhà thám hiểm tri thức'];
          return { ...s, stars: s.stars + 4, badges };
        }),
      };
    });
  };

  const handleCompletePracticeStep = (
    loopId: string,
    stepId: string,
    responses: QuestionResponse[]
  ) => {
    const correct = responses.filter((r) => r.isCorrect === true).length;
    setStore((prev) => {
      const targetLoop = prev.loops.find((l) => l.id === loopId);
      if (!targetLoop) return prev;

      return {
        ...prev,
        loops: prev.loops.map((l) =>
          l.id === loopId
            ? {
                ...l,
                status: 'in_progress',
                updatedAt: new Date().toISOString(),
                steps: l.steps.map((st) =>
                  st.id === stepId
                    ? {
                        ...st,
                        practiceCompleted: true,
                        practiceCorrect: correct,
                        practiceTotal: responses.length,
                      }
                    : st
                ),
                history: [
                  ...l.history,
                  {
                    timestamp: new Date().toISOString(),
                    actorRole: 'student',
                    action: 'Hoàn thành luyện tập',
                    detail: `Bước ${stepId}: ${correct}/${responses.length} câu đúng`,
                  },
                ],
              }
            : l
        ),
        students: prev.students.map((s) => {
          if (s.id !== targetLoop.studentId) return s;
          const badges = s.badges.includes('Chiến binh kiên trì')
            ? s.badges
            : [...s.badges, 'Chiến binh kiên trì'];
          return { ...s, stars: s.stars + 3, badges };
        }),
      };
    });
  };

  const handleSubmitReassessmentStep = (
    loopId: string,
    stepId: string,
    responses: QuestionResponse[]
  ) => {
    const correct = responses.filter((r) => r.isCorrect === true).length;
    setStore((prev) => {
      const targetLoop = prev.loops.find((l) => l.id === loopId);
      if (!targetLoop) return prev;

      const updatedSteps = targetLoop.steps.map((st) =>
        st.id === stepId
          ? {
              ...st,
              reassessmentResponses: responses,
              reassessmentCorrect: correct,
              reassessmentTotal: responses.length,
            }
          : st
      );

      const allPassed = updatedSteps.every(
        (st) =>
          st.reassessmentCorrect !== undefined &&
          st.reassessmentCorrect >= st.minCorrectRequired
      );

      const stepObj = targetLoop.steps.find((st) => st.id === stepId);

      return {
        ...prev,
        loops: prev.loops.map((l) =>
          l.id === loopId
            ? {
                ...l,
                status: allPassed ? 'pending_confirmation' : 'in_progress',
                updatedAt: new Date().toISOString(),
                steps: updatedSteps,
                history: [
                  ...l.history,
                  {
                    timestamp: new Date().toISOString(),
                    actorRole: 'student',
                    action: `Đánh giá lại trạm ${stepObj?.knowledgeId ?? ''}`,
                    detail: `Đạt ${correct}/${responses.length} câu tương đương mới`,
                  },
                ],
              }
            : l
        ),
        students: prev.students.map((s) => {
          if (s.id !== targetLoop.studentId) return s;
          const nextBadges = [...s.badges];
          if (allPassed && !nextBadges.includes('Bắt nhịp thành công')) {
            nextBadges.push('Bắt nhịp thành công');
          }
          if (
            correct === responses.length &&
            !nextBadges.includes('Người chinh phục thử thách')
          ) {
            nextBadges.push('Người chinh phục thử thách');
          }
          return {
            ...s,
            stars: s.stars + 5,
            puzzlePieces: s.puzzlePieces + 1,
            badges: nextBadges,
          };
        }),
      };
    });
  };

  const liveStudentViewStore: LearnLoopStore | null = useMemo(() => {
    if (!liveStudentMe) return null;
    return {
      mode: 'live',
      activeRole: 'student',
      activeStudentId: liveStudentMe.student.id,
      activeParentId: '',
      classroom: liveStudentMe.classroom,
      classrooms: [liveStudentMe.classroom],
      students: [liveStudentMe.student],
      parentLinks: [],
      disruptions: [],
      materials: [],
      questions: liveStudentMe.questions,
      assessments: liveStudentMe.assessment ? [liveStudentMe.assessment] : [],
      analyses: [],
      loops: liveStudentMe.loop ? [liveStudentMe.loop] : [],
      aiLogs: [],
      surveys: [],
      surveyResponses: [],
      evidencePhotos: [],
      timeRecords: [],
      auditLogs: [],
      customMascots: store.customMascots,
      customSchoolLogo: store.customSchoolLogo,
      soundEnabled: store.soundEnabled,
      reducedMotion: store.reducedMotion,
    };
  }, [
    liveStudentMe,
    store.customMascots,
    store.customSchoolLogo,
    store.soundEnabled,
    store.reducedMotion,
  ]);

  const activeTeacherStore =
    liveTeacherMode && liveTeacherToken && liveTeacherStore
      ? liveTeacherStore
      : store;

  const isLiveTeacherAuthenticated = Boolean(liveTeacherMode && liveTeacherToken);
  const currentTeacherName =
    liveTeacherStore?.liveCurrentTeacher?.displayName ||
    liveTeacherStore?.classroom.teacherName ||
    'Giáo viên Live';

  const openAuthModal = (tab: AuthModalTab = 'student') => {
    setAuthModalTab(tab);
    setLiveAuthError(null);
    setAuthModalOpen(true);
  };

  return (
    <div
      className={`min-h-screen bg-[#FFFCF7] text-[#243247] ${
        store.reducedMotion ? '[&_*]:!transition-none [&_*]:!animate-none' : ''
      }`}
    >
      {/* Top Bar: ẩn hoàn toàn điều hướng 3 vai trò khi đang ở cổng/phiên Học sinh Live hoặc Phụ huynh Live */}
      <header className="sticky top-0 z-40 border-b border-[#EBDCCB] bg-[#FFFCF7]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          {isLiveStudentShellLocked ? (
            <>
              <div className="flex items-center gap-3">
                <LearnLoopLogo />
                <span className="hidden rounded-xl bg-[#FFF5E6] px-2.5 py-1 text-xs font-bold text-[#65432F] sm:inline-block">
                  FPT Bắc Giang · Lớp {liveClassFilter || liveStudentMe?.student.className || '5A3'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#E9F6E2] px-3 py-1.5 text-xs font-extrabold text-[#255C18]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {liveStudentMe
                    ? `${liveStudentMe.student.fullName} (${liveStudentMe.student.anonymousCode})`
                    : 'Không gian Học sinh'}
                </span>
                {liveStudentToken && (
                  <button
                    type="button"
                    onClick={handleLogoutLiveStudent}
                    className="inline-flex items-center gap-1 rounded-xl border border-[#E5D5BE] bg-white px-3 py-1.5 text-xs font-bold text-[#65432F] hover:bg-[#FFF5E6]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Đăng xuất
                  </button>
                )}
              </div>
            </>
          ) : isLiveParentShellLocked ? (
            <>
              <div className="flex items-center gap-3">
                <LearnLoopLogo />
                <span className="hidden rounded-xl bg-[#E9F6E2] px-2.5 py-1 text-xs font-bold text-[#255C18] sm:inline-block">
                  Phụ huynh · Lớp {liveParentMe?.classroom.name || '5A3'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#E9F6E2] px-3 py-1.5 text-xs font-extrabold text-[#255C18]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {liveParentMe
                    ? `${liveParentMe.parent.parentName} · Chỉ xem`
                    : 'Cổng Phụ huynh Live'}
                </span>
                <button
                  type="button"
                  onClick={handleLogoutLiveParent}
                  className="inline-flex items-center gap-1 rounded-xl border border-[#E5D5BE] bg-white px-3 py-1.5 text-xs font-bold text-[#65432F] hover:bg-[#FFF5E6]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Đăng xuất
                </button>
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => {
                  setLiveStudentMode(false);
                  clearLiveUrlQuery();
                  setRoute('home');
                }}
                className="text-left focus:outline-none"
              >
                <LearnLoopLogo />
              </button>

              <nav className="hidden items-center gap-6 text-sm font-bold text-[#5B677A] md:flex">
                <button
                  type="button"
                  onClick={() => {
                    setLiveStudentMode(false);
                    clearLiveUrlQuery();
                    setRoute('home');
                  }}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#243247] ${
                    route === 'home' ? 'text-[#F37021]' : ''
                  }`}
                >
                  Trang chủ
                </button>
                <button
                  type="button"
                  onClick={() =>
                    enterRole('student', 'overview', { forceLiveStudent: liveStudentMode })
                  }
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#243247] ${
                    route === 'student' ? 'text-[#F37021]' : ''
                  }`}
                >
                  Học sinh
                </button>
                <button
                  type="button"
                  onClick={() => enterRole('teacher')}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#243247] ${
                    route === 'teacher' ? 'text-[#0066B3]' : ''
                  }`}
                >
                  Giáo viên
                </button>
                <button
                  type="button"
                  onClick={() => enterRole('parent')}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-[#243247] ${
                    route === 'parent' ? 'text-[#255C18]' : ''
                  }`}
                >
                  Phụ huynh
                </button>
                <a
                  href="#huong-dan"
                  onClick={() => {
                    setLiveStudentMode(false);
                    clearLiveUrlQuery();
                    setRoute('home');
                  }}
                  className="whitespace-nowrap shrink-0 transition-colors hover:text-[#243247]"
                >
                  Hướng dẫn
                </a>
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                {isLiveTeacherAuthenticated && (
                  <div className="hidden sm:flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-xl bg-[#E5F4FD] px-3 py-1.5 text-xs font-bold text-[#004A82]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      {currentTeacherName} · Giáo viên
                    </span>
                    <button
                      type="button"
                      onClick={handleLogoutLiveTeacher}
                      className="inline-flex items-center gap-1 rounded-xl border border-[#E5D5BE] bg-white px-2.5 py-1.5 text-xs font-bold text-[#65432F] hover:bg-[#FFF5E6]"
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Đăng xuất
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => openAuthModal(route === 'parent' ? 'parent' : route === 'teacher' ? 'teacher' : 'student')}
                  className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 rounded-2xl bg-[#F37021] px-4 py-2.5 text-xs font-extrabold text-white shadow-sm transition-colors hover:bg-[#E85D04]"
                >
                  <LogIn className="h-4 w-4" />
                  {route === 'home' ? 'Đăng nhập' : 'Tài khoản / Đổi vai trò'}
                </button>
              </div>
            </>
          )}
        </div>

        {/* Mobile sub-nav (ẩn hoàn toàn trong phiên Học sinh Live hoặc Phụ huynh Live) */}
        {!isLiveStudentShellLocked && !isLiveParentShellLocked && (
          <div className="flex items-center gap-2 overflow-x-auto border-t border-[#F5ECE0] px-4 py-2 md:hidden">
            {(
              [
                { id: 'home', label: 'Trang chủ' },
                { id: 'student', label: 'Học sinh' },
                { id: 'teacher', label: 'Giáo viên' },
                { id: 'parent', label: 'Phụ huynh' },
              ] as { id: AppRoute; label: string }[]
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'home') {
                    setLiveStudentMode(false);
                    clearLiveUrlQuery();
                    setRoute('home');
                  } else {
                    enterRole(item.id as UserRole, 'overview', {
                      forceLiveStudent: item.id === 'student' && liveStudentMode,
                    });
                  }
                }}
                className={`whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-bold ${
                  route === item.id
                    ? 'bg-[#243247] text-white'
                    : 'bg-[#FFF5E6] text-[#65432F]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
        {route === 'home' && (
          <HomePage
            customMascots={store.customMascots}
            schoolLogo={store.customSchoolLogo}
            onEnterRole={(role) => enterRole(role)}
            onJumpToCompare={() => enterRole('teacher', 'ai_compare')}
          />
        )}

        {route === 'student' && liveStudentMode && (
          <>
            {!liveStudentToken || !liveStudentViewStore ? (
              <LiveStudentGate
                classNameFilter={liveClassFilter}
                isQrEntry={initialQuery.isLiveStudentUrl}
                onAuthenticated={(token) => {
                  setLiveStudentToken(token);
                  setLiveStudentSyncError(null);
                  void refreshLiveStudent(token);
                }}
                onEnterDemoSelfStudy={
                  initialQuery.isLiveStudentUrl
                    ? undefined
                    : () => {
                        setLiveStudentMode(false);
                        setLiveClassFilter(undefined);
                        clearLiveUrlQuery();
                        setRoute('student');
                      }
                }
                onBackHome={
                  initialQuery.isLiveStudentUrl
                    ? undefined
                    : () => {
                        setLiveStudentMode(false);
                        setLiveClassFilter(undefined);
                        clearLiveUrlQuery();
                        setRoute('home');
                      }
                }
              />
            ) : (
              <StudentSpacePage
                store={liveStudentViewStore}
                isLiveSession={true}
                hasPendingTeacherReview={liveStudentMe?.hasPendingTeacherReview ?? false}
                liveSyncError={liveStudentSyncError}
                onRefreshLive={async () => {
                  await refreshLiveStudent();
                }}
                onLogoutLive={handleLogoutLiveStudent}
                onSelectStudent={() => {
                  // Single-student session in Live mode
                }}
                onChangeLoopiPersona={async (_studentId, persona: MascotPersona) => {
                  if (!liveStudentToken) return;
                  await updateLiveStudentPersona(liveStudentToken, persona);
                  await refreshLiveStudent();
                }}
                onSaveAssessmentDraft={async (assessmentId, responses) => {
                  if (!liveStudentToken) return;
                  await saveLiveDiagnosticDraft(liveStudentToken, assessmentId, responses);
                  await refreshLiveStudent();
                }}
                onSubmitDiagnostic={async (assessmentId, responses) => {
                  if (!liveStudentToken) return;
                  await submitLiveDiagnostic(liveStudentToken, assessmentId, responses);
                  await refreshLiveStudent();
                }}
                onCompletePracticeStep={async (loopId, stepId, responses) => {
                  if (!liveStudentToken) return;
                  await completeLivePracticeStep(liveStudentToken, loopId, stepId, responses);
                  await refreshLiveStudent();
                }}
                onSubmitReassessmentStep={async (loopId, stepId, responses) => {
                  if (!liveStudentToken) return;
                  await submitLiveReassessmentStep(liveStudentToken, loopId, stepId, responses);
                  await refreshLiveStudent();
                }}
                onToggleReducedMotion={() =>
                  setStore((prev) => ({ ...prev, reducedMotion: !prev.reducedMotion }))
                }
              />
            )}
          </>
        )}

        {route === 'student' && !liveStudentMode && (
          <StudentSpacePage
            store={store}
            onSelectStudent={(studentId) =>
              setStore((prev) => ({ ...prev, activeStudentId: studentId }))
            }
            onChangeLoopiPersona={(studentId: string, persona: MascotPersona) =>
              setStore((prev) => ({
                ...prev,
                students: prev.students.map((s) =>
                  s.id === studentId ? { ...s, loopiPersona: persona } : s
                ),
              }))
            }
            onSaveAssessmentDraft={handleSaveAssessmentDraft}
            onSubmitDiagnostic={handleSubmitDiagnostic}
            onCompletePracticeStep={handleCompletePracticeStep}
            onSubmitReassessmentStep={handleSubmitReassessmentStep}
            onToggleReducedMotion={() =>
              setStore((prev) => ({ ...prev, reducedMotion: !prev.reducedMotion }))
            }
          />
        )}

        {route === 'teacher' && !isLiveStudentShellLocked && !isLiveParentShellLocked && (
          <TeacherSpacePage
            store={activeTeacherStore}
            initialSection={teacherInitSection}
            liveMode={liveTeacherMode}
            onToggleLiveMode={handleToggleLiveMode}
            liveTeacherToken={liveTeacherToken}
            liveServerStatus={liveServerStatus}
            liveAuthLoading={liveAuthLoading}
            liveAuthError={liveAuthError}
            onSetupLiveTeacherPasscode={async (payload) => {
              await handleSetupLiveTeacherPasscode(payload);
            }}
            onLoginLiveTeacher={async (payload) => {
              await handleLoginLiveTeacher(payload);
            }}
            onTokenRotated={handleTokenRotated}
            onLogoutLiveTeacher={handleLogoutLiveTeacher}
            onRefreshLiveTeacher={async () => {
              await refreshLiveTeacher();
            }}
            onUpdateStore={(updater) => {
              if (!liveTeacherMode) {
                setStore((prev) => updater(prev));
              }
            }}
            onResetDemo={() => setStore(resetDemoStore())}
          />
        )}

        {route === 'parent' && !isLiveStudentShellLocked && (
          <ParentSpacePage
            store={store}
            isLiveSession={isLiveParentShellLocked}
            liveParentMe={liveParentMe}
            liveSyncError={liveParentSyncError}
            onRefreshLive={async () => {
              await refreshLiveParent();
            }}
            onLogoutLive={handleLogoutLiveParent}
            onOpenLiveParentLogin={() => openAuthModal('parent')}
            onSelectParentId={(parentId) =>
              setStore((prev) => ({ ...prev, activeParentId: parentId }))
            }
          />
        )}
      </main>

      {/* Cửa sổ Đăng nhập thống nhất 4 lựa chọn (Học sinh, Giáo viên, Phụ huynh, Trải nghiệm Demo) */}
      <AuthModal
        open={authModalOpen && !isLiveStudentShellLocked && !isLiveParentShellLocked}
        initialTab={authModalTab}
        serverStatus={liveServerStatus}
        teacherAuthLoading={liveAuthLoading}
        teacherAuthError={liveAuthError}
        onClose={() => setAuthModalOpen(false)}
        onEnterDemoRole={(role) => enterRole(role)}
        onLiveStudentAuthenticated={(token) => {
          setLiveParentToken(null);
          setLiveParentMe(null);
          setLiveParentMode(false);
          setLiveStudentToken(token);
          setLiveStudentMode(true);
          setLiveStudentSyncError(null);
          setRoute('student');
          setAuthModalOpen(false);
          void refreshLiveStudent(token);
        }}
        onSetupLiveTeacher={async (payload) => {
          const ok = await handleSetupLiveTeacherPasscode(payload);
          if (ok) {
            setLiveTeacherMode(true);
            setTeacherInitSection('classes');
            setRoute('teacher');
            setAuthModalOpen(false);
          }
          return ok;
        }}
        onLoginLiveTeacher={async (payload) => {
          const ok = await handleLoginLiveTeacher(payload);
          if (ok) {
            setLiveTeacherMode(true);
            setRoute('teacher');
            setAuthModalOpen(false);
          }
          return ok;
        }}
        onLiveParentAuthenticated={(token) => {
          setLiveParentToken(token);
          setLiveParentMode(true);
          setLiveParentSyncError(null);
          setRoute('parent');
          setAuthModalOpen(false);
          void refreshLiveParent(token);
        }}
      />
    </div>
  );
}

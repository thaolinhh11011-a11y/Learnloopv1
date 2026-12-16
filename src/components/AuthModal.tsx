import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  GraduationCap,
  HeartHandshake,
  KeyRound,
  Lock,
  ShieldCheck,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { LiveServerStatus, StudentProfile, UserRole } from '../types/learnloop';
import { DemoDataTag } from './LoopBadges';
import { LearnLoopLogo } from './LearnLoopLogo';
import { loginLiveParent, loginLiveStudent } from '../services/liveClient';

export type AuthModalTab = 'student' | 'teacher' | 'parent' | 'demo';

interface AuthModalProps {
  open: boolean;
  initialTab?: AuthModalTab;
  serverStatus: LiveServerStatus | null;
  teacherAuthLoading: boolean;
  teacherAuthError: string | null;
  onClose: () => void;
  onEnterDemoRole: (role: UserRole) => void;
  onLiveStudentAuthenticated: (token: string, student: StudentProfile) => void;
  onSetupLiveTeacher: (payload: {
    username: string;
    displayName: string;
    password: string;
  }) => Promise<boolean>;
  onLoginLiveTeacher: (payload: { username: string; password: string }) => Promise<boolean>;
  onLiveParentAuthenticated: (token: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  initialTab = 'student',
  serverStatus,
  teacherAuthLoading,
  teacherAuthError,
  onClose,
  onEnterDemoRole,
  onLiveStudentAuthenticated,
  onSetupLiveTeacher,
  onLoginLiveTeacher,
  onLiveParentAuthenticated,
}) => {
  const [activeTab, setActiveTab] = useState<AuthModalTab>(initialTab);

  // Student Live login state
  const [stuAnonCode, setStuAnonCode] = useState('');
  const [stuAccessCode, setStuAccessCode] = useState('');
  const [stuLoading, setStuLoading] = useState(false);
  const [stuError, setStuError] = useState<string | null>(null);

  // Teacher Live login/setup state
  const [tchUsername, setTchUsername] = useState('gv5a3');
  const [tchDisplayName, setTchDisplayName] = useState('Cô Nguyễn Thị Lan');
  const [tchPassword, setTchPassword] = useState('');
  const [tchConfirmPassword, setTchConfirmPassword] = useState('');
  const [tchLocalError, setTchLocalError] = useState<string | null>(null);

  // Parent Live login state
  const [parIdentifier, setParIdentifier] = useState('');
  const [parAccessCode, setParAccessCode] = useState('');
  const [parLoading, setParLoading] = useState(false);
  const [parError, setParError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
      setStuError(null);
      setTchLocalError(null);
      setParError(null);
    }
  }, [open, initialTab]);

  if (!open) return null;

  const requiresInitialTeacherSetup = Boolean(serverStatus?.requiresInitialSetup);

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStuError(null);
    if (!stuAnonCode.trim() || !stuAccessCode.trim()) {
      setStuError('Em hãy nhập đầy đủ Mã định danh (VD: HS-5A3-01) và Mã truy cập cá nhân nhé!');
      return;
    }
    setStuLoading(true);
    try {
      const res = await loginLiveStudent(stuAnonCode.trim(), stuAccessCode.trim());
      setStuAccessCode('');
      onLiveStudentAuthenticated(res.token, res.student);
    } catch (err) {
      setStuError(err instanceof Error ? err.message : 'Không thể đăng nhập tài khoản học sinh.');
    } finally {
      setStuLoading(false);
    }
  };

  const handleTeacherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTchLocalError(null);
    if (!tchPassword.trim()) {
      setTchLocalError('Vui lòng nhập mật khẩu giáo viên.');
      return;
    }
    if (requiresInitialTeacherSetup) {
      if (tchUsername.trim().length < 3) {
        setTchLocalError('Tên tài khoản giáo viên cần dài tối thiểu 3 ký tự.');
        return;
      }
      if (!tchDisplayName.trim()) {
        setTchLocalError('Vui lòng nhập họ tên hiển thị của giáo viên.');
        return;
      }
      if (tchPassword.trim().length < 6) {
        setTchLocalError('Mật khẩu giáo viên cần dài tối thiểu 6 ký tự.');
        return;
      }
      if (tchPassword !== tchConfirmPassword) {
        setTchLocalError('Mật khẩu xác nhận chưa khớp.');
        return;
      }
      const ok = await onSetupLiveTeacher({
        username: tchUsername.trim(),
        displayName: tchDisplayName.trim(),
        password: tchPassword.trim(),
      });
      if (ok) {
        setTchPassword('');
        setTchConfirmPassword('');
      }
      return;
    }

    const ok = await onLoginLiveTeacher({
      username: tchUsername.trim(),
      password: tchPassword.trim(),
    });
    if (ok) {
      setTchPassword('');
    }
  };

  const handleParentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setParError(null);
    if (!parIdentifier.trim() || !parAccessCode.trim()) {
      setParError('Vui lòng nhập Mã học sinh/Mã phụ huynh và Mã truy cập do giáo viên cấp.');
      return;
    }
    setParLoading(true);
    try {
      const res = await loginLiveParent(parIdentifier.trim(), parAccessCode.trim());
      setParAccessCode('');
      onLiveParentAuthenticated(res.token);
    } catch (err) {
      setParError(err instanceof Error ? err.message : 'Không thể đăng nhập cổng phụ huynh.');
    } finally {
      setParLoading(false);
    }
  };

  const tabs: {
    id: AuthModalTab;
    label: string;
    icon: React.FC<{ className?: string }>;
    accent: string;
  }[] = [
    { id: 'student', label: 'Học sinh', icon: BookOpen, accent: 'text-[#F37021]' },
    { id: 'teacher', label: 'Giáo viên', icon: GraduationCap, accent: 'text-[#0066B3]' },
    { id: 'parent', label: 'Phụ huynh', icon: HeartHandshake, accent: 'text-[#255C18]' },
    { id: 'demo', label: 'Trải nghiệm Demo', icon: Sparkles, accent: 'text-[#65432F]' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#243247]/50 p-3 sm:p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="learnloop-auth-title"
    >
      <div className="my-auto w-full max-w-2xl rounded-3xl border border-[#E5D5BE] bg-[#FFFCF7] p-5 shadow-2xl sm:p-7">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#EFE4D2] pb-4">
          <div className="space-y-1">
            <LearnLoopLogo size="sm" />
            <h3 id="learnloop-auth-title" className="pt-1 text-lg font-extrabold text-[#243247]">
              Đăng nhập hệ thống LearnLoop
            </h3>
            <p className="text-xs text-[#5B677A]">
              Chọn đúng vai trò để vào dữ liệu lớp thực tế (Live) hoặc trải nghiệm bộ dữ liệu minh họa.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại đăng nhập"
            className="rounded-xl border border-[#E5D5BE] bg-white p-1.5 text-[#5B677A] hover:bg-[#FFF5E6] hover:text-[#243247]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* 4 lựa chọn vai trò */}
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 rounded-2xl border px-3 py-2.5 text-xs font-extrabold transition-all ${
                  active
                    ? 'border-[#243247] bg-white text-[#243247] shadow-sm ring-2 ring-[#F37021]/25'
                    : 'border-[#E5D5BE] bg-[#FFF5E6]/60 text-[#65432F] hover:bg-white'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${tab.accent}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: HỌC SINH */}
        {activeTab === 'student' && (
          <form
            onSubmit={handleStudentSubmit}
            className="mt-5 space-y-4 rounded-2xl border border-[#E5D5BE] bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-[#243247]">
                  Cổng đăng nhập Học sinh (Live)
                </h4>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Không cần email hay tài khoản Google. Em nhập Mã định danh và Mã truy cập cá nhân cô giáo phát để tiếp tục bài học trên mọi thiết bị.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-xl bg-[#FFF5E6] px-2.5 py-1 text-[11px] font-bold text-[#F37021]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Khóa riêng 1 hồ sơ
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#65432F]">Mã định danh học sinh</span>
                <input
                  type="text"
                  value={stuAnonCode}
                  onChange={(e) => setStuAnonCode(e.target.value.toUpperCase())}
                  placeholder="Ví dụ: HS-5A3-01"
                  autoComplete="username"
                  autoCapitalize="characters"
                  className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 font-mono text-sm font-bold text-[#243247] focus:border-[#F37021] focus:outline-none"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#65432F]">Mã truy cập cá nhân</span>
                <input
                  type="password"
                  value={stuAccessCode}
                  onChange={(e) => setStuAccessCode(e.target.value.toUpperCase())}
                  placeholder="Ví dụ: K7M-9P2W4X"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 font-mono text-sm font-bold text-[#243247] focus:border-[#F37021] focus:outline-none"
                />
              </label>
            </div>

            {stuError && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B]">
                {stuError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="submit"
                disabled={stuLoading}
                className="inline-flex items-center gap-2 rounded-xl bg-[#F37021] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#E85D04] disabled:opacity-50"
              >
                <KeyRound className="h-4 w-4" />
                {stuLoading ? 'Đang kiểm tra mã...' : 'Vào góc học tập của em'}
              </button>
              <span className="text-[11px] text-[#5B677A]">
                Hoặc quét mã QR chung của lớp 5A3 trên bảng để mở nhanh cổng học sinh.
              </span>
            </div>
          </form>
        )}

        {/* TAB 2: GIÁO VIÊN */}
        {activeTab === 'teacher' && (
          <form
            onSubmit={handleTeacherSubmit}
            className="mt-5 space-y-4 rounded-2xl border border-[#E5D5BE] bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-[#243247]">
                  {requiresInitialTeacherSetup
                    ? 'Thiết lập tài khoản Giáo viên lần đầu (Live)'
                    : 'Đăng nhập Giáo viên (Tài khoản & Mật khẩu riêng)'}
                </h4>
                <p className="mt-0.5 text-xs text-[#475569]">
                  {requiresInitialTeacherSetup
                    ? 'Tạo tài khoản quản trị lớp thực tế đầu tiên. Mật khẩu được băm scrypt an toàn trên máy chủ.'
                    : 'Quản lý danh sách lớp, cấp/thu hồi mã học sinh & phụ huynh, duyệt phân tích AI và xuất báo cáo.'}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-xl bg-[#E5F4FD] px-2.5 py-1 text-[11px] font-bold text-[#0066B3]">
                <Lock className="h-3.5 w-3.5" />
                Phân quyền theo lớp
              </span>
            </div>

            {requiresInitialTeacherSetup && (
              <label className="block space-y-1 text-xs">
                <span className="font-bold text-[#65432F]">Họ tên giáo viên hiển thị</span>
                <input
                  type="text"
                  value={tchDisplayName}
                  onChange={(e) => setTchDisplayName(e.target.value)}
                  placeholder="Cô Nguyễn Thị Lan"
                  className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 text-sm font-semibold focus:border-[#0066B3] focus:outline-none"
                />
              </label>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#65432F]">Tên tài khoản giáo viên</span>
                <input
                  type="text"
                  value={tchUsername}
                  onChange={(e) => setTchUsername(e.target.value)}
                  placeholder="Ví dụ: gv5a3"
                  autoComplete="username"
                  className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 font-mono text-sm font-bold text-[#243247] focus:border-[#0066B3] focus:outline-none"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#65432F]">Mật khẩu</span>
                <input
                  type="password"
                  value={tchPassword}
                  onChange={(e) => setTchPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự..."
                  autoComplete={requiresInitialTeacherSetup ? 'new-password' : 'current-password'}
                  className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 text-sm font-semibold focus:border-[#0066B3] focus:outline-none"
                />
              </label>
            </div>

            {requiresInitialTeacherSetup && (
              <label className="block space-y-1 text-xs">
                <span className="font-bold text-[#65432F]">Nhập lại mật khẩu</span>
                <input
                  type="password"
                  value={tchConfirmPassword}
                  onChange={(e) => setTchConfirmPassword(e.target.value)}
                  placeholder="Xác nhận mật khẩu..."
                  autoComplete="new-password"
                  className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 text-sm font-semibold focus:border-[#0066B3] focus:outline-none"
                />
              </label>
            )}

            {serverStatus?.hasLegacyPasscodeOnly && !requiresInitialTeacherSetup && (
              <p className="rounded-xl border border-[#E5D5BE] bg-[#FFF9E6] px-3 py-2 text-[11px] text-[#734F00]">
                Máy chủ đang hỗ trợ mật khẩu cấu hình nhanh. Sau khi vào, cô giáo có thể vào mục <strong>Cài đặt & Bảo mật</strong> để đổi mật khẩu và gán tên tài khoản riêng.
              </p>
            )}

            {(tchLocalError || teacherAuthError) && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B]">
                {tchLocalError || teacherAuthError}
              </div>
            )}

            <button
              type="submit"
              disabled={teacherAuthLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-[#0066B3] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#004E8A] disabled:opacity-50"
            >
              <UserCheck className="h-4 w-4" />
              {teacherAuthLoading
                ? 'Đang xác thực...'
                : requiresInitialTeacherSetup
                  ? 'Tạo tài khoản & Vào không gian Giáo viên'
                  : 'Đăng nhập Giáo viên (Live)'}
            </button>
          </form>
        )}

        {/* TAB 3: PHỤ HUYNH */}
        {activeTab === 'parent' && (
          <form
            onSubmit={handleParentSubmit}
            className="mt-5 space-y-4 rounded-2xl border border-[#B9DDA8] bg-white p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-base font-extrabold text-[#243247]">
                  Cổng Phụ huynh đồng hành (Live · Chỉ xem)
                </h4>
                <p className="mt-0.5 text-xs text-[#475569]">
                  Phụ huynh nhập Mã học sinh (hoặc Mã phụ huynh) cùng Mã truy cập riêng do cô giáo cấp để xem tiến độ và nhận xét của riêng con em mình.
                </p>
              </div>
              <span className="inline-flex items-center gap-1 rounded-xl bg-[#E9F6E2] px-2.5 py-1 text-[11px] font-bold text-[#255C18]">
                <ShieldCheck className="h-3.5 w-3.5" />
                Chỉ xem · Đúng 1 hồ sơ con
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#65432F]">Mã học sinh hoặc Mã phụ huynh</span>
                <input
                  type="text"
                  value={parIdentifier}
                  onChange={(e) => setParIdentifier(e.target.value.toUpperCase())}
                  placeholder="VD: HS-5A3-01 hoặc PH-HS-5A3-01"
                  autoComplete="username"
                  autoCapitalize="characters"
                  className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 font-mono text-sm font-bold text-[#243247] focus:border-[#255C18] focus:outline-none"
                />
              </label>

              <label className="space-y-1 text-xs">
                <span className="font-bold text-[#65432F]">Mã truy cập phụ huynh</span>
                <input
                  type="password"
                  value={parAccessCode}
                  onChange={(e) => setParAccessCode(e.target.value.toUpperCase())}
                  placeholder="VD: PHK7M-9P2W4X"
                  autoComplete="current-password"
                  className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 font-mono text-sm font-bold text-[#243247] focus:border-[#255C18] focus:outline-none"
                />
              </label>
            </div>

            {parError && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B]">
                {parError}
              </div>
            )}

            <button
              type="submit"
              disabled={parLoading}
              className="inline-flex items-center gap-2 rounded-xl bg-[#255C18] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#1D4A13] disabled:opacity-50"
            >
              <HeartHandshake className="h-4 w-4" />
              {parLoading ? 'Đang kiểm tra...' : 'Xem tiến độ học tập của con'}
            </button>
          </form>
        )}

        {/* TAB 4: TRẢI NGHIỆM DEMO */}
        {activeTab === 'demo' && (
          <div className="mt-5 space-y-4 rounded-2xl border border-[#E5D5BE] bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h4 className="text-base font-extrabold text-[#243247]">
                  Trải nghiệm Demo không cần tài khoản
                </h4>
                <DemoDataTag />
              </div>
            </div>
            <p className="text-xs leading-relaxed text-[#475569]">
              Chế độ Demo sử dụng các hồ sơ minh họa lớp 5A3 lưu cục bộ trong trình duyệt, tách biệt hoàn toàn và không thể đọc hay làm thay đổi dữ liệu Live của trường/lớp.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => onEnterDemoRole('student')}
                className="rounded-2xl border-2 border-[#F37021] bg-[#FFF5E6] p-4 text-left transition-colors hover:bg-[#FFEAD0]"
              >
                <p className="text-sm font-extrabold text-[#243247]">Học sinh 5A3</p>
                <p className="mt-1 text-xs text-[#65432F]">Làm bài, Bản đồ, Loopi</p>
              </button>
              <button
                type="button"
                onClick={() => onEnterDemoRole('teacher')}
                className="rounded-2xl border-2 border-[#0066B3] bg-[#E5F4FD] p-4 text-left transition-colors hover:bg-[#D0EAFA]"
              >
                <p className="text-sm font-extrabold text-[#243247]">Giáo viên</p>
                <p className="mt-1 text-xs text-[#004A82]">Quản lý, AI, Duyệt lộ trình</p>
              </button>
              <button
                type="button"
                onClick={() => onEnterDemoRole('parent')}
                className="rounded-2xl border-2 border-[#5CA347] bg-[#E9F6E2] p-4 text-left transition-colors hover:bg-[#D8F0CC]"
              >
                <p className="text-sm font-extrabold text-[#243247]">Phụ huynh</p>
                <p className="mt-1 text-xs text-[#255C18]">Theo dõi tiến bộ của con</p>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

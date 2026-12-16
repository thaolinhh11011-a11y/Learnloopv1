import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  HelpCircle,
  KeyRound,
  Lock,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { MascotImage } from '../assets/mascots/mascotCatalog';
import { LearnLoopLogo } from './LearnLoopLogo';
import { LiveServerStatus, StudentProfile } from '../types/learnloop';
import { fetchLiveServerStatus, loginLiveStudent } from '../services/liveClient';

interface LiveStudentGateProps {
  classNameFilter?: string;
  isQrEntry?: boolean;
  onAuthenticated: (token: string, student: StudentProfile) => void;
  onEnterDemoSelfStudy?: () => void;
  onBackHome?: () => void;
}

export const LiveStudentGate: React.FC<LiveStudentGateProps> = ({
  classNameFilter,
  isQrEntry = false,
  onAuthenticated,
  onEnterDemoSelfStudy,
  onBackHome,
}) => {
  const [anonymousCode, setAnonymousCode] = useState('');
  const [accessCode, setAccessCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [serverStatus, setServerStatus] = useState<LiveServerStatus | null>(null);

  const displayClass = classNameFilter || '5A3';

  useEffect(() => {
    fetchLiveServerStatus()
      .then(setServerStatus)
      .catch(() => setServerStatus(null));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!anonymousCode.trim() || !accessCode.trim()) {
      setErrorMsg('Em hãy nhập đầy đủ Mã định danh (VD: HS-5A3-01) và Mã truy cập cá nhân cô giáo phát nhé!');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    try {
      const { token, student } = await loginLiveStudent(
        anonymousCode.trim(),
        accessCode.trim(),
        classNameFilter
      );
      setAccessCode('');
      onAuthenticated(token, student);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể xác thực mã truy cập.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl py-4 sm:py-6">
      <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm sm:p-8">
        {/* Nhận diện LearnLoop & FPT Education */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F5ECE0] pb-4">
          <LearnLoopLogo size="sm" />
          <div className="text-right">
            <span className="block text-[11px] font-extrabold uppercase tracking-wide text-[#F37021]">
              FPT Education
            </span>
            <span className="block text-[11px] font-semibold text-[#65432F]">
              TH, THCS & THPT FPT Bắc Giang
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-col items-center text-center">
          <MascotImage
            scene="chao"
            persona="minh_nam"
            className="h-32 w-32 border-2 border-[#E5D5BE]"
          />
          <span className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#E5F4FD] px-3.5 py-1 font-mono text-xs font-extrabold text-[#0066B3]">
            <ShieldCheck className="h-3.5 w-3.5" />
            Lớp {displayClass} · Cổng học sinh
          </span>
          <h2 className="mt-3 text-2xl font-extrabold text-[#243247]">
            Đăng nhập bằng mã định danh & mã cá nhân
          </h2>
          <p className="mt-1.5 text-sm text-[#475569]">
            Em không cần email hay tài khoản Google. Chỉ cần nhập mã định danh và mã truy cập cá
            nhân cô giáo phát để vào đúng bài học và lưu tiến độ của riêng mình.
          </p>
        </div>

        {serverStatus && serverStatus.studentCount === 0 && (
          <div className="mt-4 flex items-start gap-2.5 rounded-2xl border border-[#F5D782] bg-[#FFF9E6] p-3.5 text-xs text-[#734F00]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <div>
              <strong>Phiên máy chủ này hiện chưa có hồ sơ học sinh nào.</strong> Nếu cô giáo vừa tạo
              danh sách lớp, hãy nhờ cô kiểm tra lại đường dẫn hoặc cấp mã cho lớp {displayClass}.
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-bold text-[#65432F]">
              <UserCheck className="h-4 w-4 text-[#0066B3]" />
              Mã định danh học sinh (ví dụ: HS-{displayClass.toUpperCase()}-01)
            </span>
            <input
              type="text"
              value={anonymousCode}
              onChange={(e) => setAnonymousCode(e.target.value.toUpperCase())}
              placeholder={`Ví dụ: HS-${displayClass.toUpperCase()}-01`}
              autoComplete="username"
              autoCapitalize="characters"
              className="w-full rounded-2xl border-2 border-[#E5D5BE] bg-[#FFFCF7] px-4 py-3 text-center font-mono text-base font-extrabold tracking-wider text-[#243247] focus:border-[#0066B3] focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="flex items-center gap-1.5 text-xs font-bold text-[#65432F]">
              <KeyRound className="h-4 w-4 text-[#F37021]" />
              Mã truy cập cá nhân (ví dụ: K7M-9P2W4X)
            </span>
            <input
              type="password"
              value={accessCode}
              onChange={(e) => setAccessCode(e.target.value.toUpperCase())}
              placeholder="Nhập mã cá nhân cô giáo phát..."
              autoComplete="current-password"
              className="w-full rounded-2xl border-2 border-[#E5D5BE] bg-[#FFFCF7] px-4 py-3.5 text-center font-mono text-lg font-extrabold tracking-widest text-[#243247] focus:border-[#F37021] focus:outline-none"
            />
          </label>

          {errorMsg && (
            <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-2xl bg-[#F37021] px-5 py-3.5 text-base font-extrabold text-white shadow-sm transition-colors hover:bg-[#E85D04] disabled:opacity-50"
          >
            {loading ? 'Đang kiểm tra thông tin...' : 'Đăng nhập và bắt đầu học'}
          </button>
        </form>

        {/* Hướng dẫn khi quên mã */}
        <div className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[#E5D5BE] bg-[#FFF5E6]/80 p-3.5 text-xs text-[#65432F]">
          <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#F37021]" />
          <div>
            <strong>Quên mã truy cập hoặc nhập chưa được?</strong> Em hãy giơ tay hoặc nhắn cô giáo
            chủ nhiệm lớp {displayClass} để được kiểm tra và cấp lại mã mới ngay nhé.
          </div>
        </div>

        {!isQrEntry && onEnterDemoSelfStudy && (
          <div className="mt-4 rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-3.5 text-center">
            <p className="text-xs text-[#65432F]">
              Chưa có mã truy cập riêng? Em vẫn có thể vào góc tự học minh họa (không gửi điểm lên
              lớp):
            </p>
            <button
              type="button"
              onClick={onEnterDemoSelfStudy}
              className="mt-2 inline-flex items-center gap-1.5 rounded-xl border border-[#F37021] bg-white px-3.5 py-2 text-xs font-bold text-[#F37021] hover:bg-[#FFF5E6]"
            >
              <BookOpen className="h-3.5 w-3.5" />
              Tự học thử chủ đề Số thập phân (Minh họa)
            </button>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-[#F0E4D2] pt-4 text-xs text-[#5B677A]">
          <span className="inline-flex items-center gap-1">
            <Lock className="h-3.5 w-3.5 text-[#0066B3]" />
            Chỉ mở đúng hồ sơ của em · Không hiển thị bài của bạn khác
          </span>
          {!isQrEntry && onBackHome && (
            <button
              type="button"
              onClick={onBackHome}
              className="inline-flex items-center gap-1 font-bold text-[#0066B3] hover:underline"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Về trang chủ
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

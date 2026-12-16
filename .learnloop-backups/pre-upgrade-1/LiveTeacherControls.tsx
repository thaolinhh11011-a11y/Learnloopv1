import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  Printer,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  LearnLoopStore,
  LiveBackupEnvelope,
  LiveIssuedCodeResult,
  LiveServerStatus,
} from '../types/learnloop';
import {
  downloadLiveBackupEnvelopeJson,
  exportAILogsCsv,
  exportBeforeAfterCsv,
  exportKnowledgeBreakdownCsv,
  exportProgressRatesCsv,
  exportStudentResultsCsv,
} from '../services/csvExport';

interface LiveTeacherAuthGateProps {
  serverStatus: LiveServerStatus | null;
  loading: boolean;
  error: string | null;
  onSetupPasscode: (passcode: string) => Promise<void>;
  onLogin: (passcode: string) => Promise<void>;
  onBackToDemo: () => void;
}

export const LiveTeacherAuthGate: React.FC<LiveTeacherAuthGateProps> = ({
  serverStatus,
  loading,
  error,
  onSetupPasscode,
  onLogin,
  onBackToDemo,
}) => {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [localErr, setLocalErr] = useState<string | null>(null);

  const isSetup = Boolean(serverStatus?.requiresInitialSetup);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalErr(null);
    if (!passcode.trim()) {
      setLocalErr('Vui lòng nhập mật khẩu giáo viên.');
      return;
    }
    if (isSetup) {
      if (passcode.trim().length < 6) {
        setLocalErr('Mật khẩu giáo viên cần dài tối thiểu 6 ký tự.');
        return;
      }
      if (passcode !== confirmPasscode) {
        setLocalErr('Mật khẩu xác nhận chưa khớp.');
        return;
      }
      await onSetupPasscode(passcode.trim());
    } else {
      await onLogin(passcode.trim());
    }
  };

  return (
    <div className="mx-auto max-w-lg rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm sm:p-8">
      <div className="flex items-center gap-2 text-xs font-bold text-[#0066B3]">
        <ShieldCheck className="h-4 w-4" />
        Chế độ Triển khai thực tế (Live) · Lớp 5A3
      </div>
      <h2 className="mt-2 text-xl font-extrabold text-[#243247]">
        {isSetup
          ? 'Thiết lập mật khẩu Giáo viên lần đầu'
          : 'Đăng nhập Giáo viên (Chế độ Live)'}
      </h2>
      <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
        {isSetup
          ? 'Máy chủ chưa có mật khẩu giáo viên. Hãy đặt mật khẩu riêng (lưu bằng hàm băm scrypt trên máy chủ Express; mật khẩu không lưu ở trình duyệt).'
          : 'Nhập mật khẩu giáo viên đã cấu hình trên máy chủ để mở quản lý lớp 5A3, cấp mã truy cập học sinh và duyệt lộ trình.'}
      </p>

      <form onSubmit={handleSubmit} className="mt-5 space-y-3">
        <label className="block space-y-1 text-xs">
          <span className="font-bold text-[#65432F]">Mật khẩu giáo viên</span>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Nhập tối thiểu 6 ký tự..."
            className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 text-sm font-semibold focus:border-[#0066B3] focus:outline-none"
          />
        </label>

        {isSetup && (
          <label className="block space-y-1 text-xs">
            <span className="font-bold text-[#65432F]">Nhập lại mật khẩu giáo viên</span>
            <input
              type="password"
              value={confirmPasscode}
              onChange={(e) => setConfirmPasscode(e.target.value)}
              placeholder="Xác nhận mật khẩu..."
              className="w-full rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-3.5 py-2.5 text-sm font-semibold focus:border-[#0066B3] focus:outline-none"
            />
          </label>
        )}

        {(localErr || error) && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-bold text-[#991B1B]">
            {localErr || error}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl bg-[#0066B3] px-5 py-2.5 text-xs font-extrabold text-white hover:bg-[#004E8A] disabled:opacity-50"
          >
            <Lock className="h-3.5 w-3.5" />
            {loading
              ? 'Đang xác thực...'
              : isSetup
                ? 'Lưu mật khẩu & Vào Live'
                : 'Đăng nhập Live'}
          </button>
          <button
            type="button"
            onClick={onBackToDemo}
            className="rounded-xl border border-[#E5D5BE] px-4 py-2.5 text-xs font-bold text-[#475569] hover:bg-[#FFF5E6]"
          >
            Quay lại chế độ Demo
          </button>
        </div>
      </form>
    </div>
  );
};

interface LiveClassQrAndBackupPanelProps {
  store: LearnLoopStore;
  serverStatus: LiveServerStatus | null;
  issuedBatch: LiveIssuedCodeResult[];
  onClearIssuedBatch: () => void;
  onIssueClassCodes: (onlyMissing: boolean) => Promise<void>;
  onDownloadLiveBackup: () => Promise<LiveBackupEnvelope>;
  onImportLiveBackup: (envelope: LiveBackupEnvelope) => Promise<void>;
  onRefreshLive: () => Promise<void>;
}

export const LiveClassQrPanel: React.FC<{
  classNameLabel: string;
  studentCount: number;
  issuedBatch: LiveIssuedCodeResult[];
  onClearIssuedBatch: () => void;
  onIssueClassCodes: (onlyMissing: boolean) => Promise<void>;
}> = ({
  classNameLabel,
  studentCount,
  issuedBatch,
  onClearIssuedBatch,
  onIssueClassCodes,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedCodes, setCopiedCodes] = useState(false);
  const [issuing, setIssuing] = useState(false);

  const studentEntryUrl = `${window.location.origin}/?mode=live&class=${encodeURIComponent(
    classNameLabel
  )}`;

  useEffect(() => {
    QRCode.toDataURL(studentEntryUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#243247', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''));
  }, [studentEntryUrl]);

  const handleCopyUrl = async () => {
    await navigator.clipboard.writeText(studentEntryUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  const handleCopyCodesTable = async () => {
    const text = issuedBatch
      .map(
        (c) =>
          `${c.anonymousCode}\t${c.fullName}\t${c.accessCode}\tHết hạn: ${new Date(
            c.expiresAt
          ).toLocaleString('vi-VN')}`
      )
      .join('\n');
    await navigator.clipboard.writeText(text);
    setCopiedCodes(true);
    setTimeout(() => setCopiedCodes(false), 2000);
  };

  return (
    <div className="rounded-3xl border border-[#B9DDA8] bg-[#F7FCF5] p-5 shadow-sm space-y-4">
      <div className="grid grid-cols-1 gap-5 md:grid-cols-12 md:items-center">
        <div className="md:col-span-8 space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#E5F4FD] px-2.5 py-1 font-mono text-xs font-bold text-[#0066B3]">
              <QrCode className="h-3.5 w-3.5" />
              Đường dẫn & Mã QR chung Lớp {classNameLabel}
            </span>
            <span className="text-xs font-semibold text-[#255C18]">
              Không chứa mã bí mật trong URL / QR
            </span>
          </div>
          <p className="text-xs text-[#475569]">
            Chiếu mã QR hoặc gửi đường dẫn dưới đây để học sinh lớp {classNameLabel} mở trên điện
            thoại/máy tính bảng, sau đó tự nhập mã truy cập cá nhân của mình.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              readOnly
              value={studentEntryUrl}
              className="min-w-[240px] flex-1 rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 font-mono text-xs text-[#243247]"
            />
            <button
              type="button"
              onClick={handleCopyUrl}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0066B3] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#004E8A]"
            >
              {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedUrl ? 'Đã sao chép' : 'Sao chép link'}
            </button>
            {qrDataUrl && (
              <a
                href={qrDataUrl}
                download={`learnloop_qr_lop_${classNameLabel}.png`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066B3] bg-white px-3.5 py-2 text-xs font-bold text-[#0066B3]"
              >
                <Download className="h-3.5 w-3.5" />
                Tải mã QR
              </a>
            )}
          </div>

          {typeof window !== 'undefined' && window.location.hostname.startsWith('ais-dev-') && (
            <div className="rounded-xl border border-[#F5D782] bg-[#FFF9E6] px-3 py-2 text-[11px] text-[#734F00]">
              <strong>Lưu ý về liên kết Chia sẻ:</strong> Thầy/cô đang mở bản xem trước phát triển (<code>ais-dev-...</code>). Điện thoại học sinh chưa đăng nhập Google sẽ không mở được địa chỉ này; hãy bấm <strong>Share (Chia sẻ)</strong> trên AI Studio và mở liên kết chia sẻ (<code>ais-pre-...</code>) để lấy mã QR cho cả lớp và cập nhật bản mới nhất.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={issuing || studentCount === 0}
              onClick={async () => {
                setIssuing(true);
                try {
                  await onIssueClassCodes(true);
                } finally {
                  setIssuing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F37021] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#E85D04] disabled:opacity-40"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Cấp mã cho học sinh chưa có mã
            </button>
            <button
              type="button"
              disabled={issuing || studentCount === 0}
              onClick={async () => {
                setIssuing(true);
                try {
                  await onIssueClassCodes(false);
                } finally {
                  setIssuing(false);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F37021] bg-white px-3.5 py-2 text-xs font-bold text-[#F37021] disabled:opacity-40"
            >
              Cấp lại mã cả lớp
            </button>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center rounded-2xl border border-[#E5D5BE] bg-white p-3 md:col-span-4">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`Mã QR vào lớp ${classNameLabel}`}
              className="h-40 w-40 object-contain"
            />
          ) : (
            <div className="flex h-40 w-40 items-center justify-center text-xs text-[#5B677A]">
              Đang tạo QR...
            </div>
          )}
          <span className="mt-1 font-mono text-[11px] font-bold text-[#243247]">
            Quét để vào Lớp {classNameLabel}
          </span>
        </div>
      </div>

      {issuedBatch.length > 0 && (
        <div className="rounded-2xl border-2 border-[#F37021] bg-white p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold text-[#243247]">
                Phiếu mã truy cập vừa cấp ({issuedBatch.length} học sinh)
              </h4>
              <p className="text-[11px] text-[#8C3300]">
                Hệ thống chỉ lưu bản băm scrypt trên máy chủ nên mã rõ chỉ hiển thị 1 lần tại đây.
                Hãy sao chép hoặc in trước khi đóng bảng này.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyCodesTable}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0066B3] px-3 py-1.5 text-xs font-bold text-white"
              >
                {copiedCodes ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedCodes ? 'Đã chép bảng' : 'Sao chép bảng mã'}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1 rounded-lg border border-[#E5D5BE] px-3 py-1.5 text-xs font-bold text-[#243247]"
              >
                <Printer className="h-3.5 w-3.5" />
                In phiếu mã
              </button>
              <button
                type="button"
                onClick={onClearIssuedBatch}
                className="rounded-lg border border-[#CBD5E1] px-2.5 py-1.5 text-xs font-bold text-[#475569]"
              >
                Đã lưu xong / Đóng
              </button>
            </div>
          </div>

          <div className="max-h-60 overflow-y-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E5D5BE] text-[#65432F]">
                  <th className="py-1.5 pr-3">Mã định danh</th>
                  <th className="py-1.5 pr-3">Tên hiển thị</th>
                  <th className="py-1.5 pr-3">Mã truy cập cá nhân</th>
                  <th className="py-1.5">Hết hạn</th>
                </tr>
              </thead>
              <tbody>
                {issuedBatch.map((row) => (
                  <tr key={row.studentId} className="border-b border-[#F5ECE0]">
                    <td className="py-1.5 pr-3 font-mono font-bold text-[#0066B3]">
                      {row.anonymousCode}
                    </td>
                    <td className="py-1.5 pr-3 font-semibold">{row.fullName}</td>
                    <td className="py-1.5 pr-3 font-mono text-sm font-extrabold text-[#F37021]">
                      {row.accessCode}
                    </td>
                    <td className="py-1.5 text-[11px] text-[#5B677A]">
                      {new Date(row.expiresAt).toLocaleString('vi-VN')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};

export const LiveBackupAndExportPanel: React.FC<
  Pick<
    LiveClassQrAndBackupPanelProps,
    'store' | 'serverStatus' | 'onDownloadLiveBackup' | 'onImportLiveBackup' | 'onRefreshLive'
  >
> = ({ store, serverStatus, onDownloadLiveBackup, onImportLiveBackup, onRefreshLive }) => {
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleBackupJson = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const env = await onDownloadLiveBackup();
      downloadLiveBackupEnvelopeJson(env);
      setStatusMsg(
        `Đã tải bản sao lưu Live JSON lúc ${new Date(env.exportedAt).toLocaleString('vi-VN')} (không chứa mật khẩu/mã truy cập bí mật).`
      );
      await onRefreshLive();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Lỗi tải sao lưu Live.');
    } finally {
      setBusy(false);
    }
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as LiveBackupEnvelope;
      await onImportLiveBackup(parsed);
      setStatusMsg('Đã khôi phục dữ liệu Live hợp lệ từ tệp sao lưu JSON.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Tệp JSON không hợp lệ.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-[#243247]">
            Sao lưu, Khôi phục & Xuất dữ liệu thực nghiệm (Live)
          </h3>
          <p className="mt-1 text-xs text-[#5B677A]">
            Phiên máy chủ: <span className="font-mono font-bold">{serverStatus?.instanceId ?? '-'}</span> ·
            Lưu gần nhất:{' '}
            <span className="font-mono">
              {serverStatus?.lastSavedAt
                ? new Date(serverStatus.lastSavedAt).toLocaleString('vi-VN')
                : '-'}
            </span>{' '}
            · Sao lưu JSON gần nhất:{' '}
            <span className="font-mono font-bold text-[#0066B3]">
              {serverStatus?.lastBackupAt
                ? new Date(serverStatus.lastBackupAt).toLocaleString('vi-VN')
                : 'Chưa sao lưu trong phiên này'}
            </span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRefreshLive()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066B3] bg-[#E5F4FD] px-3 py-2 text-xs font-bold text-[#004A82]"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Đồng bộ ngay
        </button>
      </div>

      <div className="flex items-start gap-2.5 rounded-2xl border border-[#F5D782] bg-[#FFF9E6] p-3.5 text-xs text-[#734F00]">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
        <div>
          <strong>Lưu ý giới hạn lưu trữ Cloud Run:</strong> Dữ liệu Live đang lưu trên tệp cục bộ
          của phiên máy chủ Express. Nếu container khởi động lại sau thời gian nhàn rỗi hoặc chuyển
          sang phiên máy chủ khác, dữ liệu cục bộ có thể đặt lại. Cô giáo vui lòng bấm{' '}
          <strong>Xuất JSON sao lưu Live</strong> định kỳ sau mỗi chặng (sau chẩn đoán, sau duyệt lộ
          trình, cuối tiết học).
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl border border-[#5CA347] bg-[#E9F6E2] px-4 py-2.5 text-xs font-bold text-[#255C18]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-2.5 text-xs font-bold text-[#991B1B]">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3 text-xs">
        <button
          type="button"
          disabled={busy}
          onClick={handleBackupJson}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#F37021] px-4 py-2.5 font-bold text-white hover:bg-[#E85D04]"
        >
          <Download className="h-4 w-4" />
          1. Xuất JSON sao lưu Live
        </button>
        <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#F37021] bg-[#FFF5E6] px-4 py-2.5 font-bold text-[#65432F] hover:bg-[#FFEAD0]">
          <Upload className="h-4 w-4 text-[#F37021]" />
          2. Khôi phục từ JSON Live
          <input type="file" accept=".json,application/json" className="hidden" onChange={handleImportFile} />
        </label>
        <button
          type="button"
          onClick={() => exportStudentResultsCsv(store, false)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#0066B3] px-4 py-2.5 font-bold text-white"
        >
          <Download className="h-4 w-4" />
          3. CSV Kết quả tổng hợp (Excel)
        </button>
        <button
          type="button"
          onClick={() => exportBeforeAfterCsv(store)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#0066B3] bg-white px-4 py-2.5 font-bold text-[#0066B3]"
        >
          <Download className="h-4 w-4" />
          4. CSV Trước & Sau luyện tập
        </button>
        <button
          type="button"
          onClick={() => exportKnowledgeBreakdownCsv(store)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#5CA347] bg-[#E9F6E2] px-4 py-2.5 font-bold text-[#255C18]"
        >
          <Download className="h-4 w-4" />
          5. CSV Theo mã kiến thức (TP-01..08)
        </button>
        <button
          type="button"
          onClick={() => exportProgressRatesCsv(store)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-4 py-2.5 font-bold text-[#243247]"
        >
          <Download className="h-4 w-4" />
          6. CSV Tiến độ & Tỷ lệ hoàn thành
        </button>
        <button
          type="button"
          onClick={() => exportAILogsCsv(store.aiLogs)}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5D5BE] bg-[#FFFCF7] px-4 py-2.5 font-bold text-[#65432F] sm:col-span-2 lg:col-span-3"
        >
          <Download className="h-4 w-4" />
          7. CSV Nhật ký phân tích AI ({store.aiLogs.length} bản ghi)
        </button>
      </div>
    </div>
  );
};

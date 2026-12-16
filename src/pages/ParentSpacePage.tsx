import React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Bell,
  BookOpen,
  CheckCircle2,
  Clock,
  HeartHandshake,
  KeyRound,
  Lock,
  LogOut,
  MessageSquareHeart,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { LearnLoopStore } from '../types/learnloop';
import { buildSessionContext, getAuthorizedStudentsForSession } from '../services/rbacGuard';
import { MascotImage } from '../assets/mascots/mascotCatalog';
import { DemoDataTag, LoopStatusTag } from '../components/LoopBadges';
import { KNOWLEDGE_MAP_BY_ID } from '../data/decimalCurriculum';
import type { LiveParentMeResponse } from '../services/liveClient';

interface ParentSpacePageProps {
  store: LearnLoopStore;
  isLiveSession?: boolean;
  liveParentMe?: LiveParentMeResponse | null;
  liveSyncError?: string | null;
  onRefreshLive?: () => Promise<void>;
  onLogoutLive?: () => void;
  onOpenLiveParentLogin?: () => void;
  onSelectParentId: (parentId: string) => void;
}

export const ParentSpacePage: React.FC<ParentSpacePageProps> = ({
  store,
  isLiveSession = false,
  liveParentMe = null,
  liveSyncError = null,
  onRefreshLive,
  onLogoutLive,
  onOpenLiveParentLogin,
  onSelectParentId,
}) => {
  // Chế độ Live Phụ huynh đã đăng nhập bằng mã truy cập riêng
  if (isLiveSession && liveParentMe) {
    const { parent, student, classroom, disruption, assessment, loop } = liveParentMe;
    const allowAssessment = parent.allowViewAssessment;
    const allowLoop = parent.allowViewLoop;
    const allowComment = parent.allowViewTeacherComment;

    const chartData =
      allowLoop && loop
        ? loop.steps.map((step) => ({
            name: step.knowledgeId,
            'Trước củng cố': step.beforeCorrect,
            'Sau đánh giá lại': step.reassessmentCorrect ?? 0,
            'Tổng số câu': step.beforeTotal,
          }))
        : [];

    return (
      <div className="space-y-6 pb-12">
        {/* Thanh trạng thái phiên Phụ huynh Live (Chỉ xem) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#B9DDA8] bg-[#F7FCF5] px-5 py-3.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#E9F6E2] px-3 py-1.5 text-xs font-extrabold text-[#255C18]">
              <ShieldCheck className="h-4 w-4" />
              Phiên Phụ huynh · Live (Chỉ xem)
            </span>
            <div className="text-xs text-[#243247]">
              <strong>{parent.parentName}</strong> ({parent.relationship}) · Mã:{' '}
              <span className="font-mono font-bold text-[#0066B3]">{parent.parentCode}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#255C18]">
              <Lock className="h-3.5 w-3.5" />
              Chỉ hiển thị hồ sơ của {student.fullName} ({student.anonymousCode})
            </span>
            {onRefreshLive && (
              <button
                type="button"
                onClick={() => onRefreshLive()}
                className="inline-flex items-center gap-1 rounded-xl border border-[#0066B3] bg-white px-3 py-1.5 text-xs font-bold text-[#0066B3] hover:bg-[#E5F4FD]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Đồng bộ
              </button>
            )}
            {onLogoutLive && (
              <button
                type="button"
                onClick={onLogoutLive}
                className="inline-flex items-center gap-1 rounded-xl border border-[#E5D5BE] bg-white px-3 py-1.5 text-xs font-bold text-[#65432F] hover:bg-[#FFF5E6]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Đăng xuất
              </button>
            )}
          </div>
        </div>

        {liveSyncError && (
          <div className="rounded-2xl border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-xs font-bold text-[#991B1B]">
            {liveSyncError}
          </div>
        )}

        {/* Tổng quan nhẹ nhàng cho phụ huynh Live */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-[#E5D5BE] bg-gradient-to-br from-[#FFF5E6] to-white p-6 shadow-sm lg:col-span-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
              <MascotImage
                scene="thuyettrinh"
                persona={student.loopiPersona}
                customMascots={store.customMascots}
                className="h-32 w-32 shrink-0 border-2 border-[#E5D5BE]"
              />
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#0066B3]">
                  Đồng hành cùng con {student.fullName} ({student.anonymousCode}) · Lớp{' '}
                  {classroom.name}
                </p>
                <h2 className="text-2xl font-extrabold text-[#243247]">
                  Tình hình bắt nhịp kiến thức sau gián đoạn
                </h2>
                <p className="text-sm leading-relaxed text-[#475569]">
                  {disruption
                    ? `Đợt gián đoạn ghi nhận: ${disruption.sessionsMissed} buổi (${disruption.startDate} đến ${disruption.endDate}) — Chủ đề ${disruption.topic}.`
                    : `Con đang học tập trên lộ trình chính thức của lớp ${classroom.name}.`}
                </p>
                {allowLoop ? (
                  loop ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <LoopStatusTag status={loop.status} />
                      <span className="text-xs font-semibold text-[#5B677A]">
                        Hạn dự kiến: <span className="font-mono">{loop.dueDate}</span>
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs font-bold text-[#D97706]">
                      Giáo viên đang rà soát kết quả đánh giá và chưa phát hành lộ trình chính thức.
                    </p>
                  )
                ) : (
                  <p className="text-xs font-semibold text-[#5B677A]">
                    Giáo viên hiện chỉ chia sẻ thông tin tổng quan, chưa mở chi tiết lộ trình.
                  </p>
                )}
              </div>
            </div>

            {allowLoop && loop && (
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-[#E5D5BE] bg-white p-4">
                  <p className="text-xs text-[#5B677A]">Trạm cần củng cố</p>
                  <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#F37021]">
                    {loop.steps.length} trạm
                  </p>
                  <p className="text-[11px] text-[#475569]">
                    {loop.steps.map((s) => s.knowledgeId).join(', ')}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E5D5BE] bg-white p-4">
                  <p className="text-xs text-[#5B677A]">Đã hoàn thành luyện tập</p>
                  <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#0066B3]">
                    {loop.steps.filter((s) => s.practiceCompleted).length}/{loop.steps.length} trạm
                  </p>
                  <p className="text-[11px] text-[#475569]">Theo tiến độ từng bước</p>
                </div>
                <div className="rounded-2xl border border-[#E5D5BE] bg-white p-4">
                  <p className="text-xs text-[#5B677A]">Đã vượt đánh giá lại</p>
                  <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#255C18]">
                    {
                      loop.steps.filter(
                        (s) =>
                          s.reassessmentCorrect !== undefined &&
                          s.reassessmentCorrect >= s.minCorrectRequired
                      ).length
                    }
                    /{loop.steps.length} trạm
                  </p>
                  <p className="text-[11px] text-[#475569]">Cập nhật từ bài làm thực tế</p>
                </div>
              </div>
            )}
          </div>

          {/* Nhận xét của giáo viên & gợi ý tại nhà (nếu được giáo viên cho phép) */}
          <div className="space-y-4 lg:col-span-4">
            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-base font-extrabold text-[#243247]">
                <MessageSquareHeart className="h-5 w-5 text-[#F37021]" />
                Nhận xét của cô giáo
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
                {!allowComment
                  ? 'Giáo viên chưa bật quyền hiển thị nhận xét chi tiết cho tài khoản này.'
                  : loop?.teacherComment ||
                    'Giáo viên đang tổng hợp kết quả chẩn đoán của con và sẽ gửi nhận xét cụ thể sớm nhất.'}
              </p>
            </div>

            <div className="rounded-3xl border border-[#B9DDA8] bg-[#E9F6E2]/55 p-5">
              <h3 className="flex items-center gap-2 text-base font-extrabold text-[#255C18]">
                <HeartHandshake className="h-5 w-5" />
                Gợi ý phụ huynh hỗ trợ tại nhà
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#243247]">
                {!allowComment
                  ? 'Khuyến khích con duy trì thói quen ôn 10–15 phút mỗi ngày theo hướng dẫn trên lớp.'
                  : loop?.parentNote ||
                    'Khuyến khích con mỗi tối chỉ cần ôn 10–15 phút đúng trạm đang mở, không cần làm lại toàn bộ chương.'}
              </p>
            </div>
          </div>
        </div>

        {/* Chi tiết lộ trình & Biểu đồ Trước / Sau */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-7">
            <h3 className="text-lg font-extrabold text-[#243247]">
              Nhiệm vụ trong lộ trình đã duyệt
            </h3>
            {!allowLoop ? (
              <p className="mt-3 text-sm text-[#475569]">
                Giáo viên chưa mở quyền xem chi tiết nhiệm vụ luyện tập cho tài khoản này.
              </p>
            ) : !loop ? (
              <p className="mt-3 text-sm text-[#475569]">
                Chưa có lộ trình được giáo viên phát hành cho con.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {loop.steps.map((step) => {
                  const node = KNOWLEDGE_MAP_BY_ID[step.knowledgeId];
                  const passed =
                    step.reassessmentCorrect !== undefined &&
                    step.reassessmentCorrect >= step.minCorrectRequired;
                  return (
                    <div
                      key={step.id}
                      className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-mono text-xs font-bold text-[#0066B3]">
                          {step.knowledgeId} · {node.title}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-bold ${
                            passed
                              ? 'text-[#255C18]'
                              : step.practiceCompleted
                                ? 'text-[#0066B3]'
                                : 'text-[#D97706]'
                          }`}
                        >
                          {passed ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Đã đạt sau đánh giá lại
                            </>
                          ) : step.practiceCompleted ? (
                            <>
                              <Clock className="h-3.5 w-3.5" /> Đã luyện tập · Chờ đánh giá lại
                            </>
                          ) : (
                            <>
                              <BookOpen className="h-3.5 w-3.5" /> Đang thực hiện (~{step.estimatedMinutes} phút)
                            </>
                          )}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-[#475569]">{step.reason}</p>
                      <p className="mt-2 font-mono text-xs font-semibold text-[#65432F]">
                        Trước củng cố: {step.beforeCorrect}/{step.beforeTotal} → Sau đánh giá lại:{' '}
                        {step.reassessmentCorrect !== undefined
                          ? `${step.reassessmentCorrect}/${step.reassessmentTotal}`
                          : 'Chưa làm'}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-5 lg:col-span-5">
            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
              <h3 className="text-lg font-extrabold text-[#243247]">
                Tiến bộ trước & sau theo từng mã kiến thức
              </h3>
              <p className="mt-1 text-xs text-[#5B677A]">
                Chỉ hiển thị dữ liệu thực tế của con, không so sánh với bạn cùng lớp.
              </p>

              {chartData.length > 0 ? (
                <div className="mt-4 h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#EFE4D2" />
                      <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                      <YAxis allowDecimals={false} domain={[0, 2]} tick={{ fontSize: 12 }} />
                      <Tooltip />
                      <Legend wrapperStyle={{ fontSize: 12 }} />
                      <Bar dataKey="Trước củng cố" fill="#FFD66B" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="Sau đánh giá lại" fill="#5CA347" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <p className="mt-4 text-sm text-[#5B677A]">
                  Biểu đồ sẽ hiển thị khi con có lộ trình được giáo viên duyệt và chia sẻ.
                </p>
              )}
            </div>

            <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
              <h3 className="flex items-center gap-2 text-base font-extrabold text-[#243247]">
                <Bell className="h-4 w-4 text-[#0066B3]" />
                Thông báo & Quyền xem từ giáo viên
              </h3>
              <ul className="mt-3 space-y-2 text-xs text-[#475569]">
                {allowAssessment ? (
                  assessment?.status === 'submitted' ? (
                    <li>
                      • Con đã hoàn thành bài đánh giá chẩn đoán ({assessment.totalCorrect}/
                      {assessment.totalQuestions} câu)
                      {assessment.submittedAt
                        ? ` ngày ${new Date(assessment.submittedAt).toLocaleDateString('vi-VN')}`
                        : ''}
                      .
                    </li>
                  ) : (
                    <li>• Con chưa hoàn thành bài đánh giá chẩn đoán được giao.</li>
                  )
                ) : (
                  <li>• Giáo viên hiện chưa mở quyền xem kết quả bài đánh giá chẩn đoán.</li>
                )}
                {allowLoop && loop && (
                  <li>
                    • Lộ trình hiện tại gồm {loop.steps.length} trạm trọng tâm, giúp con không
                    phải làm lại các phần đã nắm vững.
                  </li>
                )}
                <li>• Tài khoản phụ huynh ở chế độ Chỉ xem (không sửa điểm hay lộ trình).</li>
              </ul>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Chế độ Demo Phụ huynh (giữ nguyên dữ liệu minh họa tách biệt)
  const session = buildSessionContext({ ...store, activeRole: 'parent' });
  const authorizedChildren = getAuthorizedStudentsForSession(store, session);
  const child = authorizedChildren[0];

  if (!child) {
    return (
      <div className="rounded-3xl border border-[#E5D5BE] bg-white p-8 text-center">
        <Lock className="mx-auto h-10 w-10 text-[#0066B3]" />
        <h2 className="mt-3 text-xl font-extrabold text-[#243247]">
          Chưa có liên kết phụ huynh – học sinh hợp lệ
        </h2>
        <p className="mt-1 text-sm text-[#475569]">
          Phụ huynh chỉ xem được thông tin của con em đã xác minh liên kết trong lớp 5A3.
        </p>
      </div>
    );
  }

  const assessment = store.assessments.find((a) => a.studentId === child.id);
  const rawLoop = store.loops.find((l) => l.studentId === child.id);

  // Phụ huynh CHỈ nhìn thấy lộ trình đã được giáo viên duyệt (không hiện bản nháp AI chưa duyệt)
  const approvedLoop =
    rawLoop &&
    ['approved', 'in_progress', 'pending_confirmation', 'completed'].includes(rawLoop.status)
      ? rawLoop
      : undefined;

  const disruption = store.disruptions.find((d) => d.studentId === child.id);

  const chartData =
    approvedLoop?.steps.map((step) => ({
      name: step.knowledgeId,
      'Trước củng cố': step.beforeCorrect,
      'Sau đánh giá lại': step.reassessmentCorrect ?? 0,
      'Tổng số câu': step.beforeTotal,
    })) ?? [];

  return (
    <div className="space-y-6 pb-12">
      {/* Thanh chọn phụ huynh liên kết minh họa & lối vào Live Phụ huynh */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-[#E5D5BE] bg-white px-5 py-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <DemoDataTag label="Dữ liệu minh họa · Góc Phụ huynh" />
          <label className="flex items-center gap-2 text-xs font-bold text-[#65432F]">
            <span>Tài khoản phụ huynh liên kết:</span>
            <select
              value={store.activeParentId}
              onChange={(e) => onSelectParentId(e.target.value)}
              className="rounded-xl border border-[#E5D5BE] bg-[#FFF5E6] px-3 py-1.5 text-xs font-bold text-[#243247]"
            >
              {store.parentLinks
                .filter((l) => l.verified)
                .map((l) => (
                  <option key={l.id} value={l.parentId}>
                    {l.parentName} ({l.relationship})
                  </option>
                ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#255C18]">
            <ShieldCheck className="h-4 w-4" />
            Chỉ hiển thị dữ liệu của {child.fullName} · Ẩn toàn bộ học sinh khác
          </span>
          {onOpenLiveParentLogin && (
            <button
              type="button"
              onClick={onOpenLiveParentLogin}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#255C18] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#1D4A13]"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Đăng nhập mã Phụ huynh (Live)
            </button>
          )}
        </div>
      </div>

      {/* Tổng quan nhẹ nhàng cho phụ huynh */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-[#E5D5BE] bg-gradient-to-br from-[#FFF5E6] to-white p-6 shadow-sm lg:col-span-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <MascotImage
              scene="thuyettrinh"
              persona={child.loopiPersona}
              customMascots={store.customMascots}
              className="h-32 w-32 shrink-0 border-2 border-[#E5D5BE]"
            />
            <div className="space-y-2">
              <p className="text-xs font-bold text-[#0066B3]">
                Đồng hành cùng con {child.fullName} · Lớp {child.className}
              </p>
              <h2 className="text-2xl font-extrabold text-[#243247]">
                Tình hình bắt nhịp kiến thức sau gián đoạn
              </h2>
              <p className="text-sm leading-relaxed text-[#475569]">
                {disruption
                  ? `Đợt gián đoạn ghi nhận: ${disruption.sessionsMissed} buổi (${disruption.startDate} đến ${disruption.endDate}) — Chủ đề ${disruption.topic}.`
                  : 'Con đang học theo lộ trình lớp 5A3.'}
              </p>
              {approvedLoop ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <LoopStatusTag status={approvedLoop.status} />
                  <span className="text-xs font-semibold text-[#5B677A]">
                    Hạn dự kiến: <span className="font-mono">{approvedLoop.dueDate}</span>
                  </span>
                </div>
              ) : (
                <p className="text-xs font-bold text-[#D97706]">
                  Giáo viên đang rà soát kết quả đánh giá và chưa phát hành lộ trình chính thức.
                </p>
              )}
            </div>
          </div>

          {approvedLoop && (
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-2xl bg-white p-4 border border-[#E5D5BE]">
                <p className="text-xs text-[#5B677A]">Trạm cần củng cố</p>
                <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#F37021]">
                  {approvedLoop.steps.length} trạm
                </p>
                <p className="text-[11px] text-[#475569]">
                  {approvedLoop.steps.map((s) => s.knowledgeId).join(', ')}
                </p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-[#E5D5BE]">
                <p className="text-xs text-[#5B677A]">Đã hoàn thành luyện tập</p>
                <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#0066B3]">
                  {approvedLoop.steps.filter((s) => s.practiceCompleted).length}/
                  {approvedLoop.steps.length} trạm
                </p>
                <p className="text-[11px] text-[#475569]">Theo tiến độ từng bước</p>
              </div>
              <div className="rounded-2xl bg-white p-4 border border-[#E5D5BE]">
                <p className="text-xs text-[#5B677A]">Đã vượt đánh giá lại</p>
                <p className="mt-1 font-mono text-xl font-extrabold tabular-nums text-[#255C18]">
                  {
                    approvedLoop.steps.filter(
                      (s) =>
                        s.reassessmentCorrect !== undefined &&
                        s.reassessmentCorrect >= s.minCorrectRequired
                    ).length
                  }
                  /{approvedLoop.steps.length} trạm
                </p>
                <p className="text-[11px] text-[#475569]">Cập nhật từ bài làm thực tế</p>
              </div>
            </div>
          )}
        </div>

        {/* Nhận xét của giáo viên & gợi ý tại nhà */}
        <div className="space-y-4 lg:col-span-4">
          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-base font-extrabold text-[#243247]">
              <MessageSquareHeart className="h-5 w-5 text-[#F37021]" />
              Nhận xét của cô giáo
            </h3>
            <p className="mt-2.5 text-sm leading-relaxed text-[#475569]">
              {approvedLoop?.teacherComment ||
                'Giáo viên đang tổng hợp kết quả chẩn đoán của con và sẽ gửi nhận xét cụ thể sớm nhất.'}
            </p>
          </div>

          <div className="rounded-3xl border border-[#B9DDA8] bg-[#E9F6E2]/55 p-5">
            <h3 className="flex items-center gap-2 text-base font-extrabold text-[#255C18]">
              <HeartHandshake className="h-5 w-5" />
              Gợi ý phụ huynh hỗ trợ tại nhà
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-[#243247]">
              {approvedLoop?.parentNote ||
                'Khuyến khích con mỗi tối chỉ cần ôn 10–15 phút đúng trạm đang mở, không cần làm lại toàn bộ chương.'}
            </p>
          </div>
        </div>
      </div>

      {/* Chi tiết lộ trình & Biểu đồ Trước / Sau */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-7">
          <h3 className="text-lg font-extrabold text-[#243247]">
            Nhiệm vụ trong lộ trình đã duyệt
          </h3>
          {!approvedLoop ? (
            <p className="mt-3 text-sm text-[#475569]">
              Chưa có lộ trình được phát hành cho con.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {approvedLoop.steps.map((step) => {
                const node = KNOWLEDGE_MAP_BY_ID[step.knowledgeId];
                const passed =
                  step.reassessmentCorrect !== undefined &&
                  step.reassessmentCorrect >= step.minCorrectRequired;
                return (
                  <div
                    key={step.id}
                    className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#0066B3]">
                        {step.knowledgeId} · {node.title}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold ${
                          passed
                            ? 'text-[#255C18]'
                            : step.practiceCompleted
                              ? 'text-[#0066B3]'
                              : 'text-[#D97706]'
                        }`}
                      >
                        {passed ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Đã đạt sau đánh giá lại
                          </>
                        ) : step.practiceCompleted ? (
                          <>
                            <Clock className="h-3.5 w-3.5" /> Đã luyện tập · Chờ đánh giá lại
                          </>
                        ) : (
                          <>
                            <BookOpen className="h-3.5 w-3.5" /> Đang thực hiện (~{step.estimatedMinutes} phút)
                          </>
                        )}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs text-[#475569]">{step.reason}</p>
                    <p className="mt-2 font-mono text-xs font-semibold text-[#65432F]">
                      Trước củng cố: {step.beforeCorrect}/{step.beforeTotal} → Sau đánh giá lại:{' '}
                      {step.reassessmentCorrect !== undefined
                        ? `${step.reassessmentCorrect}/${step.reassessmentTotal}`
                        : 'Chưa làm'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="space-y-5 lg:col-span-5">
          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
            <h3 className="text-lg font-extrabold text-[#243247]">
              Tiến bộ trước & sau theo từng mã kiến thức
            </h3>
            <p className="mt-1 text-xs text-[#5B677A]">
              Chỉ hiển thị dữ liệu thực tế của con, không so sánh với bạn cùng lớp.
            </p>

            {chartData.length > 0 ? (
              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#EFE4D2" />
                    <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                    <YAxis allowDecimals={false} domain={[0, 2]} tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar dataKey="Trước củng cố" fill="#FFD66B" radius={[6, 6, 0, 0]} />
                    <Bar dataKey="Sau đánh giá lại" fill="#5CA347" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="mt-4 text-sm text-[#5B677A]">
                Biểu đồ sẽ hiển thị khi con có lộ trình được duyệt.
              </p>
            )}
          </div>

          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-base font-extrabold text-[#243247]">
              <Bell className="h-4 w-4 text-[#0066B3]" />
              Thông báo cho phụ huynh
            </h3>
            <ul className="mt-3 space-y-2 text-xs text-[#475569]">
              {assessment?.status === 'submitted' ? (
                <li>
                  • Con đã hoàn thành bài đánh giá chẩn đoán ngày{' '}
                  {assessment.submittedAt
                    ? new Date(assessment.submittedAt).toLocaleDateString('vi-VN')
                    : 'gần đây'}
                  .
                </li>
              ) : (
                <li>• Con có 1 bài đánh giá chẩn đoán ngắn đang chờ thực hiện.</li>
              )}
              {approvedLoop && (
                <li>
                  • Lộ trình hiện tại gồm {approvedLoop.steps.length} trạm trọng tâm, giúp con không
                  phải làm lại các phần đã nắm vững.
                </li>
              )}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
};

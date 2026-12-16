import React, { useMemo, useState } from 'react';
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
  Camera,
  ClipboardList,
  Clock,
  Download,
  FileText,
  Plus,
  Printer,
  Send,
  Trash2,
} from 'lucide-react';
import {
  EvidencePhoto,
  LearnLoopStore,
  Survey,
  SurveyCategory,
  SurveyQuestion,
  SurveyQuestionType,
  SurveyResponse,
  TimeComparisonRecord,
} from '../types/learnloop';
import {
  exportAILogsCsv,
  exportFullBackupJson,
  exportStudentResultsCsv,
  exportSurveyResponsesCsv,
} from '../services/csvExport';
import { ALL_KNOWLEDGE_IDS } from '../data/decimalCurriculum';
import { DemoDataTag } from './LoopBadges';

interface EvidenceSurveyCenterProps {
  store: LearnLoopStore;
  onAddSurvey: (survey: Survey) => void;
  onToggleSurveyStatus: (surveyId: string, status: Survey['status']) => void;
  onSubmitSurveyResponse: (response: SurveyResponse) => void;
  onAddEvidencePhoto: (photo: EvidencePhoto) => void;
  onDeleteEvidencePhoto: (photoId: string) => void;
  onAddTimeRecord: (record: TimeComparisonRecord) => void;
}

export const EvidenceSurveyCenter: React.FC<EvidenceSurveyCenterProps> = ({
  store,
  onAddSurvey,
  onToggleSurveyStatus,
  onSubmitSurveyResponse,
  onAddEvidencePhoto,
  onDeleteEvidencePhoto,
  onAddTimeRecord,
}) => {
  const [subTab, setSubTab] = useState<'reports' | 'surveys' | 'evidence' | 'time'>('reports');
  const [anonymizeExport, setAnonymizeExport] = useState(false);

  // Survey creation state
  const [newSurveyTitle, setNewSurveyTitle] = useState('');
  const [newSurveyCategory, setNewSurveyCategory] =
    useState<SurveyCategory>('sau_trải_nghiệm');
  const [newSurveyTarget, setNewSurveyTarget] =
    useState<Survey['targetAudience']>('học_sinh');
  const [newSurveyAnon, setNewSurveyAnon] = useState(true);
  const [newQuestionPrompt, setNewQuestionPrompt] = useState('');
  const [newQuestionType, setNewQuestionType] = useState<SurveyQuestionType>('scale');
  const [draftQuestions, setDraftQuestions] = useState<SurveyQuestion[]>([]);

  // Survey filling state
  const [activeSurveyId, setActiveSurveyId] = useState<string>(store.surveys[0]?.id ?? '');
  const [fillAnswers, setFillAnswers] = useState<Record<string, string | string[] | number>>({});
  const [fillAnonymous, setFillAnonymous] = useState(true);
  const [fillName, setFillName] = useState('');
  const [surveyFeedbackMsg, setSurveyFeedbackMsg] = useState<string | null>(null);

  // Time record form state
  const [convMinutes, setConvMinutes] = useState('45');
  const [llMinutes, setLlMinutes] = useState('12');
  const [aiRevMinutes, setAiRevMinutes] = useState('5');
  const [suitability, setSuitability] = useState('5');
  const [timeFeedback, setTimeFeedback] = useState('');
  const [timeLimitations, setTimeLimitations] = useState('');
  const [timeRecommendations, setTimeRecommendations] = useState('');

  // Evidence photo upload state
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoActivity, setPhotoActivity] = useState('Thử nghiệm lớp 5A3');
  const [photoCaption, setPhotoCaption] = useState('');

  // Báo cáo lớp: CHỈ so sánh trước/sau trên các trường hợp có đủ cặp dữ liệu tương ứng!
  const pairedBeforeAfterStats = useMemo(() => {
    return ALL_KNOWLEDGE_IDS.map((kId) => {
      const pairedSteps = store.loops.flatMap((loop) =>
        loop.steps.filter(
          (s) =>
            s.knowledgeId === kId &&
            s.reassessmentCorrect !== undefined &&
            s.reassessmentTotal &&
            s.reassessmentTotal > 0
        )
      );
      const n = pairedSteps.length;
      const beforeSum = pairedSteps.reduce((acc, s) => acc + s.beforeCorrect, 0);
      const beforeTotalSum = pairedSteps.reduce((acc, s) => acc + s.beforeTotal, 0);
      const afterSum = pairedSteps.reduce((acc, s) => acc + (s.reassessmentCorrect ?? 0), 0);
      const afterTotalSum = pairedSteps.reduce((acc, s) => acc + (s.reassessmentTotal ?? 0), 0);

      const beforePct = beforeTotalSum > 0 ? Math.round((beforeSum / beforeTotalSum) * 100) : 0;
      const afterPct = afterTotalSum > 0 ? Math.round((afterSum / afterTotalSum) * 100) : 0;

      return {
        knowledgeId: kId,
        pairedCount: n,
        beforePct,
        afterPct,
        beforeRaw: `${beforeSum}/${beforeTotalSum}`,
        afterRaw: `${afterSum}/${afterTotalSum}`,
      };
    });
  }, [store.loops]);

  const activeSurvey = store.surveys.find((s) => s.id === activeSurveyId) ?? store.surveys[0];
  const activeResponses = store.surveyResponses.filter(
    (r) => r.surveyId === activeSurvey?.id
  );

  const handleAddDraftQuestion = () => {
    if (!newQuestionPrompt.trim()) return;
    setDraftQuestions((prev) => [
      ...prev,
      {
        id: `SQ-${Date.now()}-${prev.length + 1}`,
        type: newQuestionType,
        prompt: newQuestionPrompt.trim(),
        options:
          newQuestionType === 'single' || newQuestionType === 'multiple'
            ? ['Rất phù hợp', 'Phù hợp', 'Cần điều chỉnh']
            : undefined,
        required: true,
      },
    ]);
    setNewQuestionPrompt('');
  };

  const handlePublishSurvey = () => {
    if (!newSurveyTitle.trim() || draftQuestions.length === 0) return;
    const created: Survey = {
      id: `SRV-${Date.now()}`,
      title: newSurveyTitle.trim(),
      category: newSurveyCategory,
      targetAudience: newSurveyTarget,
      allowAnonymous: newSurveyAnon,
      status: 'đang_mở',
      startDate: new Date().toISOString().slice(0, 10),
      endDate: '2026-12-31',
      questions: draftQuestions,
      createdAt: new Date().toISOString(),
      isDemoData: true,
    };
    onAddSurvey(created);
    setActiveSurveyId(created.id);
    setNewSurveyTitle('');
    setDraftQuestions([]);
  };

  const handleSubmitResponse = () => {
    if (!activeSurvey) return;
    const resp: SurveyResponse = {
      id: `RESP-${Date.now()}`,
      surveyId: activeSurvey.id,
      respondentLabel: fillAnonymous ? 'Ẩn danh' : fillName.trim() || 'Người tham gia',
      isAnonymous: fillAnonymous,
      answers: fillAnswers,
      submittedAt: new Date().toISOString(),
      isDemoData: true,
    };
    onSubmitSurveyResponse(resp);
    setFillAnswers({});
    setSurveyFeedbackMsg('Đã ghi nhận phản hồi khảo sát thực tế!');
    setTimeout(() => setSurveyFeedbackMsg(null), 3000);
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onAddEvidencePhoto({
          id: `EVI-${Date.now()}`,
          title: photoTitle.trim() || file.name,
          activityType: photoActivity,
          className: store.classroom.name,
          subject: 'Toán',
          date: new Date().toISOString().slice(0, 10),
          caption: photoCaption.trim() || 'Minh chứng triển khai thực tế do giáo viên tải lên.',
          dataUrl: reader.result,
          uploadedBy: store.classroom.teacherName,
        });
        setPhotoTitle('');
        setPhotoCaption('');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveTimeRecord = (e: React.FormEvent) => {
    e.preventDefault();
    onAddTimeRecord({
      id: `TIME-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      teacherLabel: store.classroom.teacherName,
      conventionalPrepMinutes: Math.max(0, Number(convMinutes) || 0),
      learnLoopPrepMinutes: Math.max(0, Number(llMinutes) || 0),
      aiReviewMinutes: Math.max(0, Number(aiRevMinutes) || 0),
      suitabilityRating: Math.min(5, Math.max(1, Number(suitability) || 5)),
      feedback: timeFeedback.trim() || 'Không có ghi chú thêm.',
      limitations: timeLimitations.trim() || 'Chưa ghi nhận.',
      recommendations: timeRecommendations.trim() || 'Tiếp tục theo dõi thêm dữ liệu lớp.',
    });
    setTimeFeedback('');
    setTimeLimitations('');
    setTimeRecommendations('');
  };

  return (
    <div className="space-y-6">
      {/* Header & Nút xuất minh chứng */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-[#243247]">
              Báo cáo, Khảo sát & Trung tâm Minh chứng AI Educamp
            </h2>
            <DemoDataTag />
          </div>
          <p className="mt-1 text-xs text-[#5B677A]">
            Chỉ hiển thị số liệu đo được thực tế; không tạo phản hồi khảo sát hay ảnh thực nghiệm giả.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5D5BE] bg-[#FFF5E6] px-3 py-2 text-xs font-bold text-[#65432F]">
            <input
              type="checkbox"
              checked={anonymizeExport}
              onChange={(e) => setAnonymizeExport(e.target.checked)}
            />
            Ẩn danh khi xuất
          </label>
          <button
            type="button"
            onClick={() => exportStudentResultsCsv(store, anonymizeExport)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#0066B3] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#004E8A]"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV Kết quả
          </button>
          <button
            type="button"
            onClick={() => exportAILogsCsv(store.aiLogs)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F37021] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#E85D04]"
          >
            <Download className="h-3.5 w-3.5" />
            Xuất CSV Nhật ký AI
          </button>
          <button
            type="button"
            onClick={() => exportFullBackupJson(store)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#243247] hover:bg-[#F8FAFC]"
          >
            <FileText className="h-3.5 w-3.5" />
            Sao lưu JSON
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#243247] hover:bg-[#F8FAFC]"
          >
            <Printer className="h-3.5 w-3.5" />
            In / Lưu PDF
          </button>
        </div>
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'reports' as const, label: 'Báo cáo Lớp & Trước/Sau', icon: FileText },
          { id: 'surveys' as const, label: `Khảo sát trực tuyến (${store.surveys.length})`, icon: ClipboardList },
          { id: 'time' as const, label: `Đo thời gian chuẩn bị (${store.timeRecords.length})`, icon: Clock },
          { id: 'evidence' as const, label: `Ảnh minh chứng thực tế (${store.evidencePhotos.length})`, icon: Camera },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSubTab(item.id)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition-colors ${
                subTab === item.id
                  ? 'bg-[#243247] text-white'
                  : 'border border-[#E5D5BE] bg-white text-[#475569] hover:bg-[#FFF5E6]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* SUBTAB 1: BÁO CÁO LỚP */}
      {subTab === 'reports' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#E5D5BE] bg-white p-4">
              <p className="text-xs text-[#5B677A]">Học sinh tham gia (Lớp 5A3)</p>
              <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#243247]">
                {store.students.filter((s) => !s.archived).length}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5D5BE] bg-white p-4">
              <p className="text-xs text-[#5B677A]">Lộ trình AI tạo / đã duyệt</p>
              <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#0066B3]">
                {store.loops.length} /{' '}
                {
                  store.loops.filter((l) =>
                    ['approved', 'in_progress', 'pending_confirmation', 'completed'].includes(
                      l.status
                    )
                  ).length
                }
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5D5BE] bg-white p-4">
              <p className="text-xs text-[#5B677A]">Vòng lặp hoàn thành</p>
              <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#255C18]">
                {store.loops.filter((l) => l.status === 'completed').length}
              </p>
            </div>
            <div className="rounded-2xl border border-[#E5D5BE] bg-white p-4">
              <p className="text-xs text-[#5B677A]">Lượt gọi AI / Fallback</p>
              <p className="mt-1 font-mono text-2xl font-extrabold tabular-nums text-[#F37021]">
                {store.aiLogs.length} /{' '}
                {store.aiLogs.filter((l) => l.source === 'rule_fallback').length}
              </p>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
            <h3 className="text-lg font-extrabold text-[#243247]">
              So sánh Trước / Sau theo mã kiến thức (chỉ tính các cặp đã đánh giá lại)
            </h3>
            <p className="mt-1 text-xs text-[#5B677A]">
              Ghi rõ mẫu số n theo từng mã kiến thức; không suy diễn hiệu quả trên các trạm chưa có dữ liệu đánh giá lại.
            </p>

            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={pairedBeforeAfterStats.filter((d) => d.pairedCount > 0)}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EFE4D2" />
                  <XAxis dataKey="knowledgeId" tick={{ fontSize: 12 }} />
                  <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="beforePct" name="Trước củng cố (%)" fill="#FFD66B" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="afterPct" name="Sau đánh giá lại (%)" fill="#5CA347" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#E5D5BE] text-[#65432F]">
                    <th className="py-2 pr-3 font-bold">Mã kiến thức</th>
                    <th className="py-2 pr-3 font-bold">Số cặp có dữ liệu (n)</th>
                    <th className="py-2 pr-3 font-bold">Trước củng cố</th>
                    <th className="py-2 font-bold">Sau đánh giá lại</th>
                  </tr>
                </thead>
                <tbody>
                  {pairedBeforeAfterStats.map((row) => (
                    <tr key={row.knowledgeId} className="border-b border-[#F5ECE0]">
                      <td className="py-2 pr-3 font-mono font-bold text-[#0066B3]">
                        {row.knowledgeId}
                      </td>
                      <td className="py-2 pr-3 font-mono tabular-nums">n = {row.pairedCount}</td>
                      <td className="py-2 pr-3 font-mono tabular-nums">
                        {row.pairedCount > 0 ? `${row.beforeRaw} (${row.beforePct}%)` : 'Chưa có cặp đối chiếu'}
                      </td>
                      <td className="py-2 font-mono tabular-nums">
                        {row.pairedCount > 0 ? `${row.afterRaw} (${row.afterPct}%)` : 'Chưa có cặp đối chiếu'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* SUBTAB 2: KHẢO SÁT TRỰC TUYẾN */}
      {subTab === 'surveys' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Tạo khảo sát mới */}
          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-5 space-y-4">
            <h3 className="text-lg font-extrabold text-[#243247]">Tạo khảo sát trực tuyến mới</h3>
            <input
              type="text"
              value={newSurveyTitle}
              onChange={(e) => setNewSurveyTitle(e.target.value)}
              placeholder="Tiêu đề khảo sát (VD: Khảo sát trước triển khai)"
              className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={newSurveyCategory}
                onChange={(e) => setNewSurveyCategory(e.target.value as SurveyCategory)}
                className="rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs font-semibold"
              >
                <option value="trước_triển_khai">Trước triển khai</option>
                <option value="sau_trải_nghiệm">Sau trải nghiệm</option>
                <option value="phản_hồi_giáo_viên">Phản hồi giáo viên</option>
                <option value="phản_hồi_phụ_huynh">Phản hồi phụ huynh</option>
              </select>
              <select
                value={newSurveyTarget}
                onChange={(e) => setNewSurveyTarget(e.target.value as Survey['targetAudience'])}
                className="rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs font-semibold"
              >
                <option value="học_sinh">Học sinh</option>
                <option value="giáo_viên">Giáo viên</option>
                <option value="phụ_huynh">Phụ huynh</option>
              </select>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-[#475569]">
              <input
                type="checkbox"
                checked={newSurveyAnon}
                onChange={(e) => setNewSurveyAnon(e.target.checked)}
              />
              Cho phép gửi phản hồi ẩn danh
            </label>

            <div className="space-y-2 border-t border-[#F0E4D2] pt-3">
              <p className="text-xs font-bold text-[#65432F]">Thêm câu hỏi khảo sát</p>
              <select
                value={newQuestionType}
                onChange={(e) => setNewQuestionType(e.target.value as SurveyQuestionType)}
                className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs font-semibold"
              >
                <option value="scale">Thang đo 1–5</option>
                <option value="single">Một lựa chọn</option>
                <option value="multiple">Nhiều lựa chọn</option>
                <option value="short">Câu trả lời ngắn</option>
                <option value="open">Góp ý mở</option>
              </select>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newQuestionPrompt}
                  onChange={(e) => setNewQuestionPrompt(e.target.value)}
                  placeholder="Nhập nội dung câu hỏi..."
                  className="flex-1 rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddDraftQuestion}
                  className="rounded-xl bg-[#FFF5E6] px-3 py-2 text-xs font-bold text-[#F37021] hover:bg-[#FFEAD0]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
              {draftQuestions.length > 0 && (
                <ul className="space-y-1 text-xs text-[#475569]">
                  {draftQuestions.map((dq, idx) => (
                    <li key={dq.id}>
                      {idx + 1}. [{dq.type}] {dq.prompt}
                    </li>
                  ))}
                </ul>
              )}
              <button
                type="button"
                disabled={!newSurveyTitle.trim() || draftQuestions.length === 0}
                onClick={handlePublishSurvey}
                className="w-full rounded-xl bg-[#F37021] px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40"
              >
                Phát hành khảo sát
              </button>
            </div>
          </div>

          {/* Thu thập & Thống kê phản hồi thực tế */}
          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <select
                value={activeSurvey?.id ?? ''}
                onChange={(e) => setActiveSurveyId(e.target.value)}
                className="rounded-xl border border-[#E5D5BE] bg-[#FFF5E6] px-3 py-2 text-xs font-bold text-[#243247]"
              >
                {store.surveys.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title} ({s.status})
                  </option>
                ))}
              </select>
              {activeSurvey && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onToggleSurveyStatus(
                        activeSurvey.id,
                        activeSurvey.status === 'đang_mở' ? 'đã_đóng' : 'đang_mở'
                      )
                    }
                    className="rounded-xl border border-[#CBD5E1] px-3 py-1.5 text-xs font-bold"
                  >
                    {activeSurvey.status === 'đang_mở' ? 'Đóng khảo sát' : 'Mở lại'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportSurveyResponsesCsv(activeSurvey, activeResponses, anonymizeExport)
                    }
                    className="inline-flex items-center gap-1 rounded-xl bg-[#0066B3] px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Download className="h-3.5 w-3.5" />
                    CSV ({activeResponses.length})
                  </button>
                </div>
              )}
            </div>

            {surveyFeedbackMsg && (
              <div className="rounded-xl bg-[#E9F6E2] px-4 py-2 text-xs font-bold text-[#255C18]">
                {surveyFeedbackMsg}
              </div>
            )}

            {activeSurvey && activeSurvey.status === 'đang_mở' && (
              <div className="space-y-4 rounded-2xl border border-[#F0E4D2] bg-[#FFFCF7] p-4">
                <p className="text-xs font-bold text-[#0066B3]">
                  Biểu mẫu ghi nhận phản hồi thực tế ({activeResponses.length} phiếu đã thu)
                </p>

                {activeSurvey.allowAnonymous && (
                  <div className="flex flex-wrap items-center gap-3 text-xs">
                    <label className="flex items-center gap-1.5 font-semibold">
                      <input
                        type="checkbox"
                        checked={fillAnonymous}
                        onChange={(e) => setFillAnonymous(e.target.checked)}
                      />
                      Gửi ẩn danh
                    </label>
                    {!fillAnonymous && (
                      <input
                        type="text"
                        value={fillName}
                        onChange={(e) => setFillName(e.target.value)}
                        placeholder="Tên hoặc mã người trả lời"
                        className="rounded-lg border border-[#E5D5BE] px-2.5 py-1 text-xs"
                      />
                    )}
                  </div>
                )}

                {activeSurvey.questions.map((q) => (
                  <div key={q.id} className="space-y-1.5">
                    <p className="text-xs font-bold text-[#243247]">{q.prompt}</p>
                    {q.type === 'scale' && (
                      <div className="flex gap-2">
                        {[1, 2, 3, 4, 5].map((num) => (
                          <button
                            key={num}
                            type="button"
                            onClick={() =>
                              setFillAnswers((prev) => ({ ...prev, [q.id]: num }))
                            }
                            className={`h-9 w-9 rounded-xl font-mono text-xs font-bold ${
                              fillAnswers[q.id] === num
                                ? 'bg-[#F37021] text-white'
                                : 'border border-[#E5D5BE] bg-white text-[#475569]'
                            }`}
                          >
                            {num}
                          </button>
                        ))}
                      </div>
                    )}
                    {q.type === 'single' && (
                      <div className="flex flex-wrap gap-2">
                        {q.options?.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            onClick={() =>
                              setFillAnswers((prev) => ({ ...prev, [q.id]: opt }))
                            }
                            className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                              fillAnswers[q.id] === opt
                                ? 'bg-[#0066B3] text-white'
                                : 'border border-[#E5D5BE] bg-white text-[#475569]'
                            }`}
                          >
                            {opt}
                          </button>
                        ))}
                      </div>
                    )}
                    {q.type === 'multiple' && (
                      <div className="flex flex-wrap gap-2">
                        {q.options?.map((opt) => {
                          const currentArr = Array.isArray(fillAnswers[q.id])
                            ? (fillAnswers[q.id] as string[])
                            : [];
                          const checked = currentArr.includes(opt);
                          return (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => {
                                const next = checked
                                  ? currentArr.filter((i) => i !== opt)
                                  : [...currentArr, opt];
                                setFillAnswers((prev) => ({ ...prev, [q.id]: next }));
                              }}
                              className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
                                checked
                                  ? 'bg-[#255C18] text-white'
                                  : 'border border-[#E5D5BE] bg-white text-[#475569]'
                              }`}
                            >
                              {opt}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {(q.type === 'short' || q.type === 'open') && (
                      <textarea
                        rows={2}
                        value={String(fillAnswers[q.id] ?? '')}
                        onChange={(e) =>
                          setFillAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        className="w-full rounded-xl border border-[#E5D5BE] bg-white px-3 py-2 text-xs"
                      />
                    )}
                  </div>
                ))}

                <button
                  type="button"
                  onClick={handleSubmitResponse}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#F37021] px-4 py-2 text-xs font-bold text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  Gửi phản hồi thực tế
                </button>
              </div>
            )}

            {activeResponses.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#CBD5E1] p-6 text-center text-xs text-[#5B677A]">
                Chưa có phản hồi khảo sát nào được gửi (hệ thống không tạo kết quả khảo sát giả).
              </div>
            ) : (
              <div className="space-y-2">
                <h4 className="text-xs font-bold text-[#65432F]">
                  Danh sách phản hồi thực tế ({activeResponses.length})
                </h4>
                {activeResponses.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-[#E5D5BE] bg-white p-3 text-xs"
                  >
                    <div className="flex justify-between font-bold text-[#243247]">
                      <span>{r.isAnonymous ? 'Ẩn danh' : r.respondentLabel}</span>
                      <span className="font-mono text-[#94A3B8]">
                        {new Date(r.submittedAt).toLocaleString('vi-VN')}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 3: GHI NHẬN THỜI GIAN CHUẨN BỊ THỰC TẾ */}
      {subTab === 'time' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <form
            onSubmit={handleSaveTimeRecord}
            className="space-y-3 rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-5"
          >
            <h3 className="text-lg font-extrabold text-[#243247]">
              Ghi nhận thời gian chuẩn bị thực tế
            </h3>
            <p className="text-xs text-[#5B677A]">
              Chỉ ghi nhận số phút đo thực tế; hệ thống không tự tính tỷ lệ tiết kiệm khi chưa có dữ liệu đo.
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-bold">Cách thông thường (phút)</span>
                <input
                  type="number"
                  min={0}
                  value={convMinutes}
                  onChange={(e) => setConvMinutes(e.target.value)}
                  className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Dùng LearnLoop (phút)</span>
                <input
                  type="number"
                  min={0}
                  value={llMinutes}
                  onChange={(e) => setLlMinutes(e.target.value)}
                  className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Kiểm duyệt AI (phút)</span>
                <input
                  type="number"
                  min={0}
                  value={aiRevMinutes}
                  onChange={(e) => setAiRevMinutes(e.target.value)}
                  className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2"
                />
              </label>
              <label className="space-y-1">
                <span className="font-bold">Mức phù hợp (1–5)</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={suitability}
                  onChange={(e) => setSuitability(e.target.value)}
                  className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2"
                />
              </label>
            </div>
            <input
              type="text"
              value={timeFeedback}
              onChange={(e) => setTimeFeedback(e.target.value)}
              placeholder="Phản hồi chuyên môn của giáo viên"
              className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={timeLimitations}
              onChange={(e) => setTimeLimitations(e.target.value)}
              placeholder="Hạn chế ghi nhận (nếu có)"
              className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={timeRecommendations}
              onChange={(e) => setTimeRecommendations(e.target.value)}
              placeholder="Đề xuất cải tiến"
              className="w-full rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-[#0066B3] px-4 py-2.5 text-xs font-bold text-white"
            >
              Lưu bản ghi đo thời gian
            </button>
          </form>

          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm lg:col-span-7">
            <h3 className="text-lg font-extrabold text-[#243247]">
              Nhật ký đo thực tế ({store.timeRecords.length})
            </h3>
            {store.timeRecords.length === 0 ? (
              <p className="mt-4 text-sm text-[#5B677A]">
                Chưa có dữ liệu đo thời gian nào được ghi nhận. Giáo viên nhập trực tiếp ở biểu mẫu bên trái sau khi thử nghiệm.
              </p>
            ) : (
              <div className="mt-4 space-y-3">
                {store.timeRecords.map((rec) => (
                  <div key={rec.id} className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-4 text-xs">
                    <div className="flex flex-wrap justify-between gap-2 font-bold text-[#243247]">
                      <span>{rec.teacherLabel} · {rec.date}</span>
                      <span className="font-mono text-[#0066B3]">
                        Thường: {rec.conventionalPrepMinutes}p | LearnLoop: {rec.learnLoopPrepMinutes}p | Duyệt AI: {rec.aiReviewMinutes}p
                      </span>
                    </div>
                    <p className="mt-1.5 text-[#475569]">Phù hợp: {rec.suitabilityRating}/5 · {rec.feedback}</p>
                    <p className="mt-1 text-[#5B677A]">Hạn chế: {rec.limitations} · Đề xuất: {rec.recommendations}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SUBTAB 4: ẢNH MINH CHỨNG TRIỂN KHAI */}
      {subTab === 'evidence' && (
        <div className="space-y-5 rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h3 className="text-lg font-extrabold text-[#243247]">
                Kho ảnh minh chứng triển khai do giáo viên tải lên
              </h3>
              <p className="text-xs text-[#5B677A]">
                Chỉ lưu ảnh thật do giáo viên tải lên (không tạo ảnh thực nghiệm giả).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={photoTitle}
                onChange={(e) => setPhotoTitle(e.target.value)}
                placeholder="Tiêu đề ảnh minh chứng"
                className="rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
              />
              <input
                type="text"
                value={photoActivity}
                onChange={(e) => setPhotoActivity(e.target.value)}
                placeholder="Hoạt động (VD: Lớp 5A3)"
                className="rounded-xl border border-[#E5D5BE] px-3 py-2 text-xs"
              />
              <label className="cursor-pointer rounded-xl bg-[#F37021] px-4 py-2 text-xs font-bold text-white hover:bg-[#E85D04]">
                Tải ảnh lên
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {store.evidencePhotos.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#CBD5E1] p-8 text-center text-sm text-[#5B677A]">
              Chưa có ảnh triển khai thực tế nào được tải lên.
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {store.evidencePhotos.map((p) => (
                <div key={p.id} className="overflow-hidden rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7]">
                  <img
                    src={p.dataUrl}
                    alt={p.title}
                    referrerPolicy="no-referrer"
                    className="h-44 w-full object-cover"
                  />
                  <div className="p-3.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#243247]">{p.title}</span>
                      <button
                        type="button"
                        onClick={() => onDeleteEvidencePhoto(p.id)}
                        aria-label="Xóa ảnh minh chứng"
                        className="text-[#DC2626] hover:opacity-80"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <p className="mt-1 text-[#5B677A]">
                      {p.activityType} · {p.date}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

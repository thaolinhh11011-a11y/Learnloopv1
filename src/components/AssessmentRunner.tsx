import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  HelpCircle,
  Lightbulb,
  Save,
  Send,
} from 'lucide-react';
import {
  MascotPersona,
  MascotSceneKey,
  QuestionItem,
  QuestionPhase,
  QuestionResponse,
} from '../types/learnloop';
import { gradeSingleQuestion } from '../services/gradingService';
import { MascotImage } from '../assets/mascots/mascotCatalog';
import { KNOWLEDGE_MAP_BY_ID } from '../data/decimalCurriculum';

interface AssessmentRunnerProps {
  title: string;
  phase: QuestionPhase;
  questions: QuestionItem[];
  initialResponses?: QuestionResponse[];
  persona: MascotPersona;
  customMascots?: Partial<Record<MascotSceneKey, string>>;
  onSaveDraft?: (responses: QuestionResponse[]) => void | Promise<void>;
  onSubmit: (responses: QuestionResponse[]) => void | Promise<void>;
  onCancel?: () => void;
}

export const AssessmentRunner: React.FC<AssessmentRunnerProps> = ({
  title,
  phase,
  questions,
  initialResponses = [],
  persona,
  customMascots,
  onSaveDraft,
  onSubmit,
  onCancel,
}) => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const r of initialResponses) {
      map[r.questionId] = r.studentAnswer;
    }
    return map;
  });
  const [timeMap, setTimeMap] = useState<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const r of initialResponses) {
      map[r.questionId] = r.timeSpentSec;
    }
    return map;
  });
  const [showHint, setShowHint] = useState(false);
  const [checkedPracticeIds, setCheckedPracticeIds] = useState<Record<string, boolean>>({});
  const [practiceNeedAnswerNotice, setPracticeNeedAnswerNotice] = useState(false);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);

  const currentQuestion = questions[currentIndex];

  useEffect(() => {
    if (!currentQuestion) return;
    const timer = setInterval(() => {
      setTimeMap((prev) => ({
        ...prev,
        [currentQuestion.id]: (prev[currentQuestion.id] ?? 0) + 1,
      }));
    }, 1000);
    return () => clearInterval(timer);
  }, [currentQuestion]);

  useEffect(() => {
    setShowHint(false);
    setPracticeNeedAnswerNotice(false);
  }, [currentIndex]);

  if (!currentQuestion) {
    return (
      <div className="rounded-3xl border border-[#E5D5BE] bg-white p-8 text-center">
        <p className="text-base font-bold text-[#243247]">Chưa có câu hỏi trong mục này.</p>
      </div>
    );
  }

  const buildResponses = (): QuestionResponse[] =>
    questions.map((q) =>
      gradeSingleQuestion(q, answers[q.id] ?? '', timeMap[q.id] ?? 15)
    );

  const answeredCount = questions.filter((q) => (answers[q.id] ?? '').trim().length > 0).length;
  const blankCount = questions.length - answeredCount;
  const progressPercent = Math.round(((currentIndex + 1) / questions.length) * 100);
  const currentValue = answers[currentQuestion.id] ?? '';
  const currentNode = KNOWLEDGE_MAP_BY_ID[currentQuestion.knowledgeId];

  const practiceEvaluated =
    phase === 'practice' && checkedPracticeIds[currentQuestion.id]
      ? gradeSingleQuestion(currentQuestion, currentValue, timeMap[currentQuestion.id] ?? 15)
      : null;

  const handleSave = async () => {
    if (!onSaveDraft || savingDraft) return;
    setSavingDraft(true);
    setSavedNotice(null);
    try {
      const responses = buildResponses();
      await onSaveDraft(responses);
      setSavedNotice('Đã lưu bài làm của em lên máy chủ!');
      setTimeout(() => setSavedNotice(null), 2500);
    } catch {
      // Lỗi chi tiết đã được hiển thị ở thông báo phía trên
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      {/* Header tiến độ */}
      <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-mono text-xs font-bold text-[#0066B3]">
              {phase === 'diagnostic'
                ? 'Đánh giá chẩn đoán · Không lộ đáp án trước khi nộp'
                : phase === 'practice'
                  ? 'Góc luyện tập · Có gợi ý được giáo viên duyệt'
                  : 'Đánh giá lại · Câu hỏi tương đương'}
            </p>
            <h3 className="mt-1 text-xl font-extrabold text-[#243247]">{title}</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onSaveDraft && (
              <button
                type="button"
                disabled={savingDraft}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#E5D5BE] bg-[#FFF5E6] px-3.5 py-2 text-xs font-bold text-[#65432F] hover:bg-[#FFEAD0] disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" />
                {savingDraft ? 'Đang lưu...' : 'Lưu bài'}
              </button>
            )}
            <button
              type="button"
              onClick={() => setConfirmSubmitOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0066B3] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#004E8A]"
            >
              <Send className="h-3.5 w-3.5" />
              Kiểm tra & Nộp bài
            </button>
            {onCancel && (
              <button
                type="button"
                onClick={onCancel}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Quay lại
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-[#5B677A]">
            <span>
              Câu {currentIndex + 1} / {questions.length} · Mã kiến thức:{' '}
              <span className="font-mono font-bold text-[#243247]">{currentQuestion.knowledgeId}</span>
            </span>
            <span className="tabular-nums">
              Đã trả lời {answeredCount}/{questions.length} câu
            </span>
          </div>
          <div className="h-3 w-full overflow-hidden rounded-full bg-[#FFF5E6]">
            <div
              className="h-full rounded-full bg-[#F37021] transition-all duration-200"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </div>

        {savedNotice && (
          <div className="mt-3 rounded-xl bg-[#E9F6E2] px-3.5 py-2 text-xs font-bold text-[#255C18]">
            {savedNotice}
          </div>
        )}
      </div>

      {/* Thẻ từng câu hỏi chữ lớn, thân thiện với trẻ 10-11 tuổi */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-12">
        <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm md:col-span-8">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#5B677A]">
            <span className="font-mono font-bold text-[#0066B3]">{currentNode.shortTitle}</span>
            <span aria-hidden="true">·</span>
            <span>
              Dạng:{' '}
              {currentQuestion.type === 'mcq'
                ? 'Trắc nghiệm'
                : currentQuestion.type === 'true_false'
                  ? 'Đúng / Sai'
                  : currentQuestion.type === 'fill_blank'
                    ? 'Điền đáp án'
                    : currentQuestion.type === 'word_problem'
                      ? 'Bài toán có lời văn'
                      : currentQuestion.type === 'matching'
                        ? 'Ghép nối'
                        : currentQuestion.type === 'ordering'
                          ? 'Sắp xếp'
                          : 'Tự luận ngắn'}
            </span>
          </div>

          <p className="mt-3 text-xl font-bold leading-relaxed text-[#243247]">
            {currentQuestion.prompt}
          </p>

          {/* Vùng chọn / nhập đáp án */}
          <div className="mt-5 space-y-3">
            {(currentQuestion.type === 'mcq' || currentQuestion.type === 'true_false') &&
              currentQuestion.options?.map((opt, idx) => {
                const isSelected = currentValue === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() =>
                      setAnswers((prev) => ({ ...prev, [currentQuestion.id]: opt }))
                    }
                    className={`flex w-full items-center gap-3.5 rounded-2xl border-2 px-4 py-3.5 text-left text-base font-bold transition-colors ${
                      isSelected
                        ? 'border-[#F37021] bg-[#FFF5E6] text-[#243247]'
                        : 'border-[#E2E8F0] bg-[#FFFCF7] text-[#243247] hover:border-[#F37021]/60'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl font-mono text-sm font-extrabold ${
                        isSelected
                          ? 'bg-[#F37021] text-white'
                          : 'bg-[#EEF2F6] text-[#475569]'
                      }`}
                    >
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>{opt}</span>
                  </button>
                );
              })}

            {(currentQuestion.type === 'fill_blank' || currentQuestion.type === 'word_problem') && (
              <div className="space-y-2">
                <label className="block text-sm font-bold text-[#65432F]">
                  Nhập đáp án của em (có thể dùng dấu phẩy <code>,</code> hoặc dấu chấm{' '}
                  <code>.</code>):
                </label>
                <input
                  type="text"
                  value={currentValue}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: e.target.value }))
                  }
                  placeholder="Ví dụ: 3,45 hoặc 3.45"
                  className="w-full rounded-2xl border-2 border-[#E5D5BE] bg-[#FFFCF7] px-4 py-3.5 font-mono text-lg font-bold text-[#243247] focus:border-[#F37021] focus:outline-none"
                />
              </div>
            )}

            {(currentQuestion.type === 'matching' || currentQuestion.type === 'ordering') && (
              <div className="space-y-2">
                <label className="block text-sm font-bold text-[#65432F]">
                  {currentQuestion.type === 'matching'
                    ? 'Nhập cặp ghép nối theo mẫu (VD: A=>1 | B=>2):'
                    : 'Nhập thứ tự sắp xếp cách nhau bởi dấu < hoặc ; (VD: 3,05 < 3,2 < 3,4):'}
                </label>
                <input
                  type="text"
                  value={currentValue}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: e.target.value }))
                  }
                  placeholder={
                    currentQuestion.type === 'matching' ? 'A=>1 | B=>2' : '3,05 < 3,2 < 3,4'
                  }
                  className="w-full rounded-2xl border-2 border-[#E5D5BE] bg-[#FFFCF7] px-4 py-3.5 font-mono text-base font-bold text-[#243247] focus:border-[#F37021] focus:outline-none"
                />
              </div>
            )}

            {currentQuestion.type === 'short_essay' && (
              <div className="space-y-2">
                <label className="block text-sm font-bold text-[#65432F]">
                  Viết câu lời giải, phép tính và đáp số (giáo viên sẽ xem và xác nhận):
                </label>
                <textarea
                  rows={4}
                  value={currentValue}
                  onChange={(e) =>
                    setAnswers((prev) => ({ ...prev, [currentQuestion.id]: e.target.value }))
                  }
                  placeholder="Ví dụ: Số túi gạo chia được là: 12,5 : 2,5 = 5 (túi)..."
                  className="w-full rounded-2xl border-2 border-[#E5D5BE] bg-[#FFFCF7] px-4 py-3 text-base text-[#243247] focus:border-[#F37021] focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* Gợi ý & Lời giải CHỈ mở trong chế độ luyện tập (không bao giờ mở trong chẩn đoán!) */}
          {phase === 'practice' && (
            <div className="mt-5 space-y-3 border-t border-[#F0E4D2] pt-4">
              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowHint((v) => !v)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#D99B00] bg-[#FFF5D6] px-3.5 py-2 text-xs font-bold text-[#734F00] hover:bg-[#FFECAA]"
                >
                  <Lightbulb className="h-4 w-4" />
                  {showHint ? 'Ẩn gợi ý của Loopi' : 'Xem gợi ý đã duyệt'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!currentValue.trim()) {
                      setPracticeNeedAnswerNotice(true);
                      return;
                    }
                    setPracticeNeedAnswerNotice(false);
                    setCheckedPracticeIds((prev) => ({
                      ...prev,
                      [currentQuestion.id]: true,
                    }));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#0066B3] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#00508E]"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Kiểm tra bài làm
                </button>
              </div>

              {practiceNeedAnswerNotice && (
                <div className="rounded-2xl border border-[#F5D782] bg-[#FFF9E6] p-3 text-xs font-bold text-[#734F00]">
                  Em hãy chọn hoặc nhập đáp án của mình trước khi bấm "Kiểm tra bài làm" nhé!
                </div>
              )}

              {showHint && (
                <div className="rounded-2xl border border-[#F5D782] bg-[#FFF9E6] p-4 text-sm text-[#65432F]">
                  <p className="font-bold">Gợi ý của Loopi (đã được giáo viên duyệt):</p>
                  <p className="mt-1">{currentQuestion.teacherApprovedHint}</p>
                </div>
              )}

              {practiceEvaluated && (
                <div
                  className={`rounded-2xl border p-4 text-sm ${
                    practiceEvaluated.needsTeacherReview
                      ? 'border-[#0066B3] bg-[#E5F4FD] text-[#004A82]'
                      : practiceEvaluated.isCorrect
                        ? 'border-[#5CA347] bg-[#E9F6E2] text-[#255C18]'
                        : 'border-[#E85D04] bg-[#FFF0E5] text-[#8C3300]'
                  }`}
                >
                  <p className="font-extrabold">
                    {practiceEvaluated.needsTeacherReview
                      ? 'Câu tự luận đã ghi nhận để cô giáo đọc và xác nhận!'
                      : practiceEvaluated.isCorrect
                        ? 'Tuyệt vời! Em làm đúng câu này rồi.'
                        : 'Chưa đúng rồi, mình cùng xem hướng dẫn từng bước nhé!'}
                  </p>
                  <p className="mt-1.5">
                    <strong>Đáp án tham khảo:</strong> {currentQuestion.correctAnswer}
                  </p>
                  <p className="mt-1">{currentQuestion.solution}</p>
                </div>
              )}
            </div>
          )}

          {/* Điều hướng câu hỏi tối ưu cho điện thoại & máy tính bảng */}
          <div className="mt-6 space-y-4 border-t border-[#F0E4D2] pt-4">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={currentIndex === 0}
                onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl border border-[#E5D5BE] bg-white px-4 py-3 text-sm font-bold text-[#243247] disabled:opacity-40 sm:flex-none"
              >
                <ArrowLeft className="h-4 w-4" />
                Câu trước
              </button>

              {currentIndex < questions.length - 1 ? (
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIndex((i) => Math.min(questions.length - 1, i + 1))
                  }
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#F37021] px-5 py-3 text-sm font-bold text-white hover:bg-[#E85D04] sm:flex-none"
                >
                  Câu tiếp theo
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmSubmitOpen(true)}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-2xl bg-[#0066B3] px-5 py-3 text-sm font-bold text-white hover:bg-[#004E8A] sm:flex-none"
                >
                  <Send className="h-4 w-4" />
                  Nộp bài
                </button>
              )}
            </div>

            <div className="flex flex-wrap justify-center gap-1.5 sm:justify-start">
              {questions.map((q, idx) => {
                const hasAns = (answers[q.id] ?? '').trim().length > 0;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => setCurrentIndex(idx)}
                    aria-label={`Chuyển đến câu ${idx + 1}`}
                    className={`h-9 w-9 rounded-xl font-mono text-xs font-bold transition-colors ${
                      idx === currentIndex
                        ? 'bg-[#243247] text-white'
                        : hasAns
                          ? 'bg-[#B9DDA8] text-[#255C18]'
                          : 'bg-[#FFF5E6] text-[#65432F]'
                    }`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Cột Loopi đồng hành */}
        <div className="space-y-4 md:col-span-4">
          <div className="rounded-3xl border border-[#E5D5BE] bg-[#FFF5E6] p-5">
            <MascotImage
              scene={phase === 'practice' ? 'docsach' : 'lambai'}
              persona={persona}
              customMascots={customMascots}
              className="mx-auto aspect-square w-44 border-2 border-[#E5D5BE]"
            />
            <div className="mt-3 text-center">
              <p className="text-sm font-extrabold text-[#65432F]">
                Loopi đang cổ vũ em!
              </p>
              <p className="mt-1 text-xs leading-relaxed text-[#65432F]/90">
                {phase === 'diagnostic'
                  ? 'Bài này giúp tìm đúng phần kiến thức mình cần ôn lại. Nếu chưa chắc câu nào, em cứ làm hết sức hoặc bỏ qua để Loopi ghi nhận đúng nhé!'
                  : 'Em có thể xem gợi ý đã duyệt của cô giáo trước khi kiểm tra bài làm.'}
              </p>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E5D5BE] bg-white p-4 text-xs text-[#5B677A]">
            <p className="flex items-center gap-1.5 font-bold text-[#243247]">
              <BookOpen className="h-4 w-4 text-[#F37021]" />
              Mạch kiến thức câu này
            </p>
            <p className="mt-1 font-bold text-[#0066B3]">
              {currentNode.id}: {currentNode.title}
            </p>
            <p className="mt-1 leading-relaxed">{currentNode.curriculumRequirement}</p>
          </div>
        </div>
      </div>

      {/* Modal kiểm tra lại đáp án & xác nhận nộp bài (không lộ đáp án đúng) */}
      {confirmSubmitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#243247]/45 p-4">
          <div className="w-full max-w-lg rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-xl">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFF5E6] text-[#F37021]">
                <HelpCircle className="h-6 w-6" />
              </div>
              <div>
                <h4 className="text-lg font-extrabold text-[#243247]">
                  Kiểm tra lại & Xác nhận nộp bài
                </h4>
                <p className="text-xs text-[#5B677A]">
                  Em đã trả lời {answeredCount}/{questions.length} câu. Chạm vào một câu để sửa nếu cần.
                </p>
              </div>
            </div>

            <div className="mt-4 max-h-56 space-y-1.5 overflow-y-auto rounded-2xl border border-[#F0E4D2] bg-[#FFFCF7] p-3 text-xs">
              {questions.map((q, idx) => {
                const ans = (answers[q.id] ?? '').trim();
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => {
                      setCurrentIndex(idx);
                      setConfirmSubmitOpen(false);
                    }}
                    className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left hover:bg-[#FFF5E6]"
                  >
                    <span className="font-mono font-bold text-[#0066B3]">
                      Câu {idx + 1} ({q.knowledgeId})
                    </span>
                    <span
                      className={`truncate font-semibold ${
                        ans ? 'text-[#255C18]' : 'text-[#B45309]'
                      }`}
                    >
                      {ans || 'Chưa trả lời'}
                    </span>
                  </button>
                );
              })}
            </div>

            {blankCount > 0 && (
              <div className="mt-3 rounded-2xl border border-[#F5D782] bg-[#FFF9E6] p-3 text-xs font-semibold text-[#734F00]">
                Vẫn còn {blankCount} câu đang bỏ trống. Trong bài chẩn đoán, câu bỏ trống sẽ được
                ghi nhận riêng là "Chưa trả lời" (khác với trả lời sai).
              </div>
            )}

            <div className="mt-5 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmSubmitOpen(false)}
                className="rounded-2xl border border-[#CBD5E1] px-4 py-2.5 text-sm font-bold text-[#475569] hover:bg-[#F8FAFC]"
              >
                Quay lại sửa
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmSubmitOpen(false);
                  onSubmit(buildResponses());
                }}
                className="rounded-2xl bg-[#F37021] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#E85D04]"
              >
                Xác nhận nộp bài
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

import {
  AIAnalysisBundle,
  AIAuditLog,
  Classroom,
  DiagnosticAssessment,
  DisruptionRecord,
  LearningLoopPlan,
  LearningMaterial,
  LearnLoopStore,
  ParentLink,
  QuestionResponse,
  Survey,
} from '../types/learnloop';
import {
  ALL_KNOWLEDGE_IDS,
  DECIMAL_KNOWLEDGE_NODES,
  INITIAL_QUESTION_BANK,
  KNOWLEDGE_MAP_BY_ID,
} from './decimalCurriculum';
import { computeKnowledgeBreakdown } from '../services/gradingService';

export const OFFICIAL_BADGES = [
  'Nhà thám hiểm tri thức',
  'Chiến binh kiên trì',
  'Bậc thầy số thập phân',
  'Người chinh phục thử thách',
  'Mảnh ghép hoàn hảo',
  'Bắt nhịp thành công',
] as const;

const diagnosticQuestionIds = INITIAL_QUESTION_BANK.filter(
  (q) => q.phase === 'diagnostic'
).map((q) => q.id);

const minhAnhResponses: QuestionResponse[] = [
  { questionId: 'Q-TP01-D1', knowledgeId: 'TP-01', studentAnswer: '25,04', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 18 },
  { questionId: 'Q-TP01-D2', knowledgeId: 'TP-01', studentAnswer: '7,09', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 25 },
  { questionId: 'Q-TP02-D1', knowledgeId: 'TP-02', studentAnswer: 'Hàng phần mười', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 22 },
  { questionId: 'Q-TP02-D2', knowledgeId: 'TP-02', studentAnswer: 'Sai', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 19 },
  { questionId: 'Q-TP03-D1', knowledgeId: 'TP-03', studentAnswer: '3,4 < 3,15', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 21 },
  { questionId: 'Q-TP03-D2', knowledgeId: 'TP-03', studentAnswer: '5,099', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 28 },
  { questionId: 'Q-TP04-D1', knowledgeId: 'TP-04', studentAnswer: '5,75', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 24 },
  { questionId: 'Q-TP04-D2', knowledgeId: 'TP-04', studentAnswer: '17,45', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 29 },
  { questionId: 'Q-TP05-D1', knowledgeId: 'TP-05', studentAnswer: '5,25', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 30 },
  { questionId: 'Q-TP05-D2', knowledgeId: 'TP-05', studentAnswer: '6,55', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 26 },
  { questionId: 'Q-TP06-D1', knowledgeId: 'TP-06', studentAnswer: '1', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 32 },
  { questionId: 'Q-TP06-D2', knowledgeId: 'TP-06', studentAnswer: '35', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 16 },
  { questionId: 'Q-TP07-D1', knowledgeId: 'TP-07', studentAnswer: '7', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 35 },
  { questionId: 'Q-TP07-D2', knowledgeId: 'TP-07', studentAnswer: '42', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 27 },
  { questionId: 'Q-TP08-D1', knowledgeId: 'TP-08', studentAnswer: '1,8', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 40 },
  { questionId: 'Q-TP08-D2', knowledgeId: 'TP-08', studentAnswer: '12 m', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 33 },
];

const giaBaoResponses: QuestionResponse[] = [
  { questionId: 'Q-TP01-D1', knowledgeId: 'TP-01', studentAnswer: '25,04', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 16 },
  { questionId: 'Q-TP01-D2', knowledgeId: 'TP-01', studentAnswer: '7,09', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 20 },
  { questionId: 'Q-TP02-D1', knowledgeId: 'TP-02', studentAnswer: 'Hàng phần trăm', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 17 },
  { questionId: 'Q-TP02-D2', knowledgeId: 'TP-02', studentAnswer: 'Đúng', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 15 },
  { questionId: 'Q-TP03-D1', knowledgeId: 'TP-03', studentAnswer: '3,4 > 3,15', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 19 },
  { questionId: 'Q-TP03-D2', knowledgeId: 'TP-03', studentAnswer: '5,7', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 22 },
  { questionId: 'Q-TP04-D1', knowledgeId: 'TP-04', studentAnswer: '5,75', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 21 },
  { questionId: 'Q-TP04-D2', knowledgeId: 'TP-04', studentAnswer: '17,45', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 25 },
  { questionId: 'Q-TP05-D1', knowledgeId: 'TP-05', studentAnswer: '5,25', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 28 },
  { questionId: 'Q-TP05-D2', knowledgeId: 'TP-05', studentAnswer: '7,45', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 27 },
  { questionId: 'Q-TP06-D1', knowledgeId: 'TP-06', studentAnswer: '1', isBlank: false, isCorrect: true, needsTeacherReview: false, timeSpentSec: 30 },
  { questionId: 'Q-TP06-D2', knowledgeId: 'TP-06', studentAnswer: '3,5', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 24 },
  { questionId: 'Q-TP07-D1', knowledgeId: 'TP-07', studentAnswer: '0,7', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 36 },
  { questionId: 'Q-TP07-D2', knowledgeId: 'TP-07', studentAnswer: '42', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 31 },
  { questionId: 'Q-TP08-D1', knowledgeId: 'TP-08', studentAnswer: '18', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 45 },
  { questionId: 'Q-TP08-D2', knowledgeId: 'TP-08', studentAnswer: '12 m', isBlank: false, isCorrect: false, needsTeacherReview: false, timeSpentSec: 38 },
];

export function createDemoSeed(): LearnLoopStore {
  const minhAnhBreakdown = computeKnowledgeBreakdown(minhAnhResponses, ALL_KNOWLEDGE_IDS);
  const giaBaoBreakdown = computeKnowledgeBreakdown(giaBaoResponses, ALL_KNOWLEDGE_IDS);

  const primaryClass: Classroom = {
    id: 'CLS-5A3',
    name: '5A3',
    grade: 'Lớp 5',
    school: 'Trường Tiểu học, THCS & THPT FPT Bắc Giang',
    academicYear: '2026–2027',
    teacherId: 'TCH-5A3-01',
    teacherName: 'Nguyễn Thảo Linh',
    assignedSubjects: ['Toán', 'Tiếng Việt', 'Khoa học', 'Lịch sử và Địa lí'],
  };

  const parentLinks: ParentLink[] = [
    {
      id: 'PL-01',
      parentId: 'PAR-01',
      parentName: 'Phụ huynh em Văn Gia Khang',
      studentId: 'STU-5A3-01',
      relationship: 'Mẹ học sinh',
      verified: true,
    },
    {
      id: 'PL-02',
      parentId: 'PAR-02',
      parentName: 'Phụ huynh em Ngụy Mai Nhi',
      studentId: 'STU-5A3-02',
      relationship: 'Bố học sinh',
      verified: true,
    },
    {
      id: 'PL-03',
      parentId: 'PAR-03',
      parentName: 'Phụ huynh em Nguyễn Tuấn Long',
      studentId: 'STU-5A3-03',
      relationship: 'Mẹ học sinh',
      verified: true,
    },
  ];

  const materials: LearningMaterial[] = DECIMAL_KNOWLEDGE_NODES.map((node) => ({
    id: `MAT-${node.id}`,
    knowledgeId: node.id,
    subject: 'Toán',
    title: node.materialTitle,
    format: 'văn_bản',
    contentText: `${node.summary}\n\n${node.workedExample}`,
    approvalStatus: 'approved',
    createdAt: '2026-11-15T08:00:00Z',
    isDemoData: true,
  }));

  const disruptions: DisruptionRecord[] = [
    {
      id: 'DIS-5A3-01',
      studentId: 'STU-5A3-01',
      classId: 'CLS-5A3',
      startDate: '2026-11-16',
      endDate: '2026-11-21',
      sessionsMissed: 5,
      subject: 'Toán',
      topic: 'Số thập phân',
      lessonTitle: 'Hàng của số thập phân & So sánh hai số thập phân',
      knowledgeIds: ALL_KNOWLEDGE_IDS,
      curriculumRequirement:
        'Phân biệt giá trị hàng phần mười, phần trăm, phần nghìn và so sánh đúng hai số thập phân khác độ dài.',
      materialsNote: 'Thẻ minh họa ngôi nhà thập phân TP-02, TP-03',
      teacherNote: 'Học sinh quay lại lớp sau đợt nghỉ thi đấu thể thao cấp tỉnh.',
      disruptionType: 'nghỉ_học',
      createdAt: '2026-11-22T08:00:00Z',
    },
    {
      id: 'DIS-5A3-02',
      studentId: 'STU-5A3-02',
      classId: 'CLS-5A3',
      startDate: '2026-11-23',
      endDate: '2026-11-28',
      sessionsMissed: 5,
      subject: 'Toán',
      topic: 'Số thập phân',
      lessonTitle: 'Phép chia số thập phân & Giải toán lời văn',
      knowledgeIds: ALL_KNOWLEDGE_IDS,
      curriculumRequirement:
        'Thực hiện đúng quy tắc dịch dấu phẩy khi chia số thập phân và giải toán có lời văn.',
      materialsNote: 'Phiếu hướng dẫn dịch dấu phẩy TP-07, TP-08',
      teacherNote: 'Nghỉ gia đình đi công tác xa 1 tuần, cần rà soát phần phép chia.',
      disruptionType: 'gián_đoạn_khác',
      createdAt: '2026-11-29T08:00:00Z',
    },
    {
      id: 'DIS-5A3-03',
      studentId: 'STU-5A3-03',
      classId: 'CLS-5A3',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      sessionsMissed: 4,
      subject: 'Toán',
      topic: 'Số thập phân',
      lessonTitle: 'Tổng ôn Số thập phân sau kỳ nghỉ ngắn',
      knowledgeIds: ALL_KNOWLEDGE_IDS,
      curriculumRequirement: 'Rà soát toàn bộ 8 mạch kiến thức số thập phân lớp 5.',
      materialsNote: 'Bộ học liệu 8 trạm số thập phân',
      teacherNote: 'Mới quay lại lớp, đã giao bài chẩn đoán để kiểm tra đầu vào.',
      disruptionType: 'kỳ_nghỉ',
      createdAt: '2026-12-06T07:30:00Z',
    },
  ];

  const assessments: DiagnosticAssessment[] = [
    {
      id: 'ASM-5A3-01',
      studentId: 'STU-5A3-01',
      disruptionId: 'DIS-5A3-01',
      title: 'Bài chẩn đoán Số thập phân (Sau gián đoạn · Hồ sơ A)',
      knowledgeIds: ALL_KNOWLEDGE_IDS,
      questionIds: diagnosticQuestionIds,
      status: 'submitted',
      responses: minhAnhResponses,
      knowledgeBreakdown: minhAnhBreakdown,
      totalCorrect: 10,
      totalQuestions: 16,
      startedAt: '2026-11-22T09:00:00Z',
      submittedAt: '2026-11-22T09:14:00Z',
      isDemoData: true,
    },
    {
      id: 'ASM-5A3-02',
      studentId: 'STU-5A3-02',
      disruptionId: 'DIS-5A3-02',
      title: 'Bài chẩn đoán Số thập phân (Sau gián đoạn · Hồ sơ B)',
      knowledgeIds: ALL_KNOWLEDGE_IDS,
      questionIds: diagnosticQuestionIds,
      status: 'submitted',
      responses: giaBaoResponses,
      knowledgeBreakdown: giaBaoBreakdown,
      totalCorrect: 10,
      totalQuestions: 16,
      startedAt: '2026-11-29T09:00:00Z',
      submittedAt: '2026-11-29T09:15:00Z',
      isDemoData: true,
    },
    {
      id: 'ASM-5A3-03',
      studentId: 'STU-5A3-03',
      disruptionId: 'DIS-5A3-03',
      title: 'Bài chẩn đoán Số thập phân sau kỳ nghỉ',
      knowledgeIds: ALL_KNOWLEDGE_IDS,
      questionIds: diagnosticQuestionIds,
      status: 'assigned',
      responses: [],
      knowledgeBreakdown: computeKnowledgeBreakdown([], ALL_KNOWLEDGE_IDS),
      totalCorrect: 0,
      totalQuestions: 16,
      isDemoData: true,
    },
  ];

  const analyses: AIAnalysisBundle[] = [
    {
      id: 'ANA-5A3-01',
      studentId: 'STU-5A3-01',
      anonymousCode: 'HS-5A3-01',
      assessmentId: 'ASM-5A3-01',
      createdAt: '2026-11-22T09:15:10Z',
      source: 'pre_saved_demo',
      model: 'gemini-4-hydrogen (Kết quả AI lưu trước · Dữ liệu minh họa)',
      promptVersion: 'learnloop-v1.2',
      latencyMs: 1180,
      overallSummary:
        'Hồ sơ HS-5A3-01 đạt 10/16 câu. Học sinh tính toán cộng, trừ, nhân khá vững (TP-04, TP-05, TP-06 đạt 2/2) nhưng đang vướng nền tảng ở Cấu tạo hàng (TP-02) dẫn đến nhầm lẫn trực tiếp khi So sánh số thập phân (TP-03: 0/2). Không cần học lại cộng trừ nhân; ưu tiên củng cố TP-02 trước rồi sang TP-03.',
      teacherConfirmed: true,
      isDemoData: true,
      nodeAnalyses: [
        {
          summary: 'Chưa xác định đúng tên hàng phần trăm và chưa nắm tính chất thêm số 0 tận cùng phần thập phân.',
          knowledgeId: 'TP-02',
          evidence: ['Q-TP02-D1 chọn "Hàng phần mười"', 'Q-TP02-D2 cho rằng 6,4 ≠ 6,40'],
          correctCount: 0,
          totalCount: 2,
          observedErrors: ['Đọc ngược thứ tự hàng sau dấu phẩy', 'Hiểu nhầm 6,40 lớn hơn 6,4 vì thấy 40 > 4'],
          possibleMisconceptions: ['Áp dụng quy tắc đếm hàng của số tự nhiên sang phần thập phân'],
          confidenceLevel: 'cao',
          insufficientEvidence: false,
          prerequisiteKnowledge: ['TP-01'],
          priority: 'ưu_tiên_cao',
          recommendedTasks: ['Ôn thẻ Ngôi nhà hàng thập phân', 'Làm 2 bài luyện tập xác định giá trị chữ số'],
          estimatedDuration: '12 phút',
          completionCriteria: 'Đạt tối thiểu 2/2 câu đánh giá lại ở TP-02',
          teacherReviewNotes: 'Giáo viên đã duyệt: giữ ưu tiên số 1 vì TP-02 là tiên quyết của TP-03.',
        },
        {
          summary: 'So sánh phần thập phân theo độ dài số tự nhiên (nghĩ 15 > 4 nên 3,15 > 3,4).',
          knowledgeId: 'TP-03',
          evidence: ['Q-TP03-D1 chọn 3,4 < 3,15', 'Q-TP03-D2 chọn 5,099 là lớn nhất'],
          correctCount: 0,
          totalCount: 2,
          observedErrors: ['Nhầm 3,15 > 3,4', 'Chọn số có nhiều chữ số nhất (5,099) là số lớn nhất'],
          possibleMisconceptions: ['Xem phần sau dấu phẩy như số tự nhiên độc lập (15 > 4, 99 > 7)'],
          confidenceLevel: 'cao',
          insufficientEvidence: false,
          prerequisiteKnowledge: ['TP-01', 'TP-02'],
          priority: 'ưu_tiên_cao',
          recommendedTasks: ['Luyện quy tắc thêm số 0 cân bằng độ dài phần thập phân', 'Hoàn thành 2 bài so sánh'],
          estimatedDuration: '15 phút',
          completionCriteria: 'Đạt tối thiểu 2/2 câu đánh giá lại ở TP-03',
          teacherReviewNotes: 'Giáo viên đã duyệt: học ngay sau khi hoàn tất TP-02.',
        },
        {
          summary: 'Quên đặt dấu phẩy vào thương khi chia số thập phân cho số tự nhiên ở câu Q-TP07-D2.',
          knowledgeId: 'TP-07',
          evidence: ['Q-TP07-D1 đúng (7)', 'Q-TP07-D2 chọn 42 thay vì 4,2'],
          correctCount: 1,
          totalCount: 2,
          observedErrors: ['Chia 12,6 : 3 ra 42 (thiếu dấu phẩy ở thương)'],
          possibleMisconceptions: ['Chưa tạo thói quen đặt dấu phẩy ngay sau khi chia hết phần nguyên'],
          confidenceLevel: 'trung_bình',
          insufficientEvidence: false,
          prerequisiteKnowledge: ['TP-02', 'TP-05', 'TP-06'],
          priority: 'củng_cố',
          recommendedTasks: ['Ôn lại bước đặt dấu phẩy thương khi chia', 'Làm bài luyện tập chia số thập phân'],
          estimatedDuration: '10 phút',
          completionCriteria: 'Đạt 2/2 câu đánh giá lại ở TP-07',
          teacherReviewNotes: 'Giáo viên bổ sung thêm bước nhắc kiểm tra lại dấu phẩy ở thương.',
        },
      ],
    },
    {
      id: 'ANA-5A3-02',
      studentId: 'STU-5A3-02',
      anonymousCode: 'HS-5A3-02',
      assessmentId: 'ASM-5A3-02',
      createdAt: '2026-11-29T09:16:05Z',
      source: 'pre_saved_demo',
      model: 'gemini-4-hydrogen (Kết quả AI lưu trước · Dữ liệu minh họa)',
      promptVersion: 'learnloop-v1.2',
      latencyMs: 1240,
      overallSummary:
        'Hồ sơ HS-5A3-02 cũng đạt tổng điểm 10/16 như HS-5A3-01, nhưng bức tranh kiến thức hoàn toàn khác: học sinh nắm rất chắc cấu tạo hàng và so sánh (TP-01, TP-02, TP-03 đều 2/2). Điểm cần hỗ trợ tập trung ở Phép chia số thập phân (TP-07: 0/2) và Vận dụng giải toán (TP-08: 0/2). Không cần ôn lại so sánh; đi thẳng vào quy tắc dịch dấu phẩy khi chia.',
      teacherConfirmed: true,
      isDemoData: true,
      nodeAnalyses: [
        {
          summary: 'Gặp lỗi khi dịch chuyển dấu phẩy ở phép chia số thập phân và quên dấu phẩy ở thương.',
          knowledgeId: 'TP-07',
          evidence: ['Q-TP07-D1 trả lời 0,7 thay vì 7', 'Q-TP07-D2 trả lời 42 thay vì 4,2'],
          correctCount: 0,
          totalCount: 2,
          observedErrors: ['Chia 4,2 : 0,6 giữ nguyên dấu phẩy ra 0,7', 'Chia 12,6 : 3 thiếu dấu phẩy ở thương'],
          possibleMisconceptions: ['Chưa dịch dấu phẩy của cả số bị chia và số chia trước khi thực hiện phép chia'],
          confidenceLevel: 'cao',
          insufficientEvidence: false,
          prerequisiteKnowledge: ['TP-02', 'TP-05', 'TP-06'],
          priority: 'ưu_tiên_cao',
          recommendedTasks: ['Xem ví dụ Chìa khóa dịch dấu phẩy', 'Thực hành chuyển phép chia có số chia thập phân'],
          estimatedDuration: '15 phút',
          completionCriteria: 'Đạt tối thiểu 2/2 câu đánh giá lại ở TP-07',
          teacherReviewNotes: 'Giáo viên đã duyệt: ưu tiên số 1 cho Mai Nhi.',
        },
        {
          summary: 'Lúng túng đặt dấu phẩy và chọn phép tính trong bài toán thực tế có số thập phân.',
          knowledgeId: 'TP-08',
          evidence: ['Q-TP08-D1 trả lời 18 thay vì 1,8', 'Q-TP08-D2 trả lời 12 m thay vì 1,2 m'],
          correctCount: 0,
          totalCount: 2,
          observedErrors: ['Sai vị trí dấu phẩy trong kết quả bài toán cân nặng và chia đoạn dây'],
          possibleMisconceptions: ['Chưa ước lượng độ lớn thực tế của đáp số sau khi nhân/chia'],
          confidenceLevel: 'cao',
          insufficientEvidence: false,
          prerequisiteKnowledge: ['TP-06', 'TP-07'],
          priority: 'ưu_tiên_cao',
          recommendedTasks: ['Luyện tập bài toán mua bán và chia đều', 'Thực hành bước ước lượng hợp lý'],
          estimatedDuration: '15 phút',
          completionCriteria: 'Đạt tối thiểu 2/2 câu đánh giá lại ở TP-08',
          teacherReviewNotes: 'Giáo viên đã duyệt: học sau khi hoàn thành TP-07.',
        },
        {
          summary: 'Cần nhắc lại thao tác thêm 0 khi trừ số tự nhiên cho số thập phân.',
          knowledgeId: 'TP-05',
          evidence: ['Q-TP05-D1 đúng', 'Q-TP05-D2 chọn 7,45 thay vì 6,55'],
          correctCount: 1,
          totalCount: 2,
          observedErrors: ['Lấy 10 - 3 = 7 rồi giữ nguyên ,45'],
          possibleMisconceptions: ['Quên viết 10 thành 10,00 khi đặt tính trừ'],
          confidenceLevel: 'trung_bình',
          insufficientEvidence: false,
          prerequisiteKnowledge: ['TP-02', 'TP-04'],
          priority: 'củng_cố',
          recommendedTasks: ['Luyện tập trừ số tự nhiên cho số thập phân'],
          estimatedDuration: '10 phút',
          completionCriteria: 'Đạt 2/2 câu đánh giá lại ở TP-05',
          teacherReviewNotes: 'Củng cố bổ trợ song song.',
        },
      ],
    },
  ];

  const makeStep = (
    order: number,
    knowledgeId: typeof ALL_KNOWLEDGE_IDS[number],
    reason: string,
    beforeCorrect: number,
    beforeTotal: number,
    minutes: number,
    completed = false
  ) => {
    const node = KNOWLEDGE_MAP_BY_ID[knowledgeId];
    const practiceIds = INITIAL_QUESTION_BANK.filter(
      (q) => q.knowledgeId === knowledgeId && q.phase === 'practice'
    ).map((q) => q.id);
    const reassessIds = INITIAL_QUESTION_BANK.filter(
      (q) => q.knowledgeId === knowledgeId && q.phase === 'reassessment'
    ).map((q) => q.id);

    return {
      id: `STEP-${knowledgeId}-${order}`,
      order,
      knowledgeId,
      title: node.title,
      reason,
      prerequisites: node.prerequisites,
      summary: node.summary,
      workedExample: node.workedExample,
      practiceQuestionIds: practiceIds,
      reassessmentQuestionIds: reassessIds,
      teacherApprovedHint:
        INITIAL_QUESTION_BANK.find((q) => q.knowledgeId === knowledgeId && q.phase === 'practice')
          ?.teacherApprovedHint ?? node.materialBody,
      estimatedMinutes: minutes,
      completionCriteria: `Hoàn thành luyện tập và đạt tối thiểu 2/2 câu đánh giá lại tại trạm ${knowledgeId}`,
      minCorrectRequired: 2,
      practiceCompleted: completed,
      practiceCorrect: completed ? 2 : 0,
      practiceTotal: practiceIds.length,
      reassessmentResponses: [],
      reassessmentCorrect: completed ? 2 : undefined,
      reassessmentTotal: completed ? reassessIds.length : undefined,
      beforeCorrect,
      beforeTotal,
    };
  };

  const loops: LearningLoopPlan[] = [
    {
      id: 'LOOP-5A3-01',
      studentId: 'STU-5A3-01',
      disruptionId: 'DIS-5A3-01',
      assessmentId: 'ASM-5A3-01',
      analysisId: 'ANA-5A3-01',
      title: 'Lộ trình củng cố Số thập phân · Văn Gia Khang (Nhóm Cấu tạo hàng & So sánh)',
      status: 'in_progress',
      dueDate: '2026-12-20',
      steps: [
        makeStep(
          1,
          'TP-02',
          'Nhầm tên hàng phần trăm và chưa nắm tính chất thêm chữ số 0 ở cuối phần thập phân (0/2).',
          0,
          2,
          12,
          true
        ),
        makeStep(
          2,
          'TP-03',
          'So sánh phần thập phân như số tự nhiên (3,4 < 3,15) do chưa cân bằng chữ số sau dấu phẩy (0/2).',
          0,
          2,
          15,
          false
        ),
        makeStep(
          3,
          'TP-07',
          'Quên đặt dấu phẩy vào thương khi chia cho số tự nhiên (1/2).',
          1,
          2,
          10,
          false
        ),
      ],
      teacherComment:
        'Cô đã duyệt lộ trình 3 trạm cho Gia Khang. Con làm rất tốt phép cộng trừ nhân rồi, chỉ cần ôn kỹ phần hàng thập phân và so sánh thôi nhé!',
      parentNote:
        'Phụ huynh nhắc con làm bài tập trạm TP-03 khoảng 15 phút buổi tối; không cần làm lại các bài cộng trừ đã vững.',
      cycleNumber: 1,
      updatedAt: '2026-12-10T10:00:00Z',
      isDemoData: true,
      history: [
        { timestamp: '2026-11-22T08:00:00Z', actorRole: 'teacher', action: 'Ghi nhận gián đoạn', detail: 'Nghỉ 5 buổi tuần 11' },
        { timestamp: '2026-11-22T09:14:00Z', actorRole: 'student', action: 'Nộp bài chẩn đoán', detail: 'Đạt 10/16 câu (TP-02: 0/2, TP-03: 0/2)' },
        { timestamp: '2026-11-22T09:15:10Z', actorRole: 'ai', action: 'Phân tích nguyên nhân lỗi', detail: 'Xác định hổng TP-02 kéo theo lỗi TP-03' },
        { timestamp: '2026-11-22T10:05:00Z', actorRole: 'teacher', action: 'Duyệt và giao lộ trình', detail: 'Ưu tiên TP-02 → TP-03 → TP-07' },
        { timestamp: '2026-11-24T19:30:00Z', actorRole: 'student', action: 'Hoàn thành trạm TP-02', detail: 'Đánh giá lại TP-02 đạt 2/2' },
      ],
    },
    {
      id: 'LOOP-5A3-02',
      studentId: 'STU-5A3-02',
      disruptionId: 'DIS-5A3-02',
      assessmentId: 'ASM-5A3-02',
      analysisId: 'ANA-5A3-02',
      title: 'Lộ trình củng cố Số thập phân · Ngụy Mai Nhi (Nhóm Phép chia & Giải toán)',
      status: 'approved',
      dueDate: '2026-12-21',
      steps: [
        makeStep(
          1,
          'TP-07',
          'Chưa dịch dấu phẩy của số bị chia khi chia cho số thập phân và thiếu dấu phẩy ở thương (0/2).',
          0,
          2,
          15,
          false
        ),
        makeStep(
          2,
          'TP-08',
          'Đặt sai vị trí dấu phẩy trong bài toán lời văn liên quan phép nhân và chia (0/2).',
          0,
          2,
          15,
          false
        ),
        makeStep(
          3,
          'TP-05',
          'Quên viết thêm ,00 khi trừ số tự nhiên cho số thập phân (1/2).',
          1,
          2,
          10,
          false
        ),
      ],
      teacherComment:
        'Mai Nhi đọc và so sánh số thập phân rất tốt (2/2). Cô giao lộ trình tập trung vào kỹ năng dịch dấu phẩy khi chia (TP-07) và giải toán (TP-08).',
      parentNote:
        'Phụ huynh đồng hành cùng con kiểm tra bước đặt dấu phẩy ở thương khi giải toán thực tế.',
      cycleNumber: 1,
      updatedAt: '2026-12-10T10:15:00Z',
      isDemoData: true,
      history: [
        { timestamp: '2026-11-29T08:00:00Z', actorRole: 'teacher', action: 'Ghi nhận gián đoạn', detail: 'Nghỉ 5 buổi cuối tháng 11' },
        { timestamp: '2026-11-29T09:15:00Z', actorRole: 'student', action: 'Nộp bài chẩn đoán', detail: 'Đạt 10/16 câu (TP-07: 0/2, TP-08: 0/2)' },
        { timestamp: '2026-11-29T09:16:05Z', actorRole: 'ai', action: 'Phân tích nguyên nhân lỗi', detail: 'Đề xuất bỏ qua phần so sánh đã vững, tập trung TP-07 → TP-08' },
        { timestamp: '2026-11-29T10:30:00Z', actorRole: 'teacher', action: 'Duyệt và giao lộ trình', detail: 'Giao lộ trình 3 trạm cho Mai Nhi' },
      ],
    },
  ];

  const aiLogs: AIAuditLog[] = [
    {
      id: 'LOG-001',
      timestamp: '2026-11-22T09:15:10Z',
      model: 'gemini-4-hydrogen',
      promptVersion: 'learnloop-v1.2',
      task: 'diagnostic_analysis',
      anonymousStudentCode: 'HS-5A3-01',
      status: 'success',
      latencyMs: 1180,
      source: 'pre_saved_demo',
      reviewStatus: 'đã_duyệt',
      summary: 'Kết quả AI lưu trước (Dữ liệu minh họa): HS-5A3-01 đạt 10/16, hổng TP-02 & TP-03.',
      isDemoData: true,
    },
    {
      id: 'LOG-002',
      timestamp: '2026-11-29T09:16:05Z',
      model: 'gemini-4-hydrogen',
      promptVersion: 'learnloop-v1.2',
      task: 'diagnostic_analysis',
      anonymousStudentCode: 'HS-5A3-02',
      status: 'success',
      latencyMs: 1240,
      source: 'pre_saved_demo',
      reviewStatus: 'đã_duyệt',
      summary: 'Kết quả AI lưu trước (Dữ liệu minh họa): HS-5A3-02 đạt 10/16, hổng TP-07 & TP-08.',
      isDemoData: true,
    },
  ];

  // Mẫu biểu mẫu khảo sát rỗng phản hồi (không tạo kết quả giả!)
  const surveys: Survey[] = [
    {
      id: 'SRV-POST-5A3',
      title: 'Khảo sát trải nghiệm LearnLoop sau củng cố Số thập phân (Lớp 5A3)',
      category: 'sau_trải_nghiệm',
      targetAudience: 'học_sinh',
      allowAnonymous: true,
      status: 'đang_mở',
      startDate: '2026-12-10',
      endDate: '2026-12-30',
      createdAt: '2026-12-10T08:00:00Z',
      isDemoData: true,
      questions: [
        {
          id: 'SQ-1',
          type: 'scale',
          prompt: 'Mức độ dễ sử dụng của Bản đồ Tri thức và bài tập trên LearnLoop (1 = Khó dùng, 5 = Rất dễ dùng)?',
          required: true,
        },
        {
          id: 'SQ-2',
          type: 'single',
          prompt: 'Em có cảm thấy bớt áp lực hơn khi chỉ học lại những trạm còn thiếu thay vì làm lại cả chương?',
          options: ['Giảm áp lực rõ rệt', 'Có giảm nhẹ', 'Bình thường', 'Chưa rõ'],
          required: true,
        },
        {
          id: 'SQ-3',
          type: 'multiple',
          prompt: 'Phần nào giúp em tự tin bắt nhịp bài học nhanh nhất?',
          options: ['Bản đồ 8 trạm', 'Gợi ý của Loopi', 'Ví dụ từng bước', 'Bài đánh giá lại'],
          required: false,
        },
        {
          id: 'SQ-4',
          type: 'open',
          prompt: 'Em muốn góp ý thêm điều gì để LearnLoop hỗ trợ tốt hơn?',
          required: false,
        },
      ],
    },
  ];

  return {
    mode: 'demo',
    activeRole: 'student',
    activeStudentId: 'STU-5A3-01',
    activeParentId: 'PAR-01',
    classroom: primaryClass,
    classrooms: [primaryClass],
    students: [
      {
        id: 'STU-5A3-01',
        anonymousCode: 'HS-5A3-01',
        fullName: 'Văn Gia Khang (Minh họa A)',
        classId: 'CLS-5A3',
        className: '5A3',
        loopiPersona: 'minh_nam',
        stars: 24,
        puzzlePieces: 5,
        badges: ['Nhà thám hiểm tri thức', 'Chiến binh kiên trì', 'Mảnh ghép hoàn hảo'],
        isDemoData: true,
      },
      {
        id: 'STU-5A3-02',
        anonymousCode: 'HS-5A3-02',
        fullName: 'Ngụy Mai Nhi (Minh họa B)',
        classId: 'CLS-5A3',
        className: '5A3',
        loopiPersona: 'an_nu',
        stars: 18,
        puzzlePieces: 4,
        badges: ['Nhà thám hiểm tri thức', 'Người chinh phục thử thách'],
        isDemoData: true,
      },
      {
        id: 'STU-5A3-03',
        anonymousCode: 'HS-5A3-03',
        fullName: 'Nguyễn Tuấn Long (Minh họa C)',
        classId: 'CLS-5A3',
        className: '5A3',
        loopiPersona: 'minh_nam',
        stars: 8,
        puzzlePieces: 2,
        badges: ['Nhà thám hiểm tri thức'],
        isDemoData: true,
      },
    ],
    parentLinks,
    disruptions,
    materials,
    questions: INITIAL_QUESTION_BANK,
    assessments,
    analyses,
    loops,
    aiLogs,
    surveys,
    surveyResponses: [], // Không tạo kết quả khảo sát giả!
    evidencePhotos: [], // Không tạo ảnh thực nghiệm giả!
    timeRecords: [], // Không tự tính tiết kiệm khi chưa có dữ liệu đo thực tế!
    auditLogs: [
      {
        id: 'AUD-001',
        timestamp: '2026-12-10T08:00:00Z',
        actorRole: 'teacher',
        actorId: 'TCH-5A3-01',
        action: 'Khởi tạo không gian minh họa lớp 5A3',
        targetId: 'CLS-5A3',
        allowed: true,
        detail: 'Chế độ Demo tách biệt trên localStorage, dữ liệu thật đang khóa an toàn.',
      },
    ],
    customMascots: {},
    soundEnabled: false,
    reducedMotion: false,
  };
}

export { DECIMAL_KNOWLEDGE_NODES };

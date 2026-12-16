import assert from 'node:assert/strict';
import { createDemoSeed } from '../src/data/demoSeed';
import { ALL_KNOWLEDGE_IDS, INITIAL_QUESTION_BANK } from '../src/data/decimalCurriculum';
import { computeKnowledgeBreakdown, gradeSingleQuestion } from '../src/services/gradingService';
import {
  assertRoleMutationAllowed,
  buildSessionContext,
  canAccessStudentRecord,
} from '../src/services/rbacGuard';
import { LIVE_SUPPLEMENTAL_PRACTICE_BANK } from '../src/data/livePracticeBank';

function runTests() {
  console.log('--- Bắt đầu kiểm thử nghiệp vụ & kỹ thuật LearnLoop ---');
  const seed = createDemoSeed();

  // 1. Kiểm tra 8 mã kiến thức đủ 3 pha (diagnostic, practice, reassessment) và không trùng câu đánh giá lại
  for (const kId of ALL_KNOWLEDGE_IDS) {
    const diag = INITIAL_QUESTION_BANK.filter((q) => q.knowledgeId === kId && q.phase === 'diagnostic');
    const prac = INITIAL_QUESTION_BANK.filter((q) => q.knowledgeId === kId && q.phase === 'practice');
    const reas = INITIAL_QUESTION_BANK.filter((q) => q.knowledgeId === kId && q.phase === 'reassessment');

    assert.ok(diag.length >= 2, `${kId} phải có >= 2 câu chẩn đoán`);
    assert.ok(prac.length >= 2, `${kId} phải có >= 2 câu luyện tập`);
    assert.ok(reas.length >= 2, `${kId} phải có >= 2 câu đánh giá lại`);

    const diagPrompts = new Set(diag.map((q) => q.prompt));
    for (const rq of reas) {
      assert.ok(!diagPrompts.has(rq.prompt), `${kId} câu đánh giá lại không được trùng câu chẩn đoán`);
    }
  }
  console.log('1. OK: 8 mã kiến thức có đủ 48 câu hỏi, câu đánh giá lại khác câu chẩn đoán.');

  // 2. Kiểm tra chấm quy tắc (dấu phẩy/chấm, bỏ trống, tự luận, insufficientEvidence)
  const qDecimal = INITIAL_QUESTION_BANK.find((q) => q.id === 'Q-TP01-D2')!;
  assert.equal(gradeSingleQuestion(qDecimal, '7,09', 10).isCorrect, true);
  assert.equal(gradeSingleQuestion(qDecimal, '7.09', 10).isCorrect, true);
  assert.equal(gradeSingleQuestion(qDecimal, '   ', 10).isBlank, true);
  assert.equal(gradeSingleQuestion(qDecimal, '7,9', 10).isCorrect, false);

  const qEssay = INITIAL_QUESTION_BANK.find((q) => q.id === 'Q-TP08-P2')!;
  const essayGraded = gradeSingleQuestion(qEssay, 'Số túi là 5 túi', 30);
  assert.equal(essayGraded.needsTeacherReview, true);
  assert.equal(essayGraded.isCorrect, null);

  // Không kết luận làm chủ chỉ từ 1 câu đúng
  const singleBreakdown = computeKnowledgeBreakdown(
    [gradeSingleQuestion(qDecimal, '7,09', 10)],
    ['TP-01']
  );
  assert.equal(singleBreakdown[0].insufficientEvidence, true);
  assert.equal(singleBreakdown[0].masteryStatus, 'insufficient_data');
  console.log('2. OK: Chấm quy tắc dấu phẩy/chấm, phân biệt bỏ trống/sai, chặn kết luận từ 1 câu.');

  // 3. Kiểm tra 2 hồ sơ cùng tổng điểm (10/16) nhưng khác lỗi sai & khác lộ trình
  const asmA = seed.assessments.find((a) => a.studentId === 'STU-5A3-01')!;
  const asmB = seed.assessments.find((a) => a.studentId === 'STU-5A3-02')!;
  assert.equal(asmA.totalCorrect, 10);
  assert.equal(asmB.totalCorrect, 10);

  const loopA = seed.loops.find((l) => l.studentId === 'STU-5A3-01')!;
  const loopB = seed.loops.find((l) => l.studentId === 'STU-5A3-02')!;
  assert.deepEqual(
    loopA.steps.map((s) => s.knowledgeId),
    ['TP-02', 'TP-03', 'TP-07']
  );
  assert.deepEqual(
    loopB.steps.map((s) => s.knowledgeId),
    ['TP-07', 'TP-08', 'TP-05']
  );
  console.log('3. OK: Văn Gia Khang & Ngụy Mai Nhi cùng đạt 10/16 nhưng lộ trình hoàn toàn khác nhau.');

  // 4. Kiểm tra phân quyền chéo & chống tự nâng quyền
  const stuSession = buildSessionContext({ ...seed, activeRole: 'student', activeStudentId: 'STU-5A3-01' });
  const stu1 = seed.students.find((s) => s.id === 'STU-5A3-01')!;
  const stu2 = seed.students.find((s) => s.id === 'STU-5A3-02')!;
  assert.equal(canAccessStudentRecord(stuSession, stu1), true);
  assert.equal(canAccessStudentRecord(stuSession, stu2), false, 'Học sinh không được xem hồ sơ bạn khác');

  const parSession = buildSessionContext({ ...seed, activeRole: 'parent', activeParentId: 'PAR-01' });
  assert.equal(canAccessStudentRecord(parSession, stu1), true);
  assert.equal(canAccessStudentRecord(parSession, stu2), false, 'Phụ huynh không được xem con nhà khác');

  const escalationCheck = assertRoleMutationAllowed('student', 'teacher', false);
  assert.equal(escalationCheck.allowed, false, 'Chặn học sinh tự nâng quyền giáo viên');
  console.log('4. OK: Kiểm tra phân quyền học sinh/phụ huynh/lớp & chống tự nâng quyền.');

  // 5. Kiểm tra khảo sát mặc định rỗng (không tạo kết quả giả)
  assert.equal(seed.surveyResponses.length, 0);
  assert.equal(seed.evidencePhotos.length, 0);
  assert.equal(seed.timeRecords.length, 0);
  console.log('5. OK: Không tạo phản hồi khảo sát, ảnh hoặc số liệu thời gian giả.');

  // 6. Kiểm tra ngân hàng luyện tập bổ sung cho Live tách biệt hoàn toàn với 48 câu gốc & mặc định pending
  assert.equal(LIVE_SUPPLEMENTAL_PRACTICE_BANK.length, 16);
  const origIds = new Set(INITIAL_QUESTION_BANK.map((q) => q.id));
  const origPrompts = new Set(INITIAL_QUESTION_BANK.map((q) => q.prompt));
  for (const kId of ALL_KNOWLEDGE_IDS) {
    const sup = LIVE_SUPPLEMENTAL_PRACTICE_BANK.filter((q) => q.knowledgeId === kId);
    assert.equal(sup.length, 2, `${kId} phải có 2 câu bổ sung`);
    for (const q of sup) {
      assert.equal(q.phase, 'practice');
      assert.equal(q.approvalStatus, 'pending');
      assert.ok(!origIds.has(q.id), `Không trùng ID câu gốc: ${q.id}`);
      assert.ok(!origPrompts.has(q.prompt), `Không trùng đề câu gốc: ${q.id}`);
    }
  }
  console.log('6. OK: 16 câu luyện tập bổ sung Live tách biệt hoàn toàn và ở trạng thái chờ duyệt.');

  console.log('--- TẤT CẢ 6 NHÓM KIỂM THỬ ĐẠT YÊU CẦU ---');
}

runTests();

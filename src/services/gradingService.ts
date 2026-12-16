import {
  KnowledgeId,
  KnowledgeScoreSummary,
  NodeMasteryStatus,
  QuestionItem,
  QuestionResponse,
} from '../types/learnloop';
import { ALL_KNOWLEDGE_IDS } from '../data/decimalCurriculum';

export function normalizeDecimalInput(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function normalizeNumericEquivalent(raw: string): string | null {
  const cleaned = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) {
    return null;
  }
  const num = Number(cleaned);
  return Number.isFinite(num) ? String(num) : null;
}

/**
 * Chấm điểm xác định bằng quy tắc (AI không bao giờ sửa điểm).
 * Hỗ trợ: trắc nghiệm, đúng/sai, điền đáp án (dấu phẩy/chấm), bài toán lời văn,
 * ghép nối, sắp xếp, và tự luận ngắn (cần giáo viên xác nhận).
 */
export function gradeSingleQuestion(
  question: QuestionItem,
  rawAnswer: string,
  timeSpentSec: number
): QuestionResponse {
  const trimmed = (rawAnswer ?? '').trim();
  const isBlank = trimmed.length === 0;

  if (isBlank) {
    return {
      questionId: question.id,
      knowledgeId: question.knowledgeId,
      studentAnswer: '',
      isBlank: true,
      isCorrect: false,
      needsTeacherReview: false,
      timeSpentSec,
    };
  }

  if (question.type === 'short_essay') {
    return {
      questionId: question.id,
      knowledgeId: question.knowledgeId,
      studentAnswer: trimmed,
      isBlank: false,
      isCorrect: null,
      needsTeacherReview: true,
      timeSpentSec,
    };
  }

  const normalizedStudent = normalizeDecimalInput(trimmed);
  const candidates = [question.correctAnswer, ...(question.acceptedVariants ?? [])];

  let isCorrect = candidates.some(
    (cand) => normalizeDecimalInput(cand) === normalizedStudent
  );

  if (!isCorrect && (question.type === 'fill_blank' || question.type === 'word_problem')) {
    const studentNum = normalizeNumericEquivalent(trimmed);
    if (studentNum !== null) {
      isCorrect = candidates.some((cand) => normalizeNumericEquivalent(cand) === studentNum);
    }
  }

  if (!isCorrect && question.type === 'matching') {
    // Dạng ghép nối lưu chuỗi "A=>1 | B=>2"
    const expectedNormalized = normalizeDecimalInput(question.correctAnswer);
    isCorrect = normalizedStudent === expectedNormalized;
  }

  if (!isCorrect && question.type === 'ordering') {
    const expectedNormalized = normalizeDecimalInput(question.correctAnswer);
    isCorrect = normalizedStudent === expectedNormalized;
  }

  return {
    questionId: question.id,
    knowledgeId: question.knowledgeId,
    studentAnswer: trimmed,
    isBlank: false,
    isCorrect,
    needsTeacherReview: false,
    timeSpentSec,
  };
}

export function computeKnowledgeBreakdown(
  responses: QuestionResponse[],
  targetKnowledgeIds: KnowledgeId[] = ALL_KNOWLEDGE_IDS
): KnowledgeScoreSummary[] {
  return targetKnowledgeIds.map((knowledgeId) => {
    const group = responses.filter((r) => r.knowledgeId === knowledgeId);
    const totalCount = group.length;
    const blankCount = group.filter((r) => r.isBlank).length;
    const answeredCount = totalCount - blankCount;
    const essayPendingCount = group.filter(
      (r) => r.needsTeacherReview && r.teacherConfirmedCorrect === undefined
    ).length;

    const correctCount = group.filter(
      (r) => r.isCorrect === true || r.teacherConfirmedCorrect === true
    ).length;
    const wrongCount = group.filter(
      (r) => !r.isBlank && (r.isCorrect === false || r.teacherConfirmedCorrect === false)
    ).length;

    const evaluatedCount = totalCount - essayPendingCount;
    const insufficientEvidence = evaluatedCount < 2 || answeredCount < 2;

    let masteryStatus: NodeMasteryStatus;
    if (insufficientEvidence) {
      masteryStatus = 'insufficient_data';
    } else {
      const ratio = correctCount / evaluatedCount;
      if (ratio >= 0.85) {
        masteryStatus = 'mastered';
      } else if (ratio >= 0.5) {
        masteryStatus = 'needs_reinforcement';
      } else {
        masteryStatus = 'priority_support';
      }
    }

    return {
      knowledgeId,
      correctCount,
      totalCount,
      answeredCount,
      blankCount,
      wrongCount,
      essayPendingCount,
      insufficientEvidence,
      masteryStatus,
    };
  });
}

import {
  AIAuditLog,
  LearningLoopPlan,
  LearnLoopStore,
  Survey,
  SurveyResponse,
} from '../types/learnloop';

function escapeCsvCell(value: string | number | boolean | undefined | null): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportStudentResultsCsv(store: LearnLoopStore, anonymize = false) {
  const headers = [
    'Che do du lieu',
    'Ma an danh',
    'Ho ten',
    'Lop',
    'Diem chan doan',
    'Trang thai lo trinh',
    'Cac tram trong lo trinh',
    'Tien do tram',
    'So sanh truoc va sau',
    'Ghi chu giao vien',
  ];

  const rows = store.students
    .filter((s) => !s.archived)
    .map((student) => {
      const assessment = store.assessments.find((a) => a.studentId === student.id);
      const loop: LearningLoopPlan | undefined = store.loops.find(
        (l) => l.studentId === student.id
      );
      const diagScore = assessment
        ? `${assessment.totalCorrect}/${assessment.totalQuestions}`
        : 'Chua lam';
      const stepCodes = loop ? loop.steps.map((s) => s.knowledgeId).join(' -> ') : 'Chua co';
      const completedSteps = loop ? loop.steps.filter((s) => s.practiceCompleted).length : 0;
      const totalSteps = loop ? loop.steps.length : 0;
      const beforeAfter = loop
        ? loop.steps
            .map(
              (s) =>
                `${s.knowledgeId}: ${s.beforeCorrect}/${s.beforeTotal} -> ${
                  s.reassessmentCorrect !== undefined
                    ? `${s.reassessmentCorrect}/${s.reassessmentTotal}`
                    : 'chua danh gia lai'
                }`
            )
            .join(' | ')
        : '';

      return [
        student.isDemoData ? 'Du lieu minh hoa' : 'Du lieu that',
        student.anonymousCode,
        anonymize ? student.anonymousCode : student.fullName,
        student.className,
        diagScore,
        loop?.status ?? 'chua_khoi_tao',
        stepCodes,
        `${completedSteps}/${totalSteps}`,
        beforeAfter,
        loop?.teacherComment ?? '',
      ]
        .map(escapeCsvCell)
        .join(',');
    });

  const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  triggerDownload(
    anonymize ? 'learnloop_ket_qua_an_danh.csv' : 'learnloop_ket_qua_lop_5A3.csv',
    csv,
    'text/csv;charset=utf-8;'
  );
}

export function exportAILogsCsv(logs: AIAuditLog[]) {
  const headers = [
    'Ma nhat ky',
    'Thoi diem',
    'Mo hinh',
    'Phien ban prompt',
    'Tac vu',
    'Ma an danh',
    'Nguon ket qua',
    'Trang thai',
    'Thoi gian phan hoi (ms)',
    'Trang thai kiem duyet',
    'Tom tat',
    'Nhan du lieu',
  ];

  const rows = logs.map((log) =>
    [
      log.id,
      log.timestamp,
      log.model,
      log.promptVersion,
      log.task,
      log.anonymousStudentCode,
      log.source,
      log.status,
      log.latencyMs,
      log.reviewStatus,
      log.summary,
      log.isDemoData ? 'Du lieu minh hoa' : 'Du lieu that',
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  triggerDownload('learnloop_nhat_ky_AI.csv', csv, 'text/csv;charset=utf-8;');
}

export function exportSurveyResponsesCsv(
  survey: Survey,
  responses: SurveyResponse[],
  anonymize = false
) {
  const headers = [
    'Ma phan hoi',
    'Thoi diem',
    'Nguoi tra loi',
    'An danh',
    ...survey.questions.map((q) => q.prompt),
  ];

  const rows = responses.map((res) =>
    [
      res.id,
      res.submittedAt,
      anonymize || res.isAnonymous ? 'An danh' : res.respondentLabel,
      res.isAnonymous ? 'Co' : 'Khong',
      ...survey.questions.map((q) => {
        const val = res.answers[q.id];
        return Array.isArray(val) ? val.join('; ') : val ?? '';
      }),
    ]
      .map(escapeCsvCell)
      .join(',')
  );

  const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  triggerDownload(`learnloop_khao_sat_${survey.id}.csv`, csv, 'text/csv;charset=utf-8;');
}

export function exportFullBackupJson(store: LearnLoopStore) {
  const json = JSON.stringify(store, null, 2);
  triggerDownload(
    `learnloop_backup_${new Date().toISOString().slice(0, 10)}.json`,
    json,
    'application/json;charset=utf-8;'
  );
}

export function downloadLiveBackupEnvelopeJson(envelope: unknown) {
  const json = JSON.stringify(envelope, null, 2);
  triggerDownload(
    `learnloop_live_backup_${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`,
    json,
    'application/json;charset=utf-8;'
  );
}

export function exportBeforeAfterCsv(store: LearnLoopStore) {
  const headers = [
    'Ma dinh danh',
    'Ten hien thi',
    'Lop',
    'Ma kien thuc',
    'Truoc cung co (dung/tong)',
    'Luyen tap (dung/tong)',
    'Danh gia lai (dung/tong)',
    'Dat muc tieu',
    'Trang thai lo trinh',
  ];

  const rows: string[] = [];
  for (const stu of store.students.filter((s) => !s.archived)) {
    const loop = store.loops.find((l) => l.studentId === stu.id);
    if (!loop || loop.steps.length === 0) {
      rows.push(
        [stu.anonymousCode, stu.fullName, stu.className, '-', '-', '-', '-', 'Chua co lo trinh', '-']
          .map(escapeCsvCell)
          .join(',')
      );
      continue;
    }
    for (const step of loop.steps) {
      const passed =
        step.reassessmentCorrect !== undefined &&
        step.reassessmentCorrect >= step.minCorrectRequired;
      rows.push(
        [
          stu.anonymousCode,
          stu.fullName,
          stu.className,
          step.knowledgeId,
          `${step.beforeCorrect}/${step.beforeTotal}`,
          step.practiceCompleted ? `${step.practiceCorrect}/${step.practiceTotal}` : 'Chua xong',
          step.reassessmentCorrect !== undefined
            ? `${step.reassessmentCorrect}/${step.reassessmentTotal}`
            : 'Chua lam',
          passed ? 'Dat' : 'Chua dat',
          loop.status,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  triggerDownload('learnloop_live_truoc_va_sau.csv', csv, 'text/csv;charset=utf-8;');
}

export function exportKnowledgeBreakdownCsv(store: LearnLoopStore) {
  const headers = [
    'Ma dinh danh',
    'Lop',
    'Ma kien thuc',
    'So cau dung',
    'Tong so cau',
    'Bo trong',
    'Lam sai',
    'Trang thai lam chu',
  ];

  const rows: string[] = [];
  for (const stu of store.students.filter((s) => !s.archived)) {
    const asm = store.assessments.find((a) => a.studentId === stu.id && a.status === 'submitted');
    if (!asm) continue;
    for (const item of asm.knowledgeBreakdown) {
      rows.push(
        [
          stu.anonymousCode,
          stu.className,
          item.knowledgeId,
          item.correctCount,
          item.totalCount,
          item.blankCount,
          item.wrongCount,
          item.masteryStatus,
        ]
          .map(escapeCsvCell)
          .join(',')
      );
    }
  }

  const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  triggerDownload('learnloop_live_theo_ma_kien_thuc.csv', csv, 'text/csv;charset=utf-8;');
}

export function exportProgressRatesCsv(store: LearnLoopStore) {
  const headers = [
    'Ma dinh danh',
    'Lop',
    'Trang thai chan doan',
    'Diem chan doan',
    'So tram trong lo trinh',
    'Tram da luyen tap',
    'Tram da vuot danh gia lai',
    'Ty le hoan thanh nhiem vu (%)',
    'Trang thai lo trinh',
  ];

  const rows = store.students
    .filter((s) => !s.archived)
    .map((stu) => {
      const asm = store.assessments.find((a) => a.studentId === stu.id);
      const loop = store.loops.find((l) => l.studentId === stu.id);
      const totalSteps = loop?.steps.length ?? 0;
      const pracDone = loop ? loop.steps.filter((s) => s.practiceCompleted).length : 0;
      const reassPassed = loop
        ? loop.steps.filter(
            (s) =>
              s.reassessmentCorrect !== undefined &&
              s.reassessmentCorrect >= s.minCorrectRequired
          ).length
        : 0;
      const rate = totalSteps > 0 ? Math.round((pracDone / totalSteps) * 100) : 0;

      return [
        stu.anonymousCode,
        stu.className,
        asm?.status ?? 'chua_giao',
        asm?.status === 'submitted' ? `${asm.totalCorrect}/${asm.totalQuestions}` : '-',
        totalSteps,
        pracDone,
        reassPassed,
        `${rate}%`,
        loop?.status ?? 'chua_co',
      ]
        .map(escapeCsvCell)
        .join(',');
    });

  const csv = '\uFEFF' + [headers.map(escapeCsvCell).join(','), ...rows].join('\n');
  triggerDownload('learnloop_live_tien_do_nhiem_vu.csv', csv, 'text/csv;charset=utf-8;');
}


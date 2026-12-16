import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs/promises';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { INITIAL_QUESTION_BANK } from '../src/data/decimalCurriculum';

let BASE_URL = '';

async function getFreePort(): Promise<number> {
  return await new Promise<number>((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForServer(proc: ChildProcess, timeoutMs = 15000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (proc.exitCode !== null) {
      throw new Error(`Test server exited prematurely with code ${proc.exitCode}`);
    }
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Server did not become healthy in time');
}

function startServerProcess(port: number, dataDir: string): ChildProcess {
  const tsxBin = path.resolve(process.cwd(), 'node_modules/.bin/tsx');
  const child = spawn(tsxBin, ['server.ts'], {
    cwd: process.cwd(),
    detached: true,
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      LEARNLOOP_LIVE_DATA_DIR: dataDir,
      LIVE_SESSION_SECRET: 'learnloop-test-secret-0123456789abcdef',
      LIVE_TEACHER_PASSCODE: '',
      LIVE_TEACHER_USERNAME: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return child;
}

async function stopServerProcess(child: ChildProcess): Promise<void> {
  if (!child.pid || child.exitCode !== null) return;
  try {
    process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {
      // ignore
    }
  }
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      try {
        if (child.pid) process.kill(-child.pid, 'SIGKILL');
      } catch {
        // ignore
      }
      resolve();
    }, 3000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function api(
  urlPath: string,
  opts: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: Record<string, any> }> {
  const headers: Record<string, string> = {};
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.token) headers.Authorization = `Bearer ${opts.token}`;
  const res = await fetch(`${BASE_URL}${urlPath}`, {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, any>;
  return { status: res.status, data };
}

async function runE2E() {
  const port = await getFreePort();
  BASE_URL = `http://127.0.0.1:${port}`;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'learnloop-e2e-'));
  console.log(`=== E2E Live Upgrade 1/5 Test (port ${port}, isolated dir: ${tmpDir}) ===`);

  let proc = startServerProcess(port, tmpDir);
  try {
    await waitForServer(proc);

    // 1. Initial status
    const s0 = await api('/api/live/status');
    assert.equal(s0.status, 200);
    assert.equal(s0.data.requiresInitialSetup, true);
    assert.equal(s0.data.studentCount, 0);
    console.log('1. OK: Máy chủ khởi tạo sạch, requiresInitialSetup = true.');

    // 2. Teacher setup + scrypt storage check
    const setupRes = await api('/api/live/teacher/setup-passcode', {
      method: 'POST',
      body: { username: 'gv5a3', displayName: 'Cô Nguyễn Lan', password: 'TeacherPass!2026' },
    });
    assert.equal(setupRes.status, 200);
    let teacherToken = setupRes.data.token as string;
    assert.ok(teacherToken);

    // Confirm duplicate setup blocked (409)
    const dupSetup = await api('/api/live/teacher/setup-passcode', {
      method: 'POST',
      body: { username: 'hacker', password: 'AnotherPassword123' },
    });
    assert.equal(dupSetup.status, 409);

    // Check raw store file contains NO plaintext password
    const rawStoreText = await fs.readFile(path.join(tmpDir, 'live-store.json'), 'utf8');
    assert.equal(rawStoreText.includes('TeacherPass!2026'), false, 'Mật khẩu không được lưu plaintext');
    console.log('2. OK: Thiết lập tài khoản giáo viên & kiểm tra mật khẩu băm scrypt (không plaintext).');

    // 3. Wrong teacher login vs valid login
    const badTeacher = await api('/api/live/teacher/login', {
      method: 'POST',
      body: { username: 'gv5a3', password: 'WrongPassword' },
    });
    assert.equal(badTeacher.status, 401);

    const goodTeacher = await api('/api/live/teacher/login', {
      method: 'POST',
      body: { username: 'gv5a3', password: 'TeacherPass!2026' },
    });
    assert.equal(goodTeacher.status, 200);
    teacherToken = goodTeacher.data.token;
    console.log('3. OK: Đăng nhập đúng/sai giáo viên hoạt động chuẩn xác.');

    // 4. Safe password change + old token revocation
    const pwChange = await api('/api/live/teacher/change-password', {
      method: 'POST',
      token: teacherToken,
      body: { currentPassword: 'TeacherPass!2026', newPassword: 'NewTeacherPass!99' },
    });
    assert.equal(pwChange.status, 200);
    const oldTeacherToken = teacherToken;
    teacherToken = pwChange.data.token;

    const oldTokCheck = await api('/api/live/teacher/state', { token: oldTeacherToken });
    assert.equal(oldTokCheck.status, 401, 'Token cũ phải bị thu hồi sau khi đổi mật khẩu');
    console.log('4. OK: Đổi mật khẩu giáo viên an toàn và thu hồi token phiên cũ.');

    // 5. Create classes, students (single + bulk), issue codes
    const state1 = await api('/api/live/teacher/state', { token: teacherToken });
    assert.equal(state1.status, 200);
    const class5A3Id = state1.data.classroom.id as string;

    const clsBRes = await api('/api/live/teacher/classes', {
      method: 'POST',
      token: teacherToken,
      body: { name: '5A4', teacherName: 'Thầy Minh' },
    });
    assert.equal(clsBRes.status, 200);
    const class5A4Id = clsBRes.data.classroom.id as string;

    const addA = await api('/api/live/teacher/students', {
      method: 'POST',
      token: teacherToken,
      body: {
        classId: class5A3Id,
        students: [
          { anonymousCode: 'HS-5A3-01', fullName: 'Nguyễn Minh An' },
          { anonymousCode: 'HS-5A3-02', fullName: 'Trần Gia Bảo' },
        ],
      },
    });
    assert.equal(addA.status, 200);
    const stuA1 = addA.data.students[0];
    const stuA2 = addA.data.students[1];

    const addB = await api('/api/live/teacher/students', {
      method: 'POST',
      token: teacherToken,
      body: {
        classId: class5A4Id,
        students: [{ anonymousCode: 'HS-5A4-01', fullName: 'Lê Thảo Vy' }],
      },
    });
    assert.equal(addB.status, 200);
    const stuB1 = addB.data.students[0];

    // 6. Create co-teacher scoped ONLY to class 5A4 & verify class RBAC
    const coTeacherRes = await api('/api/live/teacher/accounts', {
      method: 'POST',
      token: teacherToken,
      body: {
        username: 'gv5a4',
        displayName: 'Thầy Trần Minh',
        password: 'Class5A4Pass!1',
        assignedClassIds: [class5A4Id],
      },
    });
    assert.equal(coTeacherRes.status, 200);

    const coLogin = await api('/api/live/teacher/login', {
      method: 'POST',
      body: { username: 'gv5a4', password: 'Class5A4Pass!1' },
    });
    assert.equal(coLogin.status, 200);
    const coToken = coLogin.data.token as string;

    const coState = await api('/api/live/teacher/state', { token: coToken });
    assert.equal(coState.status, 200);
    assert.equal(coState.data.students.length, 1);
    assert.equal(coState.data.students[0].id, stuB1.id, 'GV 5A4 chỉ được thấy học sinh 5A4');

    const crossClassIssue = await api(`/api/live/teacher/students/${stuA1.id}/access-code`, {
      method: 'POST',
      token: coToken,
      body: { expiresHours: 24 },
    });
    assert.equal(crossClassIssue.status, 403, 'GV 5A4 không được cấp mã cho HS lớp 5A3');
    console.log('5. OK: Phân quyền giáo viên theo lớp được phân công (chặn truy cập chéo lớp 403).');

    // 7. Issue student codes + disable/enable/revoke + lockout + login
    const codeA1Res = await api(`/api/live/teacher/students/${stuA1.id}/access-code`, {
      method: 'POST',
      token: teacherToken,
    });
    assert.equal(codeA1Res.status, 200);
    const codeA1 = codeA1Res.data.issued.accessCode as string;

    const codeA2Res = await api(`/api/live/teacher/students/${stuA2.id}/access-code`, {
      method: 'POST',
      token: teacherToken,
    });
    const codeA2 = codeA2Res.data.issued.accessCode as string;

    // Disable A1 code -> login rejected (403), then re-enable -> succeeds
    await api(`/api/live/teacher/students/${stuA1.id}/toggle-code`, {
      method: 'POST',
      token: teacherToken,
      body: { status: 'disabled' },
    });
    const disabledLogin = await api('/api/live/student/login', {
      method: 'POST',
      body: { anonymousCode: 'HS-5A3-01', accessCode: codeA1, className: '5A3' },
    });
    assert.equal(disabledLogin.status, 403);

    await api(`/api/live/teacher/students/${stuA1.id}/toggle-code`, {
      method: 'POST',
      token: teacherToken,
      body: { status: 'active' },
    });

    // Wrong student identifier/code tests & 5-attempt lockout on stuA2
    for (let i = 0; i < 5; i++) {
      const failStu = await api('/api/live/student/login', {
        method: 'POST',
        body: { anonymousCode: 'HS-5A3-02', accessCode: 'WRONG-999999', className: '5A3' },
      });
      assert.equal(failStu.status, 401);
    }
    const lockedStu = await api('/api/live/student/login', {
      method: 'POST',
      body: { anonymousCode: 'HS-5A3-02', accessCode: codeA2, className: '5A3' },
    });
    assert.equal(lockedStu.status, 429, 'Nhập sai 5 lần phải tạm khóa 5 phút');

    // Correct student A1 login (simulating QR class 5A3 flow)
    const loginA1 = await api('/api/live/student/login', {
      method: 'POST',
      body: { anonymousCode: 'HS-5A3-01', accessCode: codeA1, className: '5A3' },
    });
    assert.equal(loginA1.status, 200);
    let stuA1Token = loginA1.data.token as string;
    console.log('6. OK: Cấp/vô hiệu hóa/mở khóa mã HS, khóa sau 5 lần sai & đăng nhập định danh+mã.');

    // 8. Assign diagnostic, student submits, cross-student isolation + teacher/AI blocked for student
    const assignRes = await api('/api/live/teacher/assign-diagnostic', {
      method: 'POST',
      token: teacherToken,
      body: { studentIds: [stuA1.id, stuA2.id] },
    });
    assert.equal(assignRes.status, 200);
    assert.equal(assignRes.data.assignedCount, 2);

    const meA1 = await api('/api/live/student/me', { token: stuA1Token });
    assert.equal(meA1.status, 200);
    const asmA1 = meA1.data.assessment;
    assert.ok(asmA1 && asmA1.questionIds.length === 16);

    // Check student cannot call teacher APIs or AI APIs
    const stuCallsTeacher = await api('/api/live/teacher/state', { token: stuA1Token });
    assert.equal(stuCallsTeacher.status, 403);
    const stuCallsAI = await api('/api/ai/analyze-diagnostic', {
      method: 'POST',
      token: stuA1Token,
      body: { breakdown: [] },
    });
    assert.equal(stuCallsAI.status, 403);

    // Check student A1 cannot submit A2's assessment
    const teacherView = await api('/api/live/teacher/state', { token: teacherToken });
    const asmA2 = teacherView.data.assessments.find((a: any) => a.studentId === stuA2.id);
    const crossSubmit = await api('/api/live/student/diagnostic/submit', {
      method: 'POST',
      token: stuA1Token,
      body: { assessmentId: asmA2.id, answers: [] },
    });
    assert.equal(crossSubmit.status, 403, 'Học sinh không được nộp hộ/sửa bài của bạn khác');

    // Student A1 submits diagnostic
    const answersA1 = asmA1.questionIds.map((qId: string, idx: number) => ({
      questionId: qId,
      studentAnswer: idx % 2 === 0 ? '4,05' : '',
      timeSpentSec: 12,
    }));
    const submitA1 = await api('/api/live/student/diagnostic/submit', {
      method: 'POST',
      token: stuA1Token,
      body: { assessmentId: asmA1.id, answers: answersA1 },
    });
    assert.equal(submitA1.status, 200);
    assert.equal(submitA1.data.assessment.status, 'submitted');
    assert.ok(submitA1.data.student.stars >= 4);

    // Teacher saves AI/rule loop draft + approves it
    const health = await api('/api/health');
    assert.equal(health.status, 200);
    const analyzeRes = await api('/api/ai/analyze-diagnostic', {
      method: 'POST',
      token: teacherToken,
      body: {
        grade: 'Lớp 5',
        subject: 'Toán',
        topic: 'Số thập phân',
        anonymousStudentCode: stuA1.anonymousCode,
        disruptionSummary: { disruptionType: 'nghỉ_học', sessionsMissed: 2, lessonTitle: 'Test', materialsNote: '' },
        breakdown: submitA1.data.assessment.knowledgeBreakdown.map((b: any) => ({
          ...b,
          title: b.knowledgeId,
          curriculumRequirement: 'YCCD',
          prerequisites: [],
        })),
        questionEvidence: [],
      },
    });
    assert.equal(analyzeRes.status, 200);
    assert.ok(analyzeRes.data.overallSummary);
    assert.equal(
      JSON.stringify(analyzeRes.data).includes('Nguyễn Minh An'),
      false,
      'Dữ liệu gửi/nhận từ AI không được chứa họ tên thật của học sinh'
    );

    // Teacher saves analysis + approves 6-step loop -> Student completes practice & reassessment -> earns stars/puzzle/badges
    const tp01Practice = INITIAL_QUESTION_BANK.filter(
      (q) => q.knowledgeId === 'TP-01' && q.phase === 'practice'
    );
    const tp01Reassess = INITIAL_QUESTION_BANK.filter(
      (q) => q.knowledgeId === 'TP-01' && q.phase === 'reassessment'
    );
    assert.ok(tp01Practice.length > 0 && tp01Reassess.length > 0);
    const draftLoopId = `LOOP-E2E-${Date.now()}`;
    const draftStepId = `STEP-E2E-TP01`;
    const saveAnalysisRes = await api('/api/live/teacher/analyses', {
      method: 'POST',
      token: teacherToken,
      body: {
        bundle: {
          id: `AI-E2E-${Date.now()}`,
          studentId: stuA1.id,
          assessmentId: asmA1.id,
          createdAt: new Date().toISOString(),
          source: analyzeRes.data.source,
          modelUsed: analyzeRes.data.model,
          overallSummary: analyzeRes.data.overallSummary,
          missingKnowledgeIds: ['TP-01'],
          uncertainKnowledgeIds: [],
          strengthKnowledgeIds: [],
          rootCauseHypotheses: ['Cần củng cố hàng phần mười, phần trăm'],
          teacherPromptSuggestion: 'Ôn lại bảng hàng số thập phân.',
        },
        draftLoop: {
          id: draftLoopId,
          studentId: stuA1.id,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          status: 'pending_review',
          teacherSummary: 'Lộ trình củng cố TP-01',
          steps: [
            {
              id: draftStepId,
              knowledgeId: 'TP-01',
              priority: 'critical',
              reason: 'Cần củng cố TP-01',
              materialIds: [],
              practiceQuestionIds: tp01Practice.map((q) => q.id),
              reassessmentQuestionIds: tp01Reassess.map((q) => q.id),
              minCorrectRequired: 1,
              practiceCompleted: false,
            },
          ],
          history: [],
        },
        aiLog: {
          id: `AILOG-E2E-${Date.now()}`,
          timestamp: new Date().toISOString(),
          feature: 'diagnostic_analysis',
          source: analyzeRes.data.source,
          model: analyzeRes.data.model,
          promptVersion: 'test',
          latencyMs: 10,
          anonymousStudentCode: stuA1.anonymousCode,
          knowledgeIds: ['TP-01'],
          status: 'success',
          summary: 'OK',
        },
      },
    });
    assert.equal(saveAnalysisRes.status, 200);

    const approveLoopRes = await api(`/api/live/teacher/loops/${draftLoopId}`, {
      method: 'PUT',
      token: teacherToken,
      body: { status: 'approved', teacherSummary: 'Đã duyệt cho học sinh luyện tập' },
    });
    assert.equal(approveLoopRes.status, 200);

    const practiceRes = await api('/api/live/student/practice/complete', {
      method: 'POST',
      token: stuA1Token,
      body: {
        loopId: draftLoopId,
        stepId: draftStepId,
        answers: tp01Practice.map((q) => ({
          questionId: q.id,
          studentAnswer: q.correctAnswer,
          timeSpentSec: 10,
        })),
      },
    });
    assert.equal(practiceRes.status, 200);
    assert.ok(practiceRes.data.student.badges.includes('Chiến binh kiên trì'));

    const reassessRes = await api('/api/live/student/reassessment/submit', {
      method: 'POST',
      token: stuA1Token,
      body: {
        loopId: draftLoopId,
        stepId: draftStepId,
        answers: tp01Reassess.map((q) => ({
          questionId: q.id,
          studentAnswer: q.correctAnswer,
          timeSpentSec: 12,
        })),
      },
    });
    assert.equal(reassessRes.status, 200);
    assert.ok(reassessRes.data.student.stars >= 12);
    assert.ok(reassessRes.data.student.puzzlePieces >= 1);
    console.log(
      `7. OK: Học sinh làm bài, luyện tập & đánh giá lại đạt sao/mảnh ghép/huy hiệu, cách ly chéo 403, AI route (${analyzeRes.data.source}).`
    );

    // 9. Parent account creation, login, permission filtering, read-only enforcement
    const parCreate = await api('/api/live/teacher/parents', {
      method: 'POST',
      token: teacherToken,
      body: {
        studentId: stuA1.id,
        parentName: 'Chị Nguyễn Thu Hà',
        relationship: 'Mẹ',
        allowViewAssessment: true,
        allowViewLoop: true,
        allowViewTeacherComment: false,
      },
    });
    assert.equal(parCreate.status, 200);
    const parentCode = parCreate.data.issued.parentCode as string;
    const parentAccessCode = parCreate.data.issued.accessCode as string;

    const badParent = await api('/api/live/parent/login', {
      method: 'POST',
      body: { identifier: 'HS-5A3-01', accessCode: 'WRONG-111111' },
    });
    assert.equal(badParent.status, 401);

    const goodParent = await api('/api/live/parent/login', {
      method: 'POST',
      body: { identifier: parentCode, accessCode: parentAccessCode },
    });
    assert.equal(goodParent.status, 200);
    let parentToken = goodParent.data.token as string;

    const parMe = await api('/api/live/parent/me', { token: parentToken });
    assert.equal(parMe.status, 200);
    assert.equal(parMe.data.student.id, stuA1.id);
    assert.ok(parMe.data.assessment, 'Phụ huynh được phép xem kết quả chẩn đoán');
    assert.equal(parMe.data.disruption.teacherNote, '', 'Nhận xét GV bị ẩn khi allowViewTeacherComment = false');

    // Parent cannot write or call student/teacher/AI endpoints
    const parWriteAttempt = await api('/api/live/parent/update-grade', {
      method: 'POST',
      token: parentToken,
      body: { score: 10 },
    });
    assert.equal(parWriteAttempt.status, 403);
    const parStudentAttempt = await api('/api/live/student/me', { token: parentToken });
    assert.equal(parStudentAttempt.status, 403);
    const parTeacherAttempt = await api('/api/live/teacher/state', { token: parentToken });
    assert.equal(parTeacherAttempt.status, 403);
    const parAiAttempt = await api('/api/ai/analyze-diagnostic', {
      method: 'POST',
      token: parentToken,
      body: { breakdown: [] },
    });
    assert.equal(parAiAttempt.status, 403);
    console.log('8. OK: Phụ huynh đăng nhập riêng, chỉ xem đúng con & quyền cho phép, chặn mọi thao tác ghi (403).');

    // 10. Logout revokes jti for all roles
    await api('/api/live/student/logout', { method: 'POST', token: stuA1Token });
    assert.equal((await api('/api/live/student/me', { token: stuA1Token })).status, 401);

    await api('/api/live/parent/logout', { method: 'POST', token: parentToken });
    assert.equal((await api('/api/live/parent/me', { token: parentToken })).status, 401);

    await api('/api/live/teacher/logout', { method: 'POST', token: teacherToken });
    assert.equal((await api('/api/live/teacher/state', { token: teacherToken })).status, 401);
    console.log('9. OK: Đăng xuất thu hồi token jti ở server cho cả 3 vai trò.');

    // 11. Restart Express server & verify persistence across restart!
    await stopServerProcess(proc);
    proc = startServerProcess(port, tmpDir);
    await waitForServer(proc);

    const reloginTeacher = await api('/api/live/teacher/login', {
      method: 'POST',
      body: { username: 'gv5a3', password: 'NewTeacherPass!99' },
    });
    assert.equal(reloginTeacher.status, 200, 'GV đăng nhập lại sau khi khởi động lại server');
    teacherToken = reloginTeacher.data.token;

    const persistedState = await api('/api/live/teacher/state', { token: teacherToken });
    assert.equal(persistedState.status, 200);
    assert.equal(persistedState.data.students.length, 3);
    assert.equal(persistedState.data.liveParentAccounts.length, 1);

    // Verify backup JSON excludes secrets/hashes
    const backup = await api('/api/live/teacher/backup', { token: teacherToken });
    assert.equal(backup.status, 200);
    const backupStr = JSON.stringify(backup.data);
    assert.equal(backupStr.includes('passwordHash'), false);
    assert.equal(backupStr.includes('accessCodeHash'), false);

    // Verify student relogin after restart preserves stars, puzzlePieces, badges, loop & submitted assessment
    const reloginStudent = await api('/api/live/student/login', {
      method: 'POST',
      body: { anonymousCode: 'HS-5A3-01', accessCode: codeA1 },
    });
    assert.equal(reloginStudent.status, 200);
    stuA1Token = reloginStudent.data.token;
    const persistedStuMe = await api('/api/live/student/me', { token: stuA1Token });
    assert.equal(persistedStuMe.status, 200);
    assert.equal(persistedStuMe.data.assessment.status, 'submitted');
    assert.ok(persistedStuMe.data.student.stars >= 12);
    assert.ok(persistedStuMe.data.student.puzzlePieces >= 1);
    assert.ok(persistedStuMe.data.student.badges.includes('Chiến binh kiên trì'));
    assert.ok(persistedStuMe.data.loop && persistedStuMe.data.loop.status === 'pending_confirmation');

    // Verify parent relogin after restart
    const reloginParent = await api('/api/live/parent/login', {
      method: 'POST',
      body: { identifier: 'HS-5A3-01', accessCode: parentAccessCode },
    });
    assert.equal(reloginParent.status, 200);
    parentToken = reloginParent.data.token;
    const persistedParMe = await api('/api/live/parent/me', { token: parentToken });
    assert.equal(persistedParMe.status, 200);
    assert.equal(persistedParMe.data.student.anonymousCode, 'HS-5A3-01');
    console.log('10. OK: Toàn bộ dữ liệu, tiến độ, sao, mảnh ghép, huy hiệu và tài khoản bền vững sau khi khởi động lại server!');

    console.log('=== TẤT CẢ 10 NHÓM KIỂM THỬ E2E LIVE ĐỀU ĐẠT ===');
  } finally {
    await stopServerProcess(proc);
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

runE2E().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});

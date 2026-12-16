import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  ALL_KNOWLEDGE_IDS,
  INITIAL_QUESTION_BANK,
  KNOWLEDGE_MAP_BY_ID,
} from '../src/data/decimalCurriculum';
import { LIVE_SUPPLEMENTAL_PRACTICE_BANK } from '../src/data/livePracticeBank';
import {
  computeKnowledgeBreakdown,
  gradeSingleQuestion,
} from '../src/services/gradingService';
import type {
  AIAnalysisBundle,
  AIAuditLog,
  ApprovalStatus,
  Classroom,
  DiagnosticAssessment,
  DisruptionRecord,
  KnowledgeId,
  LearningLoopPlan,
  LearningMaterial,
  LiveAccessCodeStatus,
  LiveBackupEnvelope,
  LiveIssuedCodeResult,
  LiveServerStatus,
  LiveStudentCodeSummary,
  LoopTaskStep,
  MascotPersona,
  QuestionItem,
  QuestionResponse,
  StudentProfile,
  SystemAuditLog,
} from '../src/types/learnloop';

const LIVE_DATA_DIR = path.resolve(process.cwd(), '.learnloop-live-data');
const LIVE_STORE_FILE = path.resolve(LIVE_DATA_DIR, 'live-store.json');
const SESSION_SECRET =
  process.env.LIVE_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const INSTANCE_ID = crypto.randomBytes(4).toString('hex').toUpperCase();
const BOOTED_AT = new Date().toISOString();

const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

interface ServerStudentAuthRecord {
  accessCodePrefix: string;
  accessCodeHash: string;
  accessCodeSalt: string;
  accessCodeStatus: 'active' | 'revoked';
  accessCodeIssuedAt: string;
  accessCodeExpiresAt: string;
  codeVersion: number;
  failedAttempts: number;
  lockedUntil?: string;
}

interface ServerLiveStore {
  teacherAuth?: {
    passcodeHash: string;
    passcodeSalt: string;
    updatedAt: string;
  };
  lastSavedAt: string;
  lastBackupAt: string | null;
  classroom: Classroom;
  classrooms: Classroom[];
  students: StudentProfile[];
  studentAuth: Record<string, ServerStudentAuthRecord>;
  disruptions: DisruptionRecord[];
  materials: LearningMaterial[];
  questions: QuestionItem[];
  assessments: DiagnosticAssessment[];
  analyses: AIAnalysisBundle[];
  loops: LearningLoopPlan[];
  aiLogs: AIAuditLog[];
  auditLogs: SystemAuditLog[];
  revokedTokens?: Record<string, number>;
}

interface TokenPayload {
  jti: string;
  role: 'teacher' | 'student';
  studentId?: string;
  classId?: string;
  codeVersion?: number;
  iat: number;
  exp: number;
}

interface AuthedRequest extends Request {
  liveAuth?: TokenPayload;
}

// Per-IP login rate limit buckets
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function checkLoginRateLimit(ip: string, limit = 15, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = loginAttempts.get(ip);
  if (!bucket || now > bucket.resetAt) {
    loginAttempts.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= limit) {
    return false;
  }
  bucket.count += 1;
  return true;
}

function randomCodeChars(length: number): string {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}

function normalizeAccessCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function hashSecretScrypt(secret: string, saltHex?: string): { hash: string; salt: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 32, { N: 4096, r: 8, p: 1 });
  return { hash: derived.toString('hex'), salt };
}

function verifySecretScrypt(secret: string, expectedHashHex: string, saltHex: string): boolean {
  if (!expectedHashHex || !saltHex) return false;
  const derived = crypto.scryptSync(secret, saltHex, 32, { N: 4096, r: 8, p: 1 });
  const expected = Buffer.from(expectedHashHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function verifyEnvPasscode(candidate: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(candidate).digest();
  const b = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(a, b);
}

function signToken(
  payload: Omit<TokenPayload, 'jti' | 'iat' | 'exp'>,
  ttlMs = 12 * 3600 * 1000
): string {
  const now = Date.now();
  const fullPayload: TokenPayload = {
    jti: crypto.randomBytes(16).toString('hex'),
    ...payload,
    iat: now,
    exp: now + ttlMs,
  };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as TokenPayload;
    if (
      !parsed ||
      typeof parsed.jti !== 'string' ||
      parsed.jti.length < 16 ||
      typeof parsed.exp !== 'number' ||
      Date.now() > parsed.exp
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function pruneRevokedTokens(store: ServerLiveStore, now = Date.now()): boolean {
  if (!store.revokedTokens || typeof store.revokedTokens !== 'object') {
    store.revokedTokens = {};
    return false;
  }
  let changed = false;
  for (const [jti, exp] of Object.entries(store.revokedTokens)) {
    if (typeof exp !== 'number' || exp <= now) {
      delete store.revokedTokens[jti];
      changed = true;
    }
  }
  return changed;
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

function createInitialLiveStore(): ServerLiveStore {
  const defaultClassroom: Classroom = {
    id: 'CLS-5A3-LIVE',
    name: '5A3',
    grade: 'Lớp 5',
    school: 'Trường Tiểu học, THCS & THPT FPT Bắc Giang',
    academicYear: '2026–2027',
    teacherId: 'TCH-5A3-LIVE',
    teacherName: 'Nguyễn Thảo Linh',
    assignedSubjects: ['Toán', 'Tiếng Việt', 'Khoa học', 'Lịch sử và Địa lí'],
  };

  return {
    lastSavedAt: new Date().toISOString(),
    lastBackupAt: null,
    classroom: defaultClassroom,
    classrooms: [defaultClassroom],
    students: [],
    studentAuth: {},
    disruptions: [],
    materials: [],
    questions: [
      ...INITIAL_QUESTION_BANK.map((q) => ({ ...q })),
      ...LIVE_SUPPLEMENTAL_PRACTICE_BANK.map((q) => ({ ...q })),
    ],
    assessments: [],
    analyses: [],
    loops: [],
    aiLogs: [],
    auditLogs: [],
    revokedTokens: {},
  };
}

let cachedStore: ServerLiveStore | null = null;
let ioQueue: Promise<unknown> = Promise.resolve();

function runSerialized<T>(fn: () => Promise<T>): Promise<T> {
  const next = ioQueue.then(fn, fn);
  ioQueue = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function ensureLiveStoreLoaded(): Promise<ServerLiveStore> {
  if (cachedStore) return cachedStore;

  const resolvedFile = path.resolve(LIVE_STORE_FILE);
  if (!resolvedFile.startsWith(LIVE_DATA_DIR + path.sep)) {
    throw new Error('INVALID_LIVE_STORE_PATH');
  }

  try {
    await fs.mkdir(LIVE_DATA_DIR, { recursive: true });
    const raw = await fs.readFile(resolvedFile, 'utf8');
    const parsed = JSON.parse(raw) as ServerLiveStore;
    if (parsed && Array.isArray(parsed.students) && Array.isArray(parsed.classrooms)) {
      // Đảm bảo bộ câu hỏi gốc + bổ sung luôn tồn tại đủ (không ghi đè trạng thái duyệt đã lưu)
      const existingIds = new Set(parsed.questions.map((q) => q.id));
      for (const q of [...INITIAL_QUESTION_BANK, ...LIVE_SUPPLEMENTAL_PRACTICE_BANK]) {
        if (!existingIds.has(q.id)) {
          parsed.questions.push({ ...q });
        }
      }
      if (!parsed.revokedTokens || typeof parsed.revokedTokens !== 'object') {
        parsed.revokedTokens = {};
      }
      pruneRevokedTokens(parsed);
      cachedStore = parsed;
      return cachedStore;
    }
  } catch {
    // Chưa có file live-store.json -> tạo mới rỗng an toàn
  }

  cachedStore = createInitialLiveStore();
  await persistLiveStore(cachedStore);
  return cachedStore;
}

async function persistLiveStore(store: ServerLiveStore): Promise<void> {
  store.lastSavedAt = new Date().toISOString();
  pruneRevokedTokens(store);
  await fs.mkdir(LIVE_DATA_DIR, { recursive: true });
  const tmpFile = path.resolve(LIVE_DATA_DIR, `live-store.${process.pid}.${Date.now()}.tmp`);
  if (!tmpFile.startsWith(LIVE_DATA_DIR + path.sep)) {
    throw new Error('INVALID_TMP_PATH');
  }
  await fs.writeFile(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  await fs.rename(tmpFile, LIVE_STORE_FILE);
}

function getStudentCodeStatus(auth?: ServerStudentAuthRecord): LiveAccessCodeStatus {
  if (!auth) return 'none';
  if (auth.accessCodeStatus === 'revoked') return 'revoked';
  if (Date.now() > Date.parse(auth.accessCodeExpiresAt)) return 'expired';
  return 'active';
}

function buildCodeSummaries(store: ServerLiveStore): Record<string, LiveStudentCodeSummary> {
  const summaries: Record<string, LiveStudentCodeSummary> = {};
  for (const stu of store.students) {
    const auth = store.studentAuth[stu.id];
    summaries[stu.id] = {
      studentId: stu.id,
      anonymousCode: stu.anonymousCode,
      fullName: stu.fullName,
      className: stu.className,
      accessCodePrefix: auth?.accessCodePrefix,
      accessCodeStatus: getStudentCodeStatus(auth),
      accessCodeIssuedAt: auth?.accessCodeIssuedAt,
      accessCodeExpiresAt: auth?.accessCodeExpiresAt,
    };
  }
  return summaries;
}

function stripQuestionAnswers(q: QuestionItem, includeSolutionForPractice: boolean): QuestionItem {
  if (includeSolutionForPractice) {
    return { ...q };
  }
  return {
    ...q,
    correctAnswer: '',
    acceptedVariants: undefined,
    solution: '',
  };
}

function buildServerStatus(store: ServerLiveStore): LiveServerStatus {
  const envPass = process.env.LIVE_TEACHER_PASSCODE?.trim();
  const hasPasscode = Boolean(envPass || store.teacherAuth?.passcodeHash);
  return {
    mode: 'express_live',
    instanceId: INSTANCE_ID,
    bootedAt: BOOTED_AT,
    lastSavedAt: store.lastSavedAt,
    lastBackupAt: store.lastBackupAt,
    teacherPasscodeConfigured: hasPasscode,
    requiresInitialSetup: !hasPasscode,
    studentCount: store.students.filter((s) => !s.archived).length,
    classCount: store.classrooms.filter((c) => !c.archived).length,
  };
}

function appendAuditLog(
  store: ServerLiveStore,
  entry: Omit<SystemAuditLog, 'id' | 'timestamp'>
) {
  store.auditLogs.unshift({
    id: `AUD-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry,
  });
  if (store.auditLogs.length > 300) {
    store.auditLogs = store.auditLogs.slice(0, 300);
  }
}

export async function inspectBearerAuth(
  req: Request
): Promise<{ valid: true; payload: TokenPayload } | { valid: false; reason: 'missing' | 'invalid' }> {
  const token = extractBearerToken(req);
  if (!token) return { valid: false, reason: 'missing' };
  const payload = verifyToken(token);
  if (!payload) return { valid: false, reason: 'invalid' };
  const store = await ensureLiveStoreLoaded();
  if (store.revokedTokens?.[payload.jti]) {
    return { valid: false, reason: 'invalid' };
  }
  if (payload.role === 'student') {
    const stu = store.students.find((s) => s.id === payload.studentId && !s.archived);
    const auth = payload.studentId ? store.studentAuth[payload.studentId] : undefined;
    if (
      !stu ||
      !auth ||
      getStudentCodeStatus(auth) !== 'active' ||
      auth.codeVersion !== payload.codeVersion
    ) {
      return { valid: false, reason: 'invalid' };
    }
  }
  return { valid: true, payload };
}

export function registerLiveRoutes(app: Express) {
  // 1. Trạng thái máy chủ Live (không chứa bí mật hay dữ liệu học sinh)
  app.get('/api/live/status', async (_req: Request, res: Response) => {
    try {
      const store = await ensureLiveStoreLoaded();
      res.json(buildServerStatus(store));
    } catch {
      res.status(500).json({ error: 'Không thể đọc trạng thái máy chủ Live.' });
    }
  });

  // 2. Thiết lập mật khẩu Giáo viên lần đầu (chỉ mở 1 lần khi chưa có LIVE_TEACHER_PASSCODE và chưa có hash)
  app.post('/api/live/teacher/setup-passcode', async (req: Request, res: Response) => {
    const callerAuth = await inspectBearerAuth(req);
    if (callerAuth.valid && callerAuth.payload.role === 'student') {
      res.status(403).json({
        error: 'Học sinh không được phép thiết lập hoặc thay đổi mật khẩu giáo viên.',
      });
      return;
    }

    const passcode = String((req.body as { passcode?: string })?.passcode ?? '').trim();
    if (passcode.length < 6 || passcode.length > 64) {
      res.status(400).json({ error: 'Mật khẩu giáo viên cần dài từ 6 đến 64 ký tự.' });
      return;
    }

    try {
      const result = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        if (process.env.LIVE_TEACHER_PASSCODE?.trim() || store.teacherAuth?.passcodeHash) {
          return { conflict: true as const };
        }
        const { hash, salt } = hashSecretScrypt(passcode);
        store.teacherAuth = {
          passcodeHash: hash,
          passcodeSalt: salt,
          updatedAt: new Date().toISOString(),
        };
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: 'TCH-LIVE',
          action: 'teacher_passcode_claimed',
          targetId: 'LIVE_SERVER',
          allowed: true,
          detail: 'Giáo viên thiết lập mật khẩu Live lần đầu.',
        });
        await persistLiveStore(store);
        const token = signToken({ role: 'teacher' });
        return { conflict: false as const, token, status: buildServerStatus(store) };
      });

      if (result.conflict) {
        res.status(409).json({
          error: 'Mật khẩu giáo viên đã được thiết lập trước đó. Vui lòng đăng nhập.',
        });
        return;
      }
      res.json({ token: result.token, status: result.status });
    } catch {
      res.status(500).json({ error: 'Không thể thiết lập mật khẩu giáo viên.' });
    }
  });

  // 3. Đăng nhập Giáo viên
  app.post('/api/live/teacher/login', async (req: Request, res: Response) => {
    const ip = req.ip || 'local';
    if (!checkLoginRateLimit(`teacher:${ip}`, 10, 5 * 60_000)) {
      res.status(429).json({
        error: 'Thử đăng nhập sai quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.',
      });
      return;
    }

    const passcode = String((req.body as { passcode?: string })?.passcode ?? '').trim();
    if (!passcode) {
      res.status(400).json({ error: 'Vui lòng nhập mật khẩu giáo viên.' });
      return;
    }

    const store = await ensureLiveStoreLoaded();
    const envPass = process.env.LIVE_TEACHER_PASSCODE?.trim();

    let valid = false;
    if (envPass) {
      valid = verifyEnvPasscode(passcode, envPass);
    } else if (store.teacherAuth) {
      valid = verifySecretScrypt(
        passcode,
        store.teacherAuth.passcodeHash,
        store.teacherAuth.passcodeSalt
      );
    } else {
      res.status(409).json({
        error: 'Máy chủ chưa thiết lập mật khẩu giáo viên lần đầu.',
        requiresInitialSetup: true,
      });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'Mật khẩu giáo viên không chính xác.' });
      return;
    }

    const token = signToken({ role: 'teacher' });
    res.json({ token, status: buildServerStatus(store) });
  });

  // Middleware xác thực Giáo viên
  const requireTeacher = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      res.status(401).json({ error: 'Yêu cầu xác thực quyền Giáo viên.' });
      return;
    }
    const store = await ensureLiveStoreLoaded();
    if (store.revokedTokens?.[payload.jti]) {
      res.status(401).json({ error: 'Phiên đăng nhập giáo viên đã đăng xuất. Vui lòng đăng nhập lại.' });
      return;
    }
    if (payload.role !== 'teacher') {
      res.status(403).json({ error: 'Từ chối truy cập: Chức năng này chỉ dành cho Giáo viên.' });
      return;
    }
    req.liveAuth = payload;
    next();
  };

  // Middleware xác thực Học sinh (kiểm tra jti chưa thu hồi + codeVersion + chưa thu hồi mã + chưa hết hạn)
  const requireStudent = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      res.status(401).json({ error: 'Yêu cầu đăng nhập bằng mã truy cập học sinh hợp lệ.' });
      return;
    }
    const store = await ensureLiveStoreLoaded();
    if (store.revokedTokens?.[payload.jti]) {
      res.status(401).json({
        error: 'Phiên đăng nhập đã kết thúc sau khi đăng xuất. Em hãy nhập lại mã truy cập nhé!',
      });
      return;
    }
    if (payload.role !== 'student' || !payload.studentId) {
      res.status(403).json({ error: 'Từ chối truy cập: Phiên làm việc hiện tại không phải học sinh.' });
      return;
    }
    const student = store.students.find((s) => s.id === payload.studentId && !s.archived);
    const auth = store.studentAuth[payload.studentId];
    if (
      !student ||
      !auth ||
      getStudentCodeStatus(auth) !== 'active' ||
      auth.codeVersion !== payload.codeVersion
    ) {
      res.status(401).json({
        error: 'Mã truy cập đã bị thu hồi, hết hạn hoặc phiên làm việc không còn hiệu lực.',
      });
      return;
    }
    req.liveAuth = payload;
    next();
  };

  // Đăng xuất Giáo viên: thu hồi jti hiện tại ở server
  app.post(
    '/api/live/teacher/logout',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const authPayload = req.liveAuth!;
      await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        if (!store.revokedTokens) store.revokedTokens = {};
        store.revokedTokens[authPayload.jti] = authPayload.exp;
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: 'TCH-LIVE',
          action: 'teacher_logout',
          targetId: 'LIVE_SESSION',
          allowed: true,
          detail: 'Giáo viên đăng xuất phiên Live (đã thu hồi token phiên).',
        });
        await persistLiveStore(store);
      });
      res.json({ ok: true });
    }
  );

  // ================== TEACHER LIVE ROUTES ==================

  app.get('/api/live/teacher/state', requireTeacher, async (_req: AuthedRequest, res: Response) => {
    const store = await ensureLiveStoreLoaded();
    res.json({
      mode: 'live',
      activeRole: 'teacher',
      activeStudentId: store.students[0]?.id ?? '',
      activeParentId: '',
      classroom: store.classroom,
      classrooms: store.classrooms,
      students: store.students,
      parentLinks: [],
      disruptions: store.disruptions,
      materials: store.materials,
      questions: store.questions,
      assessments: store.assessments,
      analyses: store.analyses,
      loops: store.loops,
      aiLogs: store.aiLogs,
      surveys: [],
      surveyResponses: [],
      evidencePhotos: [],
      timeRecords: [],
      auditLogs: store.auditLogs,
      customMascots: {},
      soundEnabled: false,
      reducedMotion: false,
      liveCodeSummaries: buildCodeSummaries(store),
      liveLastBackupAt: store.lastBackupAt,
      serverStatus: buildServerStatus(store),
    });
  });

  app.post(
    '/api/live/teacher/classes',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { name, teacherName } = (req.body ?? {}) as { name?: string; teacherName?: string };
      const cleanName = String(name ?? '').trim().slice(0, 40);
      if (!cleanName) {
        res.status(400).json({ error: 'Tên lớp học không được để trống.' });
        return;
      }

      const cls = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const created: Classroom = {
          id: `CLS-${Date.now()}`,
          name: cleanName,
          grade: 'Lớp 5',
          school: store.classroom.school,
          academicYear: store.classroom.academicYear,
          teacherId: 'TCH-LIVE',
          teacherName: String(teacherName ?? store.classroom.teacherName).trim().slice(0, 80),
          assignedSubjects: ['Toán', 'Tiếng Việt', 'Khoa học', 'Lịch sử và Địa lí'],
        };
        store.classrooms.push(created);
        store.classroom = created;
        await persistLiveStore(store);
        return created;
      });
      res.json({ classroom: cls });
    }
  );

  app.post(
    '/api/live/teacher/students',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const body = (req.body ?? {}) as {
        classId?: string;
        students?: Array<{ anonymousCode?: string; fullName?: string }>;
      };

      const rawList = Array.isArray(body.students) ? body.students : [];
      if (rawList.length === 0 || rawList.length > 60) {
        res.status(400).json({ error: 'Danh sách học sinh thêm mỗi lần cần từ 1 đến 60 em.' });
        return;
      }

      const created = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const targetClass =
          store.classrooms.find((c) => c.id === body.classId) ?? store.classroom;
        const added: StudentProfile[] = [];
        const existingCodes = new Set(
          store.students.filter((s) => !s.archived).map((s) => s.anonymousCode.toUpperCase())
        );

        rawList.forEach((item, idx) => {
          const baseIdx = store.students.length + idx + 1;
          const rawCode = String(item.anonymousCode ?? '')
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9_-]/g, '');
          const code =
            rawCode.length >= 3 && !existingCodes.has(rawCode)
              ? rawCode.slice(0, 32)
              : `HS-${targetClass.name.toUpperCase().replace(/[^A-Z0-9]/g, '')}-${String(baseIdx).padStart(2, '0')}`;
          existingCodes.add(code);

          // Hỗ trợ chỉ dùng mã định danh trong giai đoạn thử nghiệm ban đầu
          const cleanName = String(item.fullName ?? '').trim().slice(0, 80) || code;
          const profile: StudentProfile = {
            id: `STU-LIVE-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`,
            anonymousCode: code,
            fullName: cleanName,
            classId: targetClass.id,
            className: targetClass.name,
            loopiPersona: (baseIdx % 2 === 0 ? 'minh_nam' : 'an_nu') as MascotPersona,
            stars: 0,
            puzzlePieces: 0,
            badges: [],
            isDemoData: false,
          };
          store.students.push(profile);
          added.push(profile);
        });

        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: 'TCH-LIVE',
          action: 'students_added',
          targetId: targetClass.id,
          allowed: true,
          detail: `Thêm ${added.length} hồ sơ định danh vào lớp ${targetClass.name}.`,
        });
        await persistLiveStore(store);
        return added;
      });

      res.json({ students: created });
    }
  );

  app.post(
    '/api/live/teacher/students/:studentId/archive',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { studentId } = req.params;
      const ok = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const target = store.students.find((s) => s.id === studentId);
        if (!target) return false;
        target.archived = true;
        if (store.studentAuth[studentId]) {
          store.studentAuth[studentId].accessCodeStatus = 'revoked';
          store.studentAuth[studentId].codeVersion += 1;
        }
        await persistLiveStore(store);
        return true;
      });
      if (!ok) {
        res.status(404).json({ error: 'Không tìm thấy học sinh.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Cấp hoặc cấp lại mã truy cập cá nhân cho 1 học sinh (trả về mã rõ DUY NHẤT 1 LẦN trong response này)
  app.post(
    '/api/live/teacher/students/:studentId/access-code',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { studentId } = req.params;
      const expiresHours = Math.max(
        1,
        Math.min(168, Number((req.body as { expiresHours?: number })?.expiresHours ?? 24))
      );

      const issued = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const stu = store.students.find((s) => s.id === studentId && !s.archived);
        if (!stu) return null;

        const usedPrefixes = new Set(
          Object.values(store.studentAuth).map((a) => a.accessCodePrefix)
        );
        let prefix = randomCodeChars(3);
        while (usedPrefixes.has(prefix)) {
          prefix = randomCodeChars(3);
        }
        const secretPart = randomCodeChars(6);
        const displayCode = `${prefix}-${secretPart}`;
        const { hash, salt } = hashSecretScrypt(normalizeAccessCode(displayCode));
        const nowIso = new Date().toISOString();
        const expiresIso = new Date(Date.now() + expiresHours * 3600 * 1000).toISOString();
        const prevVersion = store.studentAuth[stu.id]?.codeVersion ?? 0;

        store.studentAuth[stu.id] = {
          accessCodePrefix: prefix,
          accessCodeHash: hash,
          accessCodeSalt: salt,
          accessCodeStatus: 'active',
          accessCodeIssuedAt: nowIso,
          accessCodeExpiresAt: expiresIso,
          codeVersion: prevVersion + 1,
          failedAttempts: 0,
        };

        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: 'TCH-LIVE',
          action: 'access_code_issued',
          targetId: stu.anonymousCode,
          allowed: true,
          detail: `Cấp mã truy cập mới (tiền tố ${prefix}, hết hạn ${expiresIso}).`,
        });
        await persistLiveStore(store);

        const result: LiveIssuedCodeResult = {
          studentId: stu.id,
          anonymousCode: stu.anonymousCode,
          fullName: stu.fullName,
          accessCode: displayCode,
          expiresAt: expiresIso,
        };
        return result;
      });

      if (!issued) {
        res.status(404).json({ error: 'Không tìm thấy hồ sơ học sinh.' });
        return;
      }
      res.json({ issued });
    }
  );

  // Cấp mã hàng loạt cho cả lớp (ví dụ 27 học sinh lớp 5A3)
  app.post(
    '/api/live/teacher/classes/:classId/issue-codes',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { classId } = req.params;
      const { onlyMissing = true, expiresHours = 24 } = (req.body ?? {}) as {
        onlyMissing?: boolean;
        expiresHours?: number;
      };
      const ttlHours = Math.max(1, Math.min(168, Number(expiresHours) || 24));

      const issuedList = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const targets = store.students.filter(
          (s) => !s.archived && (classId === 'all' || s.classId === classId)
        );
        const usedPrefixes = new Set(
          Object.values(store.studentAuth).map((a) => a.accessCodePrefix)
        );
        const results: LiveIssuedCodeResult[] = [];
        const nowIso = new Date().toISOString();
        const expiresIso = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();

        for (const stu of targets) {
          const existingStatus = getStudentCodeStatus(store.studentAuth[stu.id]);
          if (onlyMissing && existingStatus === 'active') {
            continue;
          }
          let prefix = randomCodeChars(3);
          while (usedPrefixes.has(prefix)) {
            prefix = randomCodeChars(3);
          }
          usedPrefixes.add(prefix);

          const secretPart = randomCodeChars(6);
          const displayCode = `${prefix}-${secretPart}`;
          const { hash, salt } = hashSecretScrypt(normalizeAccessCode(displayCode));
          const prevVersion = store.studentAuth[stu.id]?.codeVersion ?? 0;

          store.studentAuth[stu.id] = {
            accessCodePrefix: prefix,
            accessCodeHash: hash,
            accessCodeSalt: salt,
            accessCodeStatus: 'active',
            accessCodeIssuedAt: nowIso,
            accessCodeExpiresAt: expiresIso,
            codeVersion: prevVersion + 1,
            failedAttempts: 0,
          };

          results.push({
            studentId: stu.id,
            anonymousCode: stu.anonymousCode,
            fullName: stu.fullName,
            accessCode: displayCode,
            expiresAt: expiresIso,
          });
        }

        if (results.length > 0) {
          appendAuditLog(store, {
            actorRole: 'teacher',
            actorId: 'TCH-LIVE',
            action: 'bulk_codes_issued',
            targetId: classId,
            allowed: true,
            detail: `Cấp mã truy cập cho ${results.length} học sinh.`,
          });
          await persistLiveStore(store);
        }
        return results;
      });

      res.json({ issued: issuedList });
    }
  );

  // Thu hồi mã truy cập học sinh ngay lập tức
  app.post(
    '/api/live/teacher/students/:studentId/revoke-code',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { studentId } = req.params;
      const ok = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const auth = store.studentAuth[studentId];
        if (!auth) return false;
        auth.accessCodeStatus = 'revoked';
        auth.codeVersion += 1;
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: 'TCH-LIVE',
          action: 'access_code_revoked',
          targetId: studentId,
          allowed: true,
          detail: 'Thu hồi mã truy cập học sinh.',
        });
        await persistLiveStore(store);
        return true;
      });
      if (!ok) {
        res.status(404).json({ error: 'Học sinh chưa có mã truy cập.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Giao bài đánh giá chẩn đoán (16 câu gốc TP-01..TP-08 đã duyệt)
  app.post(
    '/api/live/teacher/assign-diagnostic',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const body = (req.body ?? {}) as {
        studentIds?: string[];
        onlyUnassigned?: boolean;
        startDate?: string;
        endDate?: string;
        sessionsMissed?: number;
        lessonTitle?: string;
        disruptionType?: DisruptionRecord['disruptionType'];
        teacherNote?: string;
        knowledgeIds?: KnowledgeId[];
      };

      const rawTargetIds = Array.isArray(body.studentIds) ? body.studentIds : [];
      const kIds = (
        Array.isArray(body.knowledgeIds) && body.knowledgeIds.length > 0
          ? body.knowledgeIds
          : ALL_KNOWLEDGE_IDS
      ).filter((id) => ALL_KNOWLEDGE_IDS.includes(id));

      if (kIds.length === 0) {
        res.status(400).json({ error: 'Cần chọn ít nhất 1 mã kiến thức.' });
        return;
      }

      const assignedCount = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const resolvedIds =
          rawTargetIds.length > 0
            ? rawTargetIds
            : store.students.filter((s) => !s.archived).map((s) => s.id);

        // CHỈ lấy các câu chẩn đoán đã được duyệt (16 câu gốc) — tuyệt đối không đưa câu pending vào
        const diagQuestions = store.questions.filter(
          (q) =>
            q.phase === 'diagnostic' &&
            q.approvalStatus === 'approved' &&
            kIds.includes(q.knowledgeId)
        );

        let count = 0;
        resolvedIds.forEach((stuId, idx) => {
          const stu = store.students.find((s) => s.id === stuId && !s.archived);
          if (!stu) return;

          if (body.onlyUnassigned) {
            const hasExisting = store.assessments.some((a) => a.studentId === stu.id);
            if (hasExisting) return;
          }

          const disId = `DIS-LIVE-${Date.now()}-${idx}`;
          const dis: DisruptionRecord = {
            id: disId,
            studentId: stu.id,
            classId: stu.classId,
            startDate: String(body.startDate ?? new Date().toISOString().slice(0, 10)),
            endDate: String(body.endDate ?? new Date().toISOString().slice(0, 10)),
            sessionsMissed: Math.max(1, Number(body.sessionsMissed ?? 2)),
            subject: 'Toán',
            topic: 'Số thập phân',
            lessonTitle: String(body.lessonTitle ?? 'Đánh giá chẩn đoán Số thập phân (16 câu)').slice(
              0,
              140
            ),
            knowledgeIds: kIds,
            curriculumRequirement: kIds
              .map((k) => `${k}: ${KNOWLEDGE_MAP_BY_ID[k].shortTitle}`)
              .join('; '),
            materialsNote: 'Bộ học liệu đã duyệt trên LearnLoop',
            teacherNote: String(body.teacherNote ?? 'Giao bài kiểm tra chẩn đoán lớp 5A3.').slice(
              0,
              200
            ),
            disruptionType: body.disruptionType ?? 'nghỉ_học',
            createdAt: new Date().toISOString(),
          };

          const asm: DiagnosticAssessment = {
            id: `ASM-LIVE-${Date.now()}-${idx}`,
            studentId: stu.id,
            disruptionId: disId,
            title: `Đánh giá chẩn đoán: ${dis.lessonTitle}`,
            knowledgeIds: kIds,
            questionIds: diagQuestions.map((q) => q.id),
            status: 'assigned',
            responses: [],
            knowledgeBreakdown: [],
            totalCorrect: 0,
            totalQuestions: diagQuestions.length,
            isDemoData: false,
          };

          store.disruptions.unshift(dis);
          // Giữ lại các bài đã nộp trước đó, chỉ thay thế bài chưa nộp nếu giao lại
          store.assessments = [
            asm,
            ...store.assessments.filter((a) => a.studentId !== stu.id || a.status === 'submitted'),
          ];
          count += 1;
        });

        await persistLiveStore(store);
        return count;
      });

      res.json({ assignedCount });
    }
  );

  // Phê duyệt câu hỏi bổ sung (trong livePracticeBank hoặc giáo viên tự tạo)
  app.post(
    '/api/live/teacher/questions/:questionId/approve',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { questionId } = req.params;
      const { approvalStatus = 'approved' } = (req.body ?? {}) as {
        approvalStatus?: ApprovalStatus;
      };
      const ok = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const q = store.questions.find((item) => item.id === questionId);
        if (!q) return false;
        q.approvalStatus = approvalStatus === 'pending' ? 'pending' : 'approved';
        await persistLiveStore(store);
        return true;
      });
      if (!ok) {
        res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Lưu học liệu / câu hỏi mới ở Live
  app.post(
    '/api/live/teacher/questions',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const q = req.body as QuestionItem;
      if (!q || !q.prompt || !ALL_KNOWLEDGE_IDS.includes(q.knowledgeId)) {
        res.status(400).json({ error: 'Dữ liệu câu hỏi chưa hợp lệ.' });
        return;
      }
      await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        store.questions.unshift({ ...q, id: q.id || `Q-CUS-${Date.now()}` });
        await persistLiveStore(store);
      });
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/live/teacher/materials',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { material, draftQuestion, aiLog } = (req.body ?? {}) as {
        material?: LearningMaterial;
        draftQuestion?: QuestionItem;
        aiLog?: AIAuditLog;
      };
      await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        if (material) store.materials.unshift({ ...material, isDemoData: false });
        if (draftQuestion) store.questions.unshift(draftQuestion);
        if (aiLog) store.aiLogs.unshift({ ...aiLog, isDemoData: false });
        await persistLiveStore(store);
      });
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/live/teacher/materials/:materialId/approve',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { materialId } = req.params;
      await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        store.materials = store.materials.map((m) =>
          m.id === materialId ? { ...m, approvalStatus: 'approved' } : m
        );
        await persistLiveStore(store);
      });
      res.json({ ok: true });
    }
  );

  // Giáo viên xác nhận câu tự luận (tính lại breakdown & totalCorrect phía server)
  app.post(
    '/api/live/teacher/assessments/:assessmentId/confirm-essay',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { assessmentId } = req.params;
      const { questionId, confirmedCorrect } = (req.body ?? {}) as {
        questionId?: string;
        confirmedCorrect?: boolean;
      };
      const updated = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const asm = store.assessments.find((a) => a.id === assessmentId);
        if (!asm || !questionId || typeof confirmedCorrect !== 'boolean') return null;

        asm.responses = asm.responses.map((r) =>
          r.questionId === questionId ? { ...r, teacherConfirmedCorrect: confirmedCorrect } : r
        );
        asm.knowledgeBreakdown = computeKnowledgeBreakdown(
          asm.responses,
          asm.knowledgeIds.length > 0 ? asm.knowledgeIds : ALL_KNOWLEDGE_IDS
        );
        asm.totalCorrect = asm.responses.filter(
          (r) => r.isCorrect === true || r.teacherConfirmedCorrect === true
        ).length;
        await persistLiveStore(store);
        return asm;
      });
      if (!updated) {
        res.status(404).json({ error: 'Không tìm thấy bài đánh giá hoặc câu tự luận.' });
        return;
      }
      res.json({ assessment: updated });
    }
  );

  // Lưu bản phân tích AI & bản nháp lộ trình (chờ duyệt)
  app.post(
    '/api/live/teacher/analyses',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { bundle, draftLoop, aiLog } = (req.body ?? {}) as {
        bundle: AIAnalysisBundle;
        draftLoop: LearningLoopPlan;
        aiLog: AIAuditLog;
      };
      if (!bundle || !draftLoop || !aiLog) {
        res.status(400).json({ error: 'Thiếu dữ liệu phân tích hoặc lộ trình dự thảo.' });
        return;
      }
      await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        // Lọc chỉ giữ câu hỏi đã duyệt trong lộ trình thực tế
        const approvedQIds = new Set(
          store.questions.filter((q) => q.approvalStatus === 'approved').map((q) => q.id)
        );
        const sanitizedSteps: LoopTaskStep[] = draftLoop.steps.map((st) => ({
          ...st,
          practiceQuestionIds: st.practiceQuestionIds.filter((id) => approvedQIds.has(id)),
          reassessmentQuestionIds: st.reassessmentQuestionIds.filter((id) => approvedQIds.has(id)),
        }));

        store.analyses = [
          { ...bundle, isDemoData: false },
          ...store.analyses.filter((a) => a.studentId !== bundle.studentId),
        ];
        store.loops = [
          { ...draftLoop, steps: sanitizedSteps, status: 'pending_review', isDemoData: false },
          ...store.loops.filter((l) => l.studentId !== draftLoop.studentId),
        ];
        store.aiLogs.unshift({ ...aiLog, isDemoData: false });
        await persistLiveStore(store);
      });
      res.json({ ok: true });
    }
  );

  // Giáo viên chỉnh sửa, duyệt & phát hành hoặc xác nhận hoàn thành lộ trình
  app.put(
    '/api/live/teacher/loops/:loopId',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { loopId } = req.params;
      const incoming = req.body as Partial<LearningLoopPlan>;

      const result = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const existing = store.loops.find((l) => l.id === loopId);
        if (!existing) return { error: 'Không tìm thấy lộ trình.', status: 404 as const };

        // Không tự động xác nhận hoàn thành khi chưa có đủ minh chứng đánh giá lại
        if (incoming.status === 'completed') {
          const steps = incoming.steps ?? existing.steps;
          const allPassed =
            steps.length > 0 &&
            steps.every(
              (st) =>
                st.practiceCompleted &&
                st.reassessmentCorrect !== undefined &&
                st.reassessmentCorrect >= st.minCorrectRequired
            );
          if (!allPassed) {
            return {
              error:
                'Chưa đủ bằng chứng đạt đánh giá lại ở tất cả trạm để xác nhận hoàn thành vòng lặp.',
              status: 400 as const,
            };
          }
        }

        const approvedQIds = new Set(
          store.questions.filter((q) => q.approvalStatus === 'approved').map((q) => q.id)
        );
        const merged: LearningLoopPlan = {
          ...existing,
          ...incoming,
          id: existing.id,
          studentId: existing.studentId,
          isDemoData: false,
          updatedAt: new Date().toISOString(),
          steps: (incoming.steps ?? existing.steps).map((st, idx) => ({
            ...st,
            order: idx + 1,
            practiceQuestionIds: st.practiceQuestionIds.filter((id) => approvedQIds.has(id)),
            reassessmentQuestionIds: st.reassessmentQuestionIds.filter((id) =>
              approvedQIds.has(id)
            ),
          })),
        };

        store.loops = store.loops.map((l) => (l.id === loopId ? merged : l));
        await persistLiveStore(store);
        return { loop: merged, status: 200 as const };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ loop: result.loop });
    }
  );

  // Xuất sao lưu dữ liệu Live JSON (KHÔNG chứa mật khẩu, mã truy cập bí mật, hash, salt hay token)
  app.get('/api/live/teacher/backup', requireTeacher, async (_req: AuthedRequest, res: Response) => {
    const envelope = await runSerialized(async () => {
      const store = await ensureLiveStoreLoaded();
      const nowIso = new Date().toISOString();
      store.lastBackupAt = nowIso;
      await persistLiveStore(store);

      const env: LiveBackupEnvelope = {
        schemaVersion: 'learnloop-live-v1',
        exportedAt: nowIso,
        instanceId: INSTANCE_ID,
        note: 'Bản sao lưu dữ liệu Live LearnLoop (đã loại bỏ hoàn toàn mật khẩu, mã truy cập bí mật và khóa API).',
        data: {
          classroom: store.classroom,
          classrooms: store.classrooms,
          students: store.students,
          disruptions: store.disruptions,
          materials: store.materials,
          questions: store.questions,
          assessments: store.assessments,
          analyses: store.analyses,
          loops: store.loops,
          aiLogs: store.aiLogs,
          auditLogs: store.auditLogs,
        },
      };
      return env;
    });
    res.json(envelope);
  });

  // Khôi phục dữ liệu Live từ tệp JSON sao lưu (kiểm tra schema + giữ nguyên thông tin xác thực máy chủ)
  app.post('/api/live/teacher/import', requireTeacher, async (req: AuthedRequest, res: Response) => {
    const raw = req.body as Partial<LiveBackupEnvelope>;
    if (
      !raw ||
      raw.schemaVersion !== 'learnloop-live-v1' ||
      !raw.data ||
      !Array.isArray(raw.data.classrooms) ||
      !Array.isArray(raw.data.students) ||
      !Array.isArray(raw.data.assessments) ||
      !Array.isArray(raw.data.loops)
    ) {
      res.status(400).json({
        error: 'Tệp sao lưu Live không đúng định dạng learnloop-live-v1.',
      });
      return;
    }

    const summary = await runSerialized(async () => {
      const current = await ensureLiveStoreLoaded();
      const restored: ServerLiveStore = {
        teacherAuth: current.teacherAuth,
        lastSavedAt: new Date().toISOString(),
        lastBackupAt: raw.exportedAt || current.lastBackupAt,
        classroom: raw.data!.classroom ?? raw.data!.classrooms[0] ?? current.classroom,
        classrooms: raw.data!.classrooms,
        students: raw.data!.students.map((s) => ({ ...s, isDemoData: false })),
        // Giữ lại hash mã truy cập khớp ID nếu có trên server, không bao giờ đọc bí mật từ JSON import
        studentAuth: Object.fromEntries(
          raw
            .data!.students.filter((s) => Boolean(current.studentAuth[s.id]))
            .map((s) => [s.id, current.studentAuth[s.id]])
        ),
        disruptions: Array.isArray(raw.data!.disruptions) ? raw.data!.disruptions : [],
        materials: Array.isArray(raw.data!.materials) ? raw.data!.materials : [],
        questions: Array.isArray(raw.data!.questions)
          ? raw.data!.questions
          : current.questions,
        assessments: raw.data!.assessments.map((a) => ({ ...a, isDemoData: false })),
        analyses: Array.isArray(raw.data!.analyses) ? raw.data!.analyses : [],
        loops: raw.data!.loops.map((l) => ({ ...l, isDemoData: false })),
        aiLogs: Array.isArray(raw.data!.aiLogs) ? raw.data!.aiLogs : [],
        auditLogs: Array.isArray(raw.data!.auditLogs) ? raw.data!.auditLogs : [],
        revokedTokens: current.revokedTokens ?? {},
      };

      // Bổ sung lại 48 câu gốc nếu thiếu
      const qIds = new Set(restored.questions.map((q) => q.id));
      for (const q of [...INITIAL_QUESTION_BANK, ...LIVE_SUPPLEMENTAL_PRACTICE_BANK]) {
        if (!qIds.has(q.id)) restored.questions.push({ ...q });
      }

      appendAuditLog(restored, {
        actorRole: 'teacher',
        actorId: 'TCH-LIVE',
        action: 'live_backup_imported',
        targetId: restored.classroom.id,
        allowed: true,
        detail: `Khôi phục ${restored.students.length} hồ sơ học sinh từ bản sao lưu ${raw.exportedAt ?? ''}.`,
      });
      cachedStore = restored;
      await persistLiveStore(restored);
      return {
        studentCount: restored.students.length,
        assessmentCount: restored.assessments.length,
        loopCount: restored.loops.length,
      };
    });

    res.json({ ok: true, summary });
  });

  // ================== STUDENT LIVE ROUTES ==================

  app.post('/api/live/student/login', async (req: Request, res: Response) => {
    const ip = req.ip || 'local';
    if (!checkLoginRateLimit(`student:${ip}`, 15, 60_000)) {
      res.status(429).json({
        error: 'Thử nhập mã quá nhiều lần. Em hãy đợi 1 phút rồi thử lại nhé!',
      });
      return;
    }

    const { accessCode, className } = (req.body ?? {}) as {
      accessCode?: string;
      className?: string;
    };
    const normalized = normalizeAccessCode(String(accessCode ?? ''));
    if (normalized.length < 6) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ mã truy cập cá nhân do cô giáo cấp.' });
      return;
    }

    const prefix = normalized.slice(0, 3);
    const cleanClassFilter = String(className ?? '').trim().toLowerCase();

    const outcome = await runSerialized(async () => {
      const store = await ensureLiveStoreLoaded();
      const matchedEntry = Object.entries(store.studentAuth).find(
        ([, auth]) => auth.accessCodePrefix === prefix
      );

      if (!matchedEntry) {
        return { ok: false as const, status: 401, error: 'Mã truy cập không đúng. Em kiểm tra lại nhé!' };
      }

      const [studentId, auth] = matchedEntry;
      const stu = store.students.find((s) => s.id === studentId && !s.archived);
      if (!stu) {
        return { ok: false as const, status: 401, error: 'Hồ sơ học sinh không còn hoạt động.' };
      }

      if (cleanClassFilter && stu.className.toLowerCase() !== cleanClassFilter) {
        return {
          ok: false as const,
          status: 403,
          error: `Mã truy cập này không thuộc lớp ${className}.`,
        };
      }

      if (auth.lockedUntil && Date.now() < Date.parse(auth.lockedUntil)) {
        return {
          ok: false as const,
          status: 429,
          error: 'Mã tạm khóa 5 phút do nhập sai nhiều lần. Nhờ cô giáo kiểm tra hoặc cấp mã mới.',
        };
      }

      const codeStatus = getStudentCodeStatus(auth);
      if (codeStatus === 'revoked') {
        return { ok: false as const, status: 401, error: 'Mã truy cập này đã bị cô giáo thu hồi.' };
      }
      if (codeStatus === 'expired') {
        return { ok: false as const, status: 401, error: 'Mã truy cập đã hết hạn sử dụng.' };
      }

      const valid = verifySecretScrypt(normalized, auth.accessCodeHash, auth.accessCodeSalt);
      if (!valid) {
        auth.failedAttempts += 1;
        if (auth.failedAttempts >= 5) {
          auth.lockedUntil = new Date(Date.now() + 5 * 60_000).toISOString();
          auth.failedAttempts = 0;
        }
        await persistLiveStore(store);
        return {
          ok: false as const,
          status: 401,
          error: 'Mã truy cập chưa đúng. Em kiểm tra kỹ từng chữ và số nhé!',
        };
      }

      auth.failedAttempts = 0;
      auth.lockedUntil = undefined;
      await persistLiveStore(store);

      const token = signToken({
        role: 'student',
        studentId: stu.id,
        classId: stu.classId,
        codeVersion: auth.codeVersion,
      });
      return {
        ok: true as const,
        token,
        student: stu,
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ token: outcome.token, student: outcome.student });
  });

  // Đăng xuất Học sinh: thu hồi jti hiện tại trên server
  app.post(
    '/api/live/student/logout',
    requireStudent,
    async (req: AuthedRequest, res: Response) => {
      const authPayload = req.liveAuth!;
      await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        if (!store.revokedTokens) store.revokedTokens = {};
        store.revokedTokens[authPayload.jti] = authPayload.exp;
        await persistLiveStore(store);
      });
      res.json({ ok: true });
    }
  );

  app.get('/api/live/student/me', requireStudent, async (req: AuthedRequest, res: Response) => {
    const studentId = req.liveAuth!.studentId!;
    const store = await ensureLiveStoreLoaded();
    const student = store.students.find((s) => s.id === studentId && !s.archived)!;
    const assessment = store.assessments.find((a) => a.studentId === studentId);
    const rawLoop = store.loops.find((l) => l.studentId === studentId);

    // Học sinh CHỈ thấy lộ trình sau khi giáo viên phê duyệt
    const visibleLoop =
      rawLoop &&
      ['approved', 'in_progress', 'pending_confirmation', 'completed'].includes(rawLoop.status)
        ? rawLoop
        : undefined;

    const neededQuestionIds = new Set<string>();
    assessment?.questionIds.forEach((id) => neededQuestionIds.add(id));
    visibleLoop?.steps.forEach((st) => {
      st.practiceQuestionIds.forEach((id) => neededQuestionIds.add(id));
      st.reassessmentQuestionIds.forEach((id) => neededQuestionIds.add(id));
    });

    // Chẩn đoán & Đánh giá lại KHÔNG bao giờ gửi đáp án/lời giải lên client; luyện tập chỉ gửi câu đã duyệt
    const safeQuestions = store.questions
      .filter((q) => q.approvalStatus === 'approved')
      .filter(
        (q) =>
          neededQuestionIds.has(q.id) || q.phase === 'practice'
      )
      .map((q) => stripQuestionAnswers(q, q.phase === 'practice'));

    res.json({
      classroom: store.classrooms.find((c) => c.id === student.classId) ?? store.classroom,
      student,
      assessment: assessment ?? null,
      loop: visibleLoop ?? null,
      hasPendingTeacherReview: Boolean(rawLoop && !visibleLoop),
      questions: safeQuestions,
    });
  });

  app.put(
    '/api/live/student/persona',
    requireStudent,
    async (req: AuthedRequest, res: Response) => {
      const studentId = req.liveAuth!.studentId!;
      const persona = (req.body as { persona?: MascotPersona })?.persona;
      if (persona !== 'minh_nam' && persona !== 'an_nu') {
        res.status(400).json({ error: 'Nhân vật Loopi không hợp lệ.' });
        return;
      }
      await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const stu = store.students.find((s) => s.id === studentId);
        if (stu) {
          stu.loopiPersona = persona;
          await persistLiveStore(store);
        }
      });
      res.json({ ok: true });
    }
  );

  // Lưu nháp bài chẩn đoán (không chấm điểm công khai trước khi nộp, chống sửa nếu đã nộp)
  app.post(
    '/api/live/student/diagnostic/draft',
    requireStudent,
    async (req: AuthedRequest, res: Response) => {
      const studentId = req.liveAuth!.studentId!;
      const { assessmentId, answers } = (req.body ?? {}) as {
        assessmentId?: string;
        answers?: Array<{ questionId: string; studentAnswer: string; timeSpentSec?: number }>;
      };

      const result = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const asm = store.assessments.find(
          (a) => a.id === assessmentId && a.studentId === studentId
        );
        if (!asm) {
          const belongsToOther = store.assessments.some((a) => a.id === assessmentId);
          return belongsToOther
            ? { error: 'Bạn không có quyền truy cập bài đánh giá của học sinh khác.', status: 403 as const }
            : { error: 'Không tìm thấy bài đánh giá của em.', status: 404 as const };
        }
        if (asm.status === 'submitted') {
          return { error: 'Bài đánh giá đã được nộp trước đó.', status: 409 as const };
        }

        const answerMap = new Map(
          (Array.isArray(answers) ? answers : []).map((a) => [
            String(a.questionId),
            {
              studentAnswer: String(a.studentAnswer ?? '').slice(0, 500),
              timeSpentSec: Math.max(0, Math.min(3600, Number(a.timeSpentSec ?? 15))),
            },
          ])
        );

        asm.status = 'in_progress';
        if (!asm.startedAt) asm.startedAt = new Date().toISOString();
        asm.responses = asm.questionIds.map((qId) => {
          const q = store.questions.find((item) => item.id === qId);
          const ans = answerMap.get(qId);
          return {
            questionId: qId,
            knowledgeId: q?.knowledgeId ?? 'TP-01',
            studentAnswer: ans?.studentAnswer ?? '',
            isBlank: !(ans?.studentAnswer ?? '').trim(),
            isCorrect: null,
            needsTeacherReview: false,
            timeSpentSec: ans?.timeSpentSec ?? 15,
          };
        });
        await persistLiveStore(store);
        return { ok: true, status: 200 as const };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Nộp bài chẩn đoán: CHẤM ĐIỂM BẰNG QUY TẮC TẠI SERVER + CHỐNG NỘP TRÙNG (409)
  app.post(
    '/api/live/student/diagnostic/submit',
    requireStudent,
    async (req: AuthedRequest, res: Response) => {
      const studentId = req.liveAuth!.studentId!;
      const { assessmentId, answers } = (req.body ?? {}) as {
        assessmentId?: string;
        answers?: Array<{ questionId: string; studentAnswer: string; timeSpentSec?: number }>;
      };

      const result = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const asm = store.assessments.find(
          (a) => a.id === assessmentId && a.studentId === studentId
        );
        if (!asm) {
          const belongsToOther = store.assessments.some((a) => a.id === assessmentId);
          return belongsToOther
            ? { error: 'Bạn không có quyền nộp bài đánh giá của học sinh khác.', status: 403 as const }
            : { error: 'Không tìm thấy bài đánh giá của em.', status: 404 as const };
        }
        if (asm.status === 'submitted') {
          return {
            error: 'Bài đánh giá chẩn đoán này đã được nộp trước đó nên không thể nộp lại.',
            status: 409 as const,
          };
        }

        const answerMap = new Map(
          (Array.isArray(answers) ? answers : []).map((a) => [
            String(a.questionId),
            {
              studentAnswer: String(a.studentAnswer ?? '').slice(0, 500),
              timeSpentSec: Math.max(0, Math.min(3600, Number(a.timeSpentSec ?? 15))),
            },
          ])
        );

        const gradedResponses: QuestionResponse[] = asm.questionIds
          .map((qId) => store.questions.find((q) => q.id === qId))
          .filter((q): q is QuestionItem => Boolean(q))
          .map((q) => {
            const ans = answerMap.get(q.id);
            return gradeSingleQuestion(q, ans?.studentAnswer ?? '', ans?.timeSpentSec ?? 15);
          });

        const kIds = asm.knowledgeIds.length > 0 ? asm.knowledgeIds : ALL_KNOWLEDGE_IDS;
        const breakdown = computeKnowledgeBreakdown(gradedResponses, kIds);
        const totalCorrect = gradedResponses.filter((r) => r.isCorrect === true).length;

        asm.status = 'submitted';
        asm.responses = gradedResponses;
        asm.knowledgeBreakdown = breakdown;
        asm.totalCorrect = totalCorrect;
        asm.totalQuestions = gradedResponses.length;
        asm.submittedAt = new Date().toISOString();

        const stu = store.students.find((s) => s.id === studentId);
        if (stu) {
          stu.stars += 4;
          if (!stu.badges.includes('Nhà thám hiểm tri thức')) {
            stu.badges.push('Nhà thám hiểm tri thức');
          }
        }

        await persistLiveStore(store);
        return { assessment: asm, student: stu, status: 200 as const };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ assessment: result.assessment, student: result.student });
    }
  );

  // Hoàn thành luyện tập 1 trạm trong lộ trình đã duyệt (chấm tại server)
  app.post(
    '/api/live/student/practice/complete',
    requireStudent,
    async (req: AuthedRequest, res: Response) => {
      const studentId = req.liveAuth!.studentId!;
      const { loopId, stepId, answers } = (req.body ?? {}) as {
        loopId?: string;
        stepId?: string;
        answers?: Array<{ questionId: string; studentAnswer: string; timeSpentSec?: number }>;
      };

      const result = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const loop = store.loops.find((l) => l.id === loopId && l.studentId === studentId);
        if (!loop) {
          const belongsToOther = store.loops.some((l) => l.id === loopId);
          return belongsToOther
            ? { error: 'Bạn không có quyền truy cập lộ trình của học sinh khác.', status: 403 as const }
            : { error: 'Lộ trình chưa được giáo viên duyệt.', status: 403 as const };
        }
        if (!['approved', 'in_progress', 'pending_confirmation'].includes(loop.status)) {
          return { error: 'Lộ trình chưa được giáo viên duyệt.', status: 403 as const };
        }
        const step = loop.steps.find((st) => st.id === stepId);
        if (!step) {
          return { error: 'Không tìm thấy trạm luyện tập trong lộ trình.', status: 404 as const };
        }

        const answerMap = new Map(
          (Array.isArray(answers) ? answers : []).map((a) => [
            String(a.questionId),
            {
              studentAnswer: String(a.studentAnswer ?? '').slice(0, 500),
              timeSpentSec: Math.max(0, Math.min(3600, Number(a.timeSpentSec ?? 15))),
            },
          ])
        );

        const graded = step.practiceQuestionIds
          .map((qId) => store.questions.find((q) => q.id === qId && q.approvalStatus === 'approved'))
          .filter((q): q is QuestionItem => Boolean(q))
          .map((q) => {
            const ans = answerMap.get(q.id);
            return gradeSingleQuestion(q, ans?.studentAnswer ?? '', ans?.timeSpentSec ?? 15);
          });

        const correct = graded.filter((r) => r.isCorrect === true).length;
        step.practiceCompleted = true;
        step.practiceCorrect = correct;
        step.practiceTotal = graded.length;
        loop.status = 'in_progress';
        loop.updatedAt = new Date().toISOString();
        loop.history.push({
          timestamp: new Date().toISOString(),
          actorRole: 'student',
          action: 'Hoàn thành luyện tập',
          detail: `Trạm ${step.knowledgeId}: ${correct}/${graded.length} câu đúng`,
        });

        const stu = store.students.find((s) => s.id === studentId);
        if (stu) {
          stu.stars += 3;
          if (!stu.badges.includes('Chiến binh kiên trì')) {
            stu.badges.push('Chiến binh kiên trì');
          }
        }

        await persistLiveStore(store);
        return { loop, student: stu, status: 200 as const };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ loop: result.loop, student: result.student });
    }
  );

  // Nộp bài đánh giá lại 1 trạm (câu tương đương mới — chấm tại server, KHÔNG tự hoàn thành vòng lặp)
  app.post(
    '/api/live/student/reassessment/submit',
    requireStudent,
    async (req: AuthedRequest, res: Response) => {
      const studentId = req.liveAuth!.studentId!;
      const { loopId, stepId, answers } = (req.body ?? {}) as {
        loopId?: string;
        stepId?: string;
        answers?: Array<{ questionId: string; studentAnswer: string; timeSpentSec?: number }>;
      };

      const result = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const loop = store.loops.find((l) => l.id === loopId && l.studentId === studentId);
        if (!loop) {
          const belongsToOther = store.loops.some((l) => l.id === loopId);
          return belongsToOther
            ? { error: 'Bạn không có quyền nộp đánh giá lại cho học sinh khác.', status: 403 as const }
            : { error: 'Lộ trình chưa được giáo viên duyệt.', status: 403 as const };
        }
        if (!['approved', 'in_progress', 'pending_confirmation'].includes(loop.status)) {
          return { error: 'Lộ trình chưa được giáo viên duyệt.', status: 403 as const };
        }
        const step = loop.steps.find((st) => st.id === stepId);
        if (!step) {
          return { error: 'Không tìm thấy trạm đánh giá lại.', status: 404 as const };
        }
        if (!step.practiceCompleted) {
          return {
            error: 'Em cần hoàn thành phần luyện tập của trạm này trước khi làm đánh giá lại.',
            status: 400 as const,
          };
        }

        const answerMap = new Map(
          (Array.isArray(answers) ? answers : []).map((a) => [
            String(a.questionId),
            {
              studentAnswer: String(a.studentAnswer ?? '').slice(0, 500),
              timeSpentSec: Math.max(0, Math.min(3600, Number(a.timeSpentSec ?? 15))),
            },
          ])
        );

        const graded = step.reassessmentQuestionIds
          .map((qId) => store.questions.find((q) => q.id === qId && q.approvalStatus === 'approved'))
          .filter((q): q is QuestionItem => Boolean(q))
          .map((q) => {
            const ans = answerMap.get(q.id);
            return gradeSingleQuestion(q, ans?.studentAnswer ?? '', ans?.timeSpentSec ?? 15);
          });

        const correct = graded.filter((r) => r.isCorrect === true).length;
        step.reassessmentResponses = graded;
        step.reassessmentCorrect = correct;
        step.reassessmentTotal = graded.length;

        const allPassed = loop.steps.every(
          (st) =>
            st.reassessmentCorrect !== undefined &&
            st.reassessmentCorrect >= st.minCorrectRequired
        );

        loop.status = allPassed ? 'pending_confirmation' : 'in_progress';
        loop.updatedAt = new Date().toISOString();
        loop.history.push({
          timestamp: new Date().toISOString(),
          actorRole: 'student',
          action: `Đánh giá lại trạm ${step.knowledgeId}`,
          detail: `Đạt ${correct}/${graded.length} câu tương đương mới`,
        });

        const stu = store.students.find((s) => s.id === studentId);
        if (stu) {
          stu.stars += 5;
          stu.puzzlePieces += 1;
          if (allPassed && !stu.badges.includes('Bắt nhịp thành công')) {
            stu.badges.push('Bắt nhịp thành công');
          }
          if (
            correct === graded.length &&
            !stu.badges.includes('Người chinh phục thử thách')
          ) {
            stu.badges.push('Người chinh phục thử thách');
          }
        }

        await persistLiveStore(store);
        return { loop, student: stu, status: 200 as const };
      });

      if ('error' in result) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ loop: result.loop, student: result.student });
    }
  );

  // Khóa truy cập Không gian Phụ huynh trong chế độ Live (chưa mở xác thực liên kết phụ huynh)
  app.all('/api/live/parent*', (_req: Request, res: Response) => {
    res.status(403).json({
      error:
        'Không gian Phụ huynh hiện tạm khóa ở chế độ Live vì chưa có cơ chế xác thực và liên kết hồ sơ phụ huynh an toàn.',
    });
  });

  // Trả JSON 404/401 rõ ràng cho mọi route /api/live/* không hợp lệ (không rơi về HTML SPA)
  app.all('/api/live/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Đường dẫn API Live không tồn tại.' });
  });
}

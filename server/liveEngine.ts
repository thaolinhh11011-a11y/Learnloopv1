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
  LiveParentAccountSummary,
  LiveParentIssuedCodeResult,
  LiveServerStatus,
  LiveStudentCodeSummary,
  LiveTeacherAccountSummary,
  LoopTaskStep,
  MascotPersona,
  QuestionItem,
  QuestionResponse,
  StudentProfile,
  SystemAuditLog,
} from '../src/types/learnloop';

const LIVE_DATA_DIR =
  process.env.LEARNLOOP_LIVE_DATA_DIR?.trim() || path.resolve(process.cwd(), '.learnloop-live-data');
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
  scryptN?: number;
  accessCodeStatus: 'active' | 'revoked' | 'disabled';
  accessCodeIssuedAt: string;
  accessCodeExpiresAt: string;
  codeVersion: number;
  failedAttempts: number;
  lockedUntil?: string;
}

interface ServerTeacherAccount {
  id: string;
  username: string;
  displayName: string;
  assignedClassIds: string[];
  passwordHash: string;
  passwordSalt: string;
  scryptN?: number;
  status: 'active' | 'disabled';
  isPrimary?: boolean;
  tokenVersion: number;
  failedAttempts: number;
  lockedUntil?: string;
  createdAt: string;
  updatedAt: string;
}

interface ServerParentAccount {
  id: string;
  parentCode: string;
  parentName: string;
  relationship: string;
  studentId: string;
  classId: string;
  status: 'active' | 'disabled' | 'revoked';
  accessCodePrefix?: string;
  accessCodeHash?: string;
  accessCodeSalt?: string;
  scryptN?: number;
  accessCodeIssuedAt?: string;
  accessCodeExpiresAt?: string;
  codeVersion: number;
  failedAttempts: number;
  lockedUntil?: string;
  allowViewAssessment: boolean;
  allowViewLoop: boolean;
  allowViewTeacherComment: boolean;
  createdAt: string;
  updatedAt: string;
}

interface ServerLiveStore {
  teacherAuth?: {
    passcodeHash: string;
    passcodeSalt: string;
    scryptN?: number;
    updatedAt: string;
  };
  teacherAccounts?: ServerTeacherAccount[];
  parentAccounts?: ServerParentAccount[];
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
  role: 'teacher' | 'student' | 'parent';
  teacherId?: string;
  assignedClassIds?: string[];
  tokenVersion?: number;
  parentId?: string;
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

function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
}

function hashSecretScrypt(
  secret: string,
  saltHex?: string
): { hash: string; salt: string; scryptN: number } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const scryptN = 16384;
  const derived = crypto.scryptSync(secret, salt, 32, { N: scryptN, r: 8, p: 1 });
  return { hash: derived.toString('hex'), salt, scryptN };
}

function verifySecretScrypt(
  secret: string,
  expectedHashHex: string,
  saltHex: string,
  scryptN = 4096
): boolean {
  if (!expectedHashHex || !saltHex) return false;
  const derived = crypto.scryptSync(secret, saltHex, 32, { N: scryptN, r: 8, p: 1 });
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
    teacherAccounts: [],
    parentAccounts: [],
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
      if (!parsed.teacherAccounts || !Array.isArray(parsed.teacherAccounts)) {
        parsed.teacherAccounts = [];
      }
      if (!parsed.parentAccounts || !Array.isArray(parsed.parentAccounts)) {
        parsed.parentAccounts = [];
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
  if (auth.accessCodeStatus === 'disabled') return 'disabled';
  if (Date.now() > Date.parse(auth.accessCodeExpiresAt)) return 'expired';
  return 'active';
}

function getParentCodeStatus(parent?: ServerParentAccount): LiveAccessCodeStatus {
  if (!parent || !parent.accessCodeHash) return 'none';
  if (parent.status === 'revoked') return 'revoked';
  if (parent.status === 'disabled') return 'disabled';
  if (parent.accessCodeExpiresAt && Date.now() > Date.parse(parent.accessCodeExpiresAt)) {
    return 'expired';
  }
  return 'active';
}

function buildCodeSummaries(
  store: ServerLiveStore,
  allowedClassIds?: Set<string>
): Record<string, LiveStudentCodeSummary> {
  const summaries: Record<string, LiveStudentCodeSummary> = {};
  for (const stu of store.students) {
    if (allowedClassIds && !allowedClassIds.has(stu.classId)) continue;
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

function buildParentSummaries(
  store: ServerLiveStore,
  allowedClassIds?: Set<string>
): LiveParentAccountSummary[] {
  const list = store.parentAccounts ?? [];
  return list
    .filter((p) => (!allowedClassIds || allowedClassIds.has(p.classId)))
    .map((p) => {
      const stu = store.students.find((s) => s.id === p.studentId);
      const cls = store.classrooms.find((c) => c.id === p.classId);
      return {
        id: p.id,
        parentCode: p.parentCode,
        parentName: p.parentName,
        relationship: p.relationship,
        studentId: p.studentId,
        studentAnonymousCode: stu?.anonymousCode ?? p.studentId,
        studentFullName: stu?.fullName ?? 'Học sinh đã lưu trữ',
        classId: p.classId,
        className: cls?.name ?? stu?.className ?? store.classroom.name,
        status: p.status,
        accessCodePrefix: p.accessCodePrefix,
        accessCodeStatus: getParentCodeStatus(p),
        accessCodeIssuedAt: p.accessCodeIssuedAt,
        accessCodeExpiresAt: p.accessCodeExpiresAt,
        allowViewAssessment: p.allowViewAssessment,
        allowViewLoop: p.allowViewLoop,
        allowViewTeacherComment: p.allowViewTeacherComment,
      };
    });
}

function toTeacherSummary(t: ServerTeacherAccount): LiveTeacherAccountSummary {
  return {
    id: t.id,
    username: t.username,
    displayName: t.displayName,
    assignedClassIds: t.assignedClassIds,
    status: t.status,
    isPrimary: t.isPrimary,
    createdAt: t.createdAt,
    updatedAt: t.updatedAt,
  };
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
  const activeAccounts = (store.teacherAccounts ?? []).filter((t) => t.status === 'active');
  const hasAccounts = activeAccounts.length > 0;
  const hasLegacyPasscode = Boolean(store.teacherAuth?.passcodeHash);
  const hasPasscode = Boolean(envPass || hasAccounts || hasLegacyPasscode);
  return {
    mode: 'express_live',
    instanceId: INSTANCE_ID,
    bootedAt: BOOTED_AT,
    lastSavedAt: store.lastSavedAt,
    lastBackupAt: store.lastBackupAt,
    teacherPasscodeConfigured: hasPasscode,
    requiresInitialSetup: !hasPasscode,
    hasLegacyPasscodeOnly: !hasAccounts && Boolean(envPass || hasLegacyPasscode),
    teacherAccountsCount: activeAccounts.length,
    studentCount: store.students.filter((s) => !s.archived).length,
    parentCount: (store.parentAccounts ?? []).filter((p) => p.status !== 'revoked').length,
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

function resolveTeacherContext(
  store: ServerLiveStore,
  payload: TokenPayload
): {
  valid: boolean;
  teacherId: string;
  displayName: string;
  isPrimary: boolean;
  assignedClassIds: Set<string>;
  account?: ServerTeacherAccount;
} {
  const allActiveClassIds = store.classrooms.filter((c) => !c.archived).map((c) => c.id);
  const accounts = store.teacherAccounts ?? [];
  const matchedAccount = payload.teacherId
    ? accounts.find((t) => t.id === payload.teacherId)
    : undefined;

  if (matchedAccount) {
    if (matchedAccount.status !== 'active') {
      return {
        valid: false,
        teacherId: matchedAccount.id,
        displayName: '',
        isPrimary: false,
        assignedClassIds: new Set(),
      };
    }
    if ((payload.tokenVersion ?? 1) !== matchedAccount.tokenVersion) {
      return {
        valid: false,
        teacherId: matchedAccount.id,
        displayName: '',
        isPrimary: false,
        assignedClassIds: new Set(),
      };
    }
    return {
      valid: true,
      teacherId: matchedAccount.id,
      displayName: matchedAccount.displayName,
      isPrimary: Boolean(matchedAccount.isPrimary),
      assignedClassIds: new Set(
        matchedAccount.isPrimary
          ? Array.from(new Set([...matchedAccount.assignedClassIds, ...allActiveClassIds]))
          : matchedAccount.assignedClassIds
      ),
      account: matchedAccount,
    };
  }

  const hasLegacyOrEnv = Boolean(store.teacherAuth || process.env.LIVE_TEACHER_PASSCODE?.trim());
  if (
    hasLegacyOrEnv &&
    (!payload.teacherId || payload.teacherId === 'TCH-LEGACY-LIVE' || payload.teacherId === 'TCH-5A3-LIVE')
  ) {
    return {
      valid: true,
      teacherId: payload.teacherId || 'TCH-5A3-LIVE',
      displayName: store.classroom.teacherName,
      isPrimary: true,
      assignedClassIds: new Set(allActiveClassIds),
    };
  }

  return {
    valid: false,
    teacherId: payload.teacherId || '',
    displayName: '',
    isPrimary: false,
    assignedClassIds: new Set(),
  };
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
  if (payload.role === 'teacher') {
    const ctx = resolveTeacherContext(store, payload);
    if (!ctx.valid) {
      return { valid: false, reason: 'invalid' };
    }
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
  if (payload.role === 'parent') {
    const parent = (store.parentAccounts ?? []).find((p) => p.id === payload.parentId);
    const stu = store.students.find((s) => s.id === payload.studentId && !s.archived);
    if (
      !parent ||
      !stu ||
      parent.studentId !== stu.id ||
      getParentCodeStatus(parent) !== 'active' ||
      parent.codeVersion !== payload.codeVersion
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

  // 2. Thiết lập tài khoản & mật khẩu Giáo viên lần đầu (chỉ mở 1 lần khi chưa có cấu hình)
  app.post('/api/live/teacher/setup-passcode', async (req: Request, res: Response) => {
    const callerAuth = await inspectBearerAuth(req);
    if (callerAuth.valid && callerAuth.payload.role !== 'teacher') {
      res.status(403).json({
        error: 'Học sinh hoặc phụ huynh không được phép thiết lập tài khoản giáo viên.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      username?: string;
      displayName?: string;
      passcode?: string;
      password?: string;
    };
    const secret = String(body.password ?? body.passcode ?? '').trim();
    const rawUsername = normalizeUsername(String(body.username ?? ''));
    const username = rawUsername.length >= 3 ? rawUsername : 'gv5a3';
    const displayName = String(body.displayName ?? '').trim().slice(0, 80);

    if (body.username !== undefined && rawUsername.length < 3) {
      res.status(400).json({ error: 'Tên tài khoản giáo viên cần dài từ 3 đến 32 ký tự (chữ, số, . _ -).' });
      return;
    }
    if (secret.length < 6 || secret.length > 64) {
      res.status(400).json({ error: 'Mật khẩu giáo viên cần dài từ 6 đến 64 ký tự.' });
      return;
    }

    try {
      const result = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        if (
          process.env.LIVE_TEACHER_PASSCODE?.trim() ||
          store.teacherAuth?.passcodeHash ||
          (store.teacherAccounts && store.teacherAccounts.length > 0)
        ) {
          return { conflict: true as const };
        }
        const { hash, salt, scryptN } = hashSecretScrypt(secret);
        const nowIso = new Date().toISOString();
        const assignedClassIds = store.classrooms.filter((c) => !c.archived).map((c) => c.id);
        const resolvedDisplayName = displayName || store.classroom.teacherName;
        const account: ServerTeacherAccount = {
          id: 'TCH-5A3-LIVE',
          username,
          displayName: resolvedDisplayName,
          assignedClassIds,
          passwordHash: hash,
          passwordSalt: salt,
          scryptN,
          status: 'active',
          isPrimary: true,
          tokenVersion: 1,
          failedAttempts: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.teacherAccounts = [account];
        store.classroom.teacherName = resolvedDisplayName;
        store.classrooms = store.classrooms.map((c) =>
          c.teacherId === 'TCH-5A3-LIVE' ? { ...c, teacherName: resolvedDisplayName } : c
        );
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: account.id,
          action: 'teacher_account_claimed',
          targetId: 'LIVE_SERVER',
          allowed: true,
          detail: `Giáo viên thiết lập tài khoản Live lần đầu (${account.username}).`,
        });
        await persistLiveStore(store);
        const token = signToken({
          role: 'teacher',
          teacherId: account.id,
          assignedClassIds: account.assignedClassIds,
          tokenVersion: account.tokenVersion,
        });
        return { conflict: false as const, token, status: buildServerStatus(store), teacher: toTeacherSummary(account) };
      });

      if (result.conflict) {
        res.status(409).json({
          error: 'Tài khoản giáo viên đã được thiết lập trước đó. Vui lòng đăng nhập.',
        });
        return;
      }
      res.json({ token: result.token, status: result.status, teacher: result.teacher });
    } catch {
      res.status(500).json({ error: 'Không thể thiết lập tài khoản giáo viên.' });
    }
  });

  // 3. Đăng nhập Giáo viên (hỗ trợ tài khoản + mật khẩu riêng và giữ tương thích LIVE_TEACHER_PASSCODE)
  app.post('/api/live/teacher/login', async (req: Request, res: Response) => {
    const ip = req.ip || 'local';
    if (!checkLoginRateLimit(`teacher:${ip}`, 10, 5 * 60_000)) {
      res.status(429).json({
        error: 'Thử đăng nhập sai quá nhiều lần. Vui lòng đợi ít phút rồi thử lại.',
      });
      return;
    }

    const body = (req.body ?? {}) as {
      username?: string;
      password?: string;
      passcode?: string;
    };
    const secret = String(body.password ?? body.passcode ?? '').trim();
    const rawUsername = normalizeUsername(String(body.username ?? ''));

    if (!secret) {
      res.status(400).json({ error: 'Vui lòng nhập mật khẩu giáo viên.' });
      return;
    }

    const outcome = await runSerialized(async () => {
      const store = await ensureLiveStoreLoaded();
      const envPass = process.env.LIVE_TEACHER_PASSCODE?.trim();
      const envUser = normalizeUsername(process.env.LIVE_TEACHER_USERNAME?.trim() || '');
      const accounts = store.teacherAccounts ?? [];

      // Ưu tiên tài khoản giáo viên trong hệ thống nếu có nhập username
      if (rawUsername && accounts.length > 0) {
        const account = accounts.find((t) => t.username === rawUsername);
        if (!account) {
          // Cho phép đăng nhập bằng envPass nếu khớp envUser
          if (envPass && (!envUser || envUser === rawUsername) && verifyEnvPasscode(secret, envPass)) {
            const allIds = store.classrooms.filter((c) => !c.archived).map((c) => c.id);
            const token = signToken({
              role: 'teacher',
              teacherId: 'TCH-5A3-LIVE',
              assignedClassIds: allIds,
              tokenVersion: 1,
            });
            return { ok: true as const, token, status: buildServerStatus(store) };
          }
          return { ok: false as const, status: 401, error: 'Tài khoản hoặc mật khẩu giáo viên không chính xác.' };
        }

        if (account.status === 'disabled') {
          return { ok: false as const, status: 403, error: 'Tài khoản giáo viên này đã bị vô hiệu hóa.' };
        }
        if (account.lockedUntil && Date.now() < Date.parse(account.lockedUntil)) {
          return {
            ok: false as const,
            status: 429,
            error: 'Tài khoản tạm khóa 5 phút do nhập sai mật khẩu nhiều lần.',
          };
        }

        const matchesEnvOverride =
          Boolean(account.isPrimary && envPass && (!envUser || envUser === account.username) && verifyEnvPasscode(secret, envPass));
        const matchesAccountHash = verifySecretScrypt(
          secret,
          account.passwordHash,
          account.passwordSalt,
          account.scryptN ?? 16384
        );

        if (!matchesEnvOverride && !matchesAccountHash) {
          account.failedAttempts += 1;
          if (account.failedAttempts >= 5) {
            account.lockedUntil = new Date(Date.now() + 5 * 60_000).toISOString();
            account.failedAttempts = 0;
          }
          appendAuditLog(store, {
            actorRole: 'teacher',
            actorId: account.id,
            action: 'teacher_login_failed',
            targetId: account.username,
            allowed: false,
            detail: 'Đăng nhập giáo viên sai mật khẩu.',
          });
          await persistLiveStore(store);
          return { ok: false as const, status: 401, error: 'Tài khoản hoặc mật khẩu giáo viên không chính xác.' };
        }

        account.failedAttempts = 0;
        account.lockedUntil = undefined;
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: account.id,
          action: 'teacher_login_success',
          targetId: account.username,
          allowed: true,
          detail: `Giáo viên ${account.username} đăng nhập phiên Live.`,
        });
        await persistLiveStore(store);

        const token = signToken({
          role: 'teacher',
          teacherId: account.id,
          assignedClassIds: account.assignedClassIds,
          tokenVersion: account.tokenVersion,
        });
        return { ok: true as const, token, status: buildServerStatus(store), teacher: toTeacherSummary(account) };
      }

      // Hỗ trợ kiểm tra env passcode hoặc legacy teacherAuth (hoặc trường hợp chỉ nhập mật khẩu khi mới có 1 tài khoản primary)
      if (envPass) {
        if (envUser && rawUsername && rawUsername !== envUser) {
          return { ok: false as const, status: 401, error: 'Tài khoản hoặc mật khẩu giáo viên không chính xác.' };
        }
        if (!verifyEnvPasscode(secret, envPass)) {
          return { ok: false as const, status: 401, error: 'Mật khẩu giáo viên không chính xác.' };
        }
        const allIds = store.classrooms.filter((c) => !c.archived).map((c) => c.id);
        const token = signToken({
          role: 'teacher',
          teacherId: 'TCH-5A3-LIVE',
          assignedClassIds: allIds,
          tokenVersion: 1,
        });
        return { ok: true as const, token, status: buildServerStatus(store) };
      }

      if (accounts.length > 0 && !rawUsername) {
        return {
          ok: false as const,
          status: 400,
          error: 'Vui lòng nhập đầy đủ Tên tài khoản và Mật khẩu giáo viên.',
        };
      }

      if (store.teacherAuth) {
        const valid = verifySecretScrypt(
          secret,
          store.teacherAuth.passcodeHash,
          store.teacherAuth.passcodeSalt,
          store.teacherAuth.scryptN ?? 4096
        );
        if (!valid) {
          return { ok: false as const, status: 401, error: 'Mật khẩu giáo viên không chính xác.' };
        }
        const allIds = store.classrooms.filter((c) => !c.archived).map((c) => c.id);
        const token = signToken({
          role: 'teacher',
          teacherId: 'TCH-5A3-LIVE',
          assignedClassIds: allIds,
          tokenVersion: 1,
        });
        return { ok: true as const, token, status: buildServerStatus(store) };
      }

      return {
        ok: false as const,
        status: 409,
        requiresInitialSetup: true,
        error: 'Máy chủ chưa thiết lập tài khoản giáo viên lần đầu.',
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({
        error: outcome.error,
        requiresInitialSetup: outcome.requiresInitialSetup,
      });
      return;
    }
    res.json({ token: outcome.token, status: outcome.status, teacher: outcome.teacher });
  });

  // Middleware xác thực Giáo viên (kiểm tra jti + trạng thái tài khoản + tokenVersion)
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
    const ctx = resolveTeacherContext(store, payload);
    if (!ctx.valid) {
      res.status(401).json({ error: 'Phiên giáo viên đã hết hiệu lực hoặc tài khoản đã thay đổi mật khẩu/bị khóa.' });
      return;
    }
    req.liveAuth = payload;
    next();
  };

  // Middleware xác thực Học sinh (kiểm tra jti chưa thu hồi + codeVersion + active + chưa hết hạn)
  const requireStudent = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      res.status(401).json({ error: 'Yêu cầu đăng nhập bằng mã định danh và mã truy cập học sinh hợp lệ.' });
      return;
    }
    const store = await ensureLiveStoreLoaded();
    if (store.revokedTokens?.[payload.jti]) {
      res.status(401).json({
        error: 'Phiên đăng nhập đã kết thúc sau khi đăng xuất. Em hãy đăng nhập lại nhé!',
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
        error: 'Mã truy cập đã bị thu hồi, tạm khóa, hết hạn hoặc phiên làm việc không còn hiệu lực.',
      });
      return;
    }
    req.liveAuth = payload;
    next();
  };

  // Middleware xác thực Phụ huynh (chỉ đọc hồ sơ học sinh đã liên kết)
  const requireParent = async (req: AuthedRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req);
    const payload = token ? verifyToken(token) : null;
    if (!payload) {
      res.status(401).json({ error: 'Yêu cầu đăng nhập bằng mã truy cập phụ huynh hợp lệ.' });
      return;
    }
    const store = await ensureLiveStoreLoaded();
    if (store.revokedTokens?.[payload.jti]) {
      res.status(401).json({ error: 'Phiên đăng nhập phụ huynh đã kết thúc sau khi đăng xuất.' });
      return;
    }
    if (payload.role !== 'parent' || !payload.parentId || !payload.studentId) {
      res.status(403).json({ error: 'Từ chối truy cập: Phiên làm việc hiện tại không phải phụ huynh.' });
      return;
    }
    const parent = (store.parentAccounts ?? []).find((p) => p.id === payload.parentId);
    const student = store.students.find((s) => s.id === payload.studentId && !s.archived);
    if (
      !parent ||
      !student ||
      parent.studentId !== student.id ||
      getParentCodeStatus(parent) !== 'active' ||
      parent.codeVersion !== payload.codeVersion
    ) {
      res.status(401).json({
        error: 'Mã truy cập phụ huynh đã bị thu hồi, tạm khóa, hết hạn hoặc liên kết không còn hiệu lực.',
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
          actorId: authPayload.teacherId || 'TCH-LIVE',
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

  // Đổi mật khẩu giáo viên an toàn (thu hồi phiên cũ, trả về token mới)
  app.post(
    '/api/live/teacher/change-password',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const authPayload = req.liveAuth!;
      const { currentPassword, newPassword, newUsername } = (req.body ?? {}) as {
        currentPassword?: string;
        newPassword?: string;
        newUsername?: string;
      };
      const cur = String(currentPassword ?? '').trim();
      const next = String(newPassword ?? '').trim();

      if (!cur || next.length < 6 || next.length > 64) {
        res.status(400).json({ error: 'Mật khẩu mới cần dài từ 6 đến 64 ký tự và phải nhập mật khẩu hiện tại.' });
        return;
      }
      if (cur === next) {
        res.status(400).json({ error: 'Mật khẩu mới cần khác mật khẩu hiện tại.' });
        return;
      }

      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, authPayload);
        const envPass = process.env.LIVE_TEACHER_PASSCODE?.trim();

        if (ctx.account) {
          const matchesCur =
            verifySecretScrypt(cur, ctx.account.passwordHash, ctx.account.passwordSalt, ctx.account.scryptN ?? 16384) ||
            Boolean(ctx.account.isPrimary && envPass && verifyEnvPasscode(cur, envPass));
          if (!matchesCur) {
            return { ok: false as const, status: 401, error: 'Mật khẩu hiện tại chưa chính xác.' };
          }
          const { hash, salt, scryptN } = hashSecretScrypt(next);
          ctx.account.passwordHash = hash;
          ctx.account.passwordSalt = salt;
          ctx.account.scryptN = scryptN;
          ctx.account.tokenVersion += 1;
          ctx.account.updatedAt = new Date().toISOString();

          if (!store.revokedTokens) store.revokedTokens = {};
          store.revokedTokens[authPayload.jti] = authPayload.exp;
          appendAuditLog(store, {
            actorRole: 'teacher',
            actorId: ctx.account.id,
            action: 'teacher_password_changed',
            targetId: ctx.account.username,
            allowed: true,
            detail: 'Giáo viên đã đổi mật khẩu an toàn và làm mới phiên.',
          });
          await persistLiveStore(store);

          const freshToken = signToken({
            role: 'teacher',
            teacherId: ctx.account.id,
            assignedClassIds: ctx.account.assignedClassIds,
            tokenVersion: ctx.account.tokenVersion,
          });
          return { ok: true as const, token: freshToken, envOverrideNote: Boolean(envPass && ctx.account.isPrimary) };
        }

        // Trường hợp đang dùng legacy teacherAuth hoặc envPass -> nâng cấp thành tài khoản giáo viên lưu scrypt
        const matchesLegacy =
          (store.teacherAuth &&
            verifySecretScrypt(cur, store.teacherAuth.passcodeHash, store.teacherAuth.passcodeSalt, store.teacherAuth.scryptN ?? 4096)) ||
          Boolean(envPass && verifyEnvPasscode(cur, envPass));
        if (!matchesLegacy) {
          return { ok: false as const, status: 401, error: 'Mật khẩu hiện tại chưa chính xác.' };
        }

        const cleanUsername = normalizeUsername(String(newUsername ?? 'gv5a3'));
        const username = cleanUsername.length >= 3 ? cleanUsername : 'gv5a3';
        const { hash, salt, scryptN } = hashSecretScrypt(next);
        const nowIso = new Date().toISOString();
        const assignedClassIds = store.classrooms.filter((c) => !c.archived).map((c) => c.id);
        const newAccount: ServerTeacherAccount = {
          id: 'TCH-5A3-LIVE',
          username,
          displayName: store.classroom.teacherName,
          assignedClassIds,
          passwordHash: hash,
          passwordSalt: salt,
          scryptN,
          status: 'active',
          isPrimary: true,
          tokenVersion: 1,
          failedAttempts: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.teacherAccounts = [newAccount, ...(store.teacherAccounts ?? []).filter((t) => t.id !== newAccount.id)];
        delete store.teacherAuth;
        if (!store.revokedTokens) store.revokedTokens = {};
        store.revokedTokens[authPayload.jti] = authPayload.exp;
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: newAccount.id,
          action: 'teacher_password_changed',
          targetId: newAccount.username,
          allowed: true,
          detail: 'Nâng cấp tài khoản giáo viên với mật khẩu băm scrypt mới.',
        });
        await persistLiveStore(store);

        const freshToken = signToken({
          role: 'teacher',
          teacherId: newAccount.id,
          assignedClassIds: newAccount.assignedClassIds,
          tokenVersion: newAccount.tokenVersion,
        });
        return { ok: true as const, token: freshToken, envOverrideNote: Boolean(envPass) };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ ok: true, token: outcome.token, envOverrideNote: outcome.envOverrideNote });
    }
  );

  // ================== TEACHER LIVE ROUTES ==================

  app.get('/api/live/teacher/state', requireTeacher, async (req: AuthedRequest, res: Response) => {
    const store = await ensureLiveStoreLoaded();
    const ctx = resolveTeacherContext(store, req.liveAuth!);
    const allowedClassIds = ctx.assignedClassIds;

    const scopedClassrooms = store.classrooms.filter(
      (c) => !c.archived && allowedClassIds.has(c.id)
    );
    const scopedStudents = store.students.filter((s) => allowedClassIds.has(s.classId));
    const scopedStudentIds = new Set(scopedStudents.map((s) => s.id));
    const primaryClassroom = scopedClassrooms[0] ?? store.classroom;

    res.json({
      mode: 'live',
      activeRole: 'teacher',
      activeStudentId: scopedStudents.find((s) => !s.archived)?.id ?? '',
      activeParentId: '',
      classroom: primaryClassroom,
      classrooms: scopedClassrooms,
      students: scopedStudents,
      parentLinks: [],
      disruptions: store.disruptions.filter((d) => scopedStudentIds.has(d.studentId)),
      materials: store.materials,
      questions: store.questions,
      assessments: store.assessments.filter((a) => scopedStudentIds.has(a.studentId)),
      analyses: store.analyses.filter((a) => scopedStudentIds.has(a.studentId)),
      loops: store.loops.filter((l) => scopedStudentIds.has(l.studentId)),
      aiLogs: store.aiLogs,
      surveys: [],
      surveyResponses: [],
      evidencePhotos: [],
      timeRecords: [],
      auditLogs: store.auditLogs,
      customMascots: {},
      soundEnabled: false,
      reducedMotion: false,
      liveCodeSummaries: buildCodeSummaries(store, allowedClassIds),
      liveParentAccounts: buildParentSummaries(store, allowedClassIds),
      liveTeacherAccounts: ctx.isPrimary
        ? (store.teacherAccounts ?? []).map(toTeacherSummary)
        : ctx.account
          ? [toTeacherSummary(ctx.account)]
          : [],
      liveCurrentTeacher: ctx.account
        ? toTeacherSummary(ctx.account)
        : {
            id: ctx.teacherId,
            username: process.env.LIVE_TEACHER_USERNAME?.trim() || 'gv5a3',
            displayName: ctx.displayName,
            assignedClassIds: Array.from(allowedClassIds),
            status: 'active' as const,
            isPrimary: true,
            createdAt: BOOTED_AT,
            updatedAt: store.lastSavedAt,
          },
      liveLastBackupAt: store.lastBackupAt,
      serverStatus: buildServerStatus(store),
    });
  });

  // Quản lý tài khoản giáo viên phụ trách lớp (chỉ giáo viên chính được phép tạo/phân lớp)
  app.post(
    '/api/live/teacher/accounts',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const body = (req.body ?? {}) as {
        username?: string;
        displayName?: string;
        password?: string;
        assignedClassIds?: string[];
      };
      const username = normalizeUsername(String(body.username ?? ''));
      const displayName = String(body.displayName ?? '').trim().slice(0, 80);
      const password = String(body.password ?? '').trim();
      const requestedClasses = Array.isArray(body.assignedClassIds)
        ? body.assignedClassIds.map(String)
        : [];

      if (username.length < 3 || !displayName || password.length < 6 || password.length > 64) {
        res.status(400).json({
          error: 'Cần nhập tên tài khoản (>=3 ký tự), họ tên giáo viên và mật khẩu (>=6 ký tự).',
        });
        return;
      }

      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        if (!ctx.isPrimary) {
          return {
            ok: false as const,
            status: 403,
            error: 'Chỉ giáo viên quản trị chính mới được tạo thêm tài khoản giáo viên.',
          };
        }
        const accounts = store.teacherAccounts ?? [];
        if (accounts.some((t) => t.username === username)) {
          return { ok: false as const, status: 409, error: 'Tên tài khoản giáo viên này đã tồn tại.' };
        }
        const validClassIds = requestedClasses.filter((id) =>
          store.classrooms.some((c) => c.id === id && !c.archived)
        );
        if (validClassIds.length === 0) {
          return { ok: false as const, status: 400, error: 'Cần gán ít nhất 1 lớp hợp lệ cho giáo viên.' };
        }

        const { hash, salt, scryptN } = hashSecretScrypt(password);
        const nowIso = new Date().toISOString();
        const created: ServerTeacherAccount = {
          id: `TCH-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          username,
          displayName,
          assignedClassIds: validClassIds,
          passwordHash: hash,
          passwordSalt: salt,
          scryptN,
          status: 'active',
          isPrimary: false,
          tokenVersion: 1,
          failedAttempts: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        store.teacherAccounts = [...accounts, created];
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: ctx.teacherId,
          action: 'teacher_account_created',
          targetId: created.username,
          allowed: true,
          detail: `Tạo tài khoản giáo viên ${created.displayName} phụ trách lớp: ${validClassIds.join(', ')}.`,
        });
        await persistLiveStore(store);
        return { ok: true as const, account: toTeacherSummary(created) };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ teacher: outcome.account });
    }
  );

  app.post(
    '/api/live/teacher/accounts/:teacherId/toggle-status',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { teacherId } = req.params;
      const status = (req.body as { status?: string })?.status === 'disabled' ? 'disabled' : 'active';
      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        if (!ctx.isPrimary) {
          return { ok: false as const, status: 403, error: 'Chỉ giáo viên quản trị chính mới được thay đổi trạng thái tài khoản.' };
        }
        const target = (store.teacherAccounts ?? []).find((t) => t.id === teacherId);
        if (!target) {
          return { ok: false as const, status: 404, error: 'Không tìm thấy tài khoản giáo viên.' };
        }
        if (target.id === ctx.teacherId || target.isPrimary) {
          return { ok: false as const, status: 400, error: 'Không thể tự vô hiệu hóa tài khoản giáo viên chính.' };
        }
        target.status = status;
        if (status === 'disabled') target.tokenVersion += 1;
        target.updatedAt = new Date().toISOString();
        await persistLiveStore(store);
        return { ok: true as const, account: toTeacherSummary(target) };
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ teacher: outcome.account });
    }
  );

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
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const created: Classroom = {
          id: `CLS-${Date.now()}`,
          name: cleanName,
          grade: 'Lớp 5',
          school: store.classroom.school,
          academicYear: store.classroom.academicYear,
          teacherId: ctx.teacherId,
          teacherName: String(teacherName ?? ctx.displayName).trim().slice(0, 80),
          assignedSubjects: ['Toán', 'Tiếng Việt', 'Khoa học', 'Lịch sử và Địa lí'],
        };
        store.classrooms.push(created);
        store.classroom = created;
        if (ctx.account && !ctx.account.assignedClassIds.includes(created.id)) {
          ctx.account.assignedClassIds.push(created.id);
        }
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: ctx.teacherId,
          action: 'class_created',
          targetId: created.id,
          allowed: true,
          detail: `Tạo lớp ${created.name}.`,
        });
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

      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const requestedClass = body.classId
          ? store.classrooms.find((c) => c.id === body.classId && !c.archived)
          : store.classrooms.find((c) => ctx.assignedClassIds.has(c.id) && !c.archived);
        if (!requestedClass) {
          return { ok: false as const, status: 404, error: 'Không tìm thấy lớp học.' };
        }
        if (!ctx.assignedClassIds.has(requestedClass.id)) {
          return {
            ok: false as const,
            status: 403,
            error: 'Bạn không có quyền thêm học sinh vào lớp không được phân công.',
          };
        }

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
              : `HS-${requestedClass.name.toUpperCase().replace(/[^A-Z0-9]/g, '')}-${String(baseIdx).padStart(2, '0')}`;
          existingCodes.add(code);

          const cleanName = String(item.fullName ?? '').trim().slice(0, 80) || code;
          const profile: StudentProfile = {
            id: `STU-LIVE-${Date.now()}-${idx}-${crypto.randomBytes(2).toString('hex')}`,
            anonymousCode: code,
            fullName: cleanName,
            classId: requestedClass.id,
            className: requestedClass.name,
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
          actorId: ctx.teacherId,
          action: 'students_added',
          targetId: requestedClass.id,
          allowed: true,
          detail: `Thêm ${added.length} hồ sơ định danh vào lớp ${requestedClass.name}.`,
        });
        await persistLiveStore(store);
        return { ok: true as const, added };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ students: outcome.added });
    }
  );

  app.post(
    '/api/live/teacher/students/:studentId/archive',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { studentId } = req.params;
      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const target = store.students.find((s) => s.id === studentId);
        if (!target) return { ok: false as const, status: 404, error: 'Không tìm thấy học sinh.' };
        if (!ctx.assignedClassIds.has(target.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền thao tác trên học sinh lớp khác.' };
        }
        target.archived = true;
        if (store.studentAuth[studentId]) {
          store.studentAuth[studentId].accessCodeStatus = 'revoked';
          store.studentAuth[studentId].codeVersion += 1;
        }
        // Vô hiệu hóa liên kết phụ huynh của học sinh đã lưu trữ
        for (const p of store.parentAccounts ?? []) {
          if (p.studentId === studentId) {
            p.status = 'revoked';
            p.codeVersion += 1;
          }
        }
        await persistLiveStore(store);
        return { ok: true as const };
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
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
        Math.min(720, Number((req.body as { expiresHours?: number })?.expiresHours ?? 72))
      );

      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const stu = store.students.find((s) => s.id === studentId && !s.archived);
        if (!stu) return { ok: false as const, status: 404, error: 'Không tìm thấy hồ sơ học sinh.' };
        if (!ctx.assignedClassIds.has(stu.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền cấp mã cho học sinh lớp khác.' };
        }

        const usedPrefixes = new Set(
          Object.values(store.studentAuth).map((a) => a.accessCodePrefix)
        );
        let prefix = randomCodeChars(3);
        while (usedPrefixes.has(prefix)) {
          prefix = randomCodeChars(3);
        }
        const secretPart = randomCodeChars(6);
        const displayCode = `${prefix}-${secretPart}`;
        const { hash, salt, scryptN } = hashSecretScrypt(normalizeAccessCode(displayCode));
        const nowIso = new Date().toISOString();
        const expiresIso = new Date(Date.now() + expiresHours * 3600 * 1000).toISOString();
        const prevVersion = store.studentAuth[stu.id]?.codeVersion ?? 0;

        store.studentAuth[stu.id] = {
          accessCodePrefix: prefix,
          accessCodeHash: hash,
          accessCodeSalt: salt,
          scryptN,
          accessCodeStatus: 'active',
          accessCodeIssuedAt: nowIso,
          accessCodeExpiresAt: expiresIso,
          codeVersion: prevVersion + 1,
          failedAttempts: 0,
        };

        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: ctx.teacherId,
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
        return { ok: true as const, issued: result };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ issued: outcome.issued });
    }
  );

  // Cấp mã hàng loạt cho cả lớp (ví dụ 27 học sinh lớp 5A3)
  app.post(
    '/api/live/teacher/classes/:classId/issue-codes',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { classId } = req.params;
      const { onlyMissing = true, expiresHours = 72 } = (req.body ?? {}) as {
        onlyMissing?: boolean;
        expiresHours?: number;
      };
      const ttlHours = Math.max(1, Math.min(720, Number(expiresHours) || 72));

      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        if (classId !== 'all' && !ctx.assignedClassIds.has(classId)) {
          return { ok: false as const, status: 403, error: 'Bạn không có quyền cấp mã cho lớp không được phân công.' };
        }
        const targets = store.students.filter(
          (s) =>
            !s.archived &&
            ctx.assignedClassIds.has(s.classId) &&
            (classId === 'all' || s.classId === classId)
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
          const { hash, salt, scryptN } = hashSecretScrypt(normalizeAccessCode(displayCode));
          const prevVersion = store.studentAuth[stu.id]?.codeVersion ?? 0;

          store.studentAuth[stu.id] = {
            accessCodePrefix: prefix,
            accessCodeHash: hash,
            accessCodeSalt: salt,
            scryptN,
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
            actorId: ctx.teacherId,
            action: 'bulk_codes_issued',
            targetId: classId,
            allowed: true,
            detail: `Cấp mã truy cập cho ${results.length} học sinh.`,
          });
          await persistLiveStore(store);
        }
        return { ok: true as const, issued: results };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ issued: outcome.issued });
    }
  );

  // Vô hiệu hóa / Mở khóa lại mã truy cập học sinh
  app.post(
    '/api/live/teacher/students/:studentId/toggle-code',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { studentId } = req.params;
      const desired = (req.body as { status?: string })?.status === 'disabled' ? 'disabled' : 'active';
      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const stu = store.students.find((s) => s.id === studentId);
        if (!stu) return { ok: false as const, status: 404, error: 'Không tìm thấy học sinh.' };
        if (!ctx.assignedClassIds.has(stu.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền thao tác trên lớp khác.' };
        }
        const auth = store.studentAuth[studentId];
        if (!auth) {
          return { ok: false as const, status: 404, error: 'Học sinh chưa có mã truy cập.' };
        }
        if (desired === 'active' && auth.accessCodeStatus === 'revoked') {
          return {
            ok: false as const,
            status: 400,
            error: 'Mã đã thu hồi vĩnh viễn không thể mở lại; hãy bấm Cấp lại mã mới.',
          };
        }
        auth.accessCodeStatus = desired;
        if (desired === 'disabled') {
          auth.codeVersion += 1;
        } else {
          auth.failedAttempts = 0;
          auth.lockedUntil = undefined;
        }
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: ctx.teacherId,
          action: desired === 'disabled' ? 'access_code_disabled' : 'access_code_enabled',
          targetId: stu.anonymousCode,
          allowed: true,
          detail:
            desired === 'disabled'
              ? 'Vô hiệu hóa tạm thời mã truy cập học sinh.'
              : 'Mở khóa lại mã truy cập học sinh.',
        });
        await persistLiveStore(store);
        return { ok: true as const };
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Thu hồi mã truy cập học sinh ngay lập tức
  app.post(
    '/api/live/teacher/students/:studentId/revoke-code',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { studentId } = req.params;
      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const stu = store.students.find((s) => s.id === studentId);
        if (!stu) return { ok: false as const, status: 404, error: 'Không tìm thấy học sinh.' };
        if (!ctx.assignedClassIds.has(stu.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền thu hồi mã lớp khác.' };
        }
        const auth = store.studentAuth[studentId];
        if (!auth) return { ok: false as const, status: 404, error: 'Học sinh chưa có mã truy cập.' };
        auth.accessCodeStatus = 'revoked';
        auth.codeVersion += 1;
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: ctx.teacherId,
          action: 'access_code_revoked',
          targetId: stu.anonymousCode,
          allowed: true,
          detail: 'Thu hồi mã truy cập học sinh.',
        });
        await persistLiveStore(store);
        return { ok: true as const };
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  // ============ QUẢN LÝ TÀI KHOẢN PHỤ HUYNH (GIÁO VIÊN CẤP MÃ & LIÊN KẾT HỌC SINH) ============

  app.post(
    '/api/live/teacher/parents',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const body = (req.body ?? {}) as {
        studentId?: string;
        parentName?: string;
        relationship?: string;
        parentCode?: string;
        allowViewAssessment?: boolean;
        allowViewLoop?: boolean;
        allowViewTeacherComment?: boolean;
        expiresHours?: number;
      };
      const studentId = String(body.studentId ?? '').trim();
      const parentName = String(body.parentName ?? '').trim().slice(0, 80);
      const relationship = String(body.relationship ?? 'Phụ huynh').trim().slice(0, 40) || 'Phụ huynh';

      if (!studentId || !parentName) {
        res.status(400).json({ error: 'Vui lòng chọn học sinh và nhập tên phụ huynh.' });
        return;
      }

      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const stu = store.students.find((s) => s.id === studentId && !s.archived);
        if (!stu) {
          return { ok: false as const, status: 404, error: 'Không tìm thấy hồ sơ học sinh để liên kết.' };
        }
        if (!ctx.assignedClassIds.has(stu.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền tạo tài khoản phụ huynh cho lớp khác.' };
        }

        const existingParents = store.parentAccounts ?? [];
        const existingCodes = new Set(existingParents.map((p) => p.parentCode.toUpperCase()));
        const cleanRequestedCode = String(body.parentCode ?? '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_-]/g, '');
        let parentCode =
          cleanRequestedCode.length >= 3 && !existingCodes.has(cleanRequestedCode)
            ? cleanRequestedCode.slice(0, 32)
            : `PH-${stu.anonymousCode}`;
        let suffix = 2;
        while (existingCodes.has(parentCode)) {
          parentCode = `PH-${stu.anonymousCode}-${suffix}`;
          suffix += 1;
        }

        const ttlHours = Math.max(1, Math.min(720, Number(body.expiresHours ?? 168)));
        const usedPrefixes = new Set(existingParents.map((p) => p.accessCodePrefix).filter(Boolean));
        let prefix = randomCodeChars(3);
        while (usedPrefixes.has(`PH${prefix}`)) {
          prefix = randomCodeChars(3);
        }
        const displayCode = `PH${prefix}-${randomCodeChars(6)}`;
        const { hash, salt, scryptN } = hashSecretScrypt(normalizeAccessCode(displayCode));
        const nowIso = new Date().toISOString();
        const expiresIso = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();

        const created: ServerParentAccount = {
          id: `PAR-LIVE-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
          parentCode,
          parentName,
          relationship,
          studentId: stu.id,
          classId: stu.classId,
          status: 'active',
          accessCodePrefix: `PH${prefix}`,
          accessCodeHash: hash,
          accessCodeSalt: salt,
          scryptN,
          accessCodeIssuedAt: nowIso,
          accessCodeExpiresAt: expiresIso,
          codeVersion: 1,
          failedAttempts: 0,
          allowViewAssessment: body.allowViewAssessment !== false,
          allowViewLoop: body.allowViewLoop !== false,
          allowViewTeacherComment: body.allowViewTeacherComment !== false,
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        store.parentAccounts = [created, ...existingParents];
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: ctx.teacherId,
          action: 'parent_account_created',
          targetId: `${created.parentCode}->${stu.anonymousCode}`,
          allowed: true,
          detail: `Tạo liên kết phụ huynh ${created.parentName} cho học sinh ${stu.anonymousCode} và cấp mã truy cập.`,
        });
        await persistLiveStore(store);

        const issued: LiveParentIssuedCodeResult = {
          parentId: created.id,
          parentCode: created.parentCode,
          parentName: created.parentName,
          studentAnonymousCode: stu.anonymousCode,
          studentFullName: stu.fullName,
          accessCode: displayCode,
          expiresAt: expiresIso,
        };
        return { ok: true as const, issued };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ issued: outcome.issued });
    }
  );

  app.post(
    '/api/live/teacher/parents/:parentId/access-code',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { parentId } = req.params;
      const ttlHours = Math.max(
        1,
        Math.min(720, Number((req.body as { expiresHours?: number })?.expiresHours ?? 168))
      );

      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const parent = (store.parentAccounts ?? []).find((p) => p.id === parentId);
        if (!parent) return { ok: false as const, status: 404, error: 'Không tìm thấy tài khoản phụ huynh.' };
        if (!ctx.assignedClassIds.has(parent.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền cấp mã phụ huynh lớp khác.' };
        }
        const stu = store.students.find((s) => s.id === parent.studentId && !s.archived);
        if (!stu) return { ok: false as const, status: 404, error: 'Hồ sơ học sinh liên kết không còn hoạt động.' };

        const usedPrefixes = new Set((store.parentAccounts ?? []).map((p) => p.accessCodePrefix).filter(Boolean));
        let prefix = randomCodeChars(3);
        while (usedPrefixes.has(`PH${prefix}`)) {
          prefix = randomCodeChars(3);
        }
        const displayCode = `PH${prefix}-${randomCodeChars(6)}`;
        const { hash, salt, scryptN } = hashSecretScrypt(normalizeAccessCode(displayCode));
        const nowIso = new Date().toISOString();
        const expiresIso = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();

        parent.status = 'active';
        parent.accessCodePrefix = `PH${prefix}`;
        parent.accessCodeHash = hash;
        parent.accessCodeSalt = salt;
        parent.scryptN = scryptN;
        parent.accessCodeIssuedAt = nowIso;
        parent.accessCodeExpiresAt = expiresIso;
        parent.codeVersion += 1;
        parent.failedAttempts = 0;
        parent.lockedUntil = undefined;
        parent.updatedAt = nowIso;

        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: ctx.teacherId,
          action: 'parent_code_issued',
          targetId: parent.parentCode,
          allowed: true,
          detail: `Cấp lại mã truy cập phụ huynh ${parent.parentCode}.`,
        });
        await persistLiveStore(store);

        const issued: LiveParentIssuedCodeResult = {
          parentId: parent.id,
          parentCode: parent.parentCode,
          parentName: parent.parentName,
          studentAnonymousCode: stu.anonymousCode,
          studentFullName: stu.fullName,
          accessCode: displayCode,
          expiresAt: expiresIso,
        };
        return { ok: true as const, issued };
      });

      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ issued: outcome.issued });
    }
  );

  app.post(
    '/api/live/teacher/parents/:parentId/revoke-code',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { parentId } = req.params;
      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const parent = (store.parentAccounts ?? []).find((p) => p.id === parentId);
        if (!parent) return { ok: false as const, status: 404, error: 'Không tìm thấy tài khoản phụ huynh.' };
        if (!ctx.assignedClassIds.has(parent.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền thu hồi mã lớp khác.' };
        }
        parent.status = 'revoked';
        parent.codeVersion += 1;
        parent.updatedAt = new Date().toISOString();
        appendAuditLog(store, {
          actorRole: 'teacher',
          actorId: ctx.teacherId,
          action: 'parent_code_revoked',
          targetId: parent.parentCode,
          allowed: true,
          detail: `Thu hồi mã truy cập phụ huynh ${parent.parentCode}.`,
        });
        await persistLiveStore(store);
        return { ok: true as const };
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.post(
    '/api/live/teacher/parents/:parentId/toggle-status',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { parentId } = req.params;
      const desired = (req.body as { status?: string })?.status === 'disabled' ? 'disabled' : 'active';
      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const parent = (store.parentAccounts ?? []).find((p) => p.id === parentId);
        if (!parent) return { ok: false as const, status: 404, error: 'Không tìm thấy tài khoản phụ huynh.' };
        if (!ctx.assignedClassIds.has(parent.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền thao tác lớp khác.' };
        }
        if (desired === 'active' && parent.status === 'revoked') {
          return {
            ok: false as const,
            status: 400,
            error: 'Mã phụ huynh đã thu hồi không thể mở lại; vui lòng bấm Cấp lại mã mới.',
          };
        }
        parent.status = desired;
        if (desired === 'disabled') {
          parent.codeVersion += 1;
        } else {
          parent.failedAttempts = 0;
          parent.lockedUntil = undefined;
        }
        parent.updatedAt = new Date().toISOString();
        await persistLiveStore(store);
        return { ok: true as const };
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  app.put(
    '/api/live/teacher/parents/:parentId/permissions',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { parentId } = req.params;
      const body = (req.body ?? {}) as {
        allowViewAssessment?: boolean;
        allowViewLoop?: boolean;
        allowViewTeacherComment?: boolean;
      };
      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const parent = (store.parentAccounts ?? []).find((p) => p.id === parentId);
        if (!parent) return { ok: false as const, status: 404, error: 'Không tìm thấy tài khoản phụ huynh.' };
        if (!ctx.assignedClassIds.has(parent.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền cập nhật quyền phụ huynh lớp khác.' };
        }
        if (typeof body.allowViewAssessment === 'boolean') parent.allowViewAssessment = body.allowViewAssessment;
        if (typeof body.allowViewLoop === 'boolean') parent.allowViewLoop = body.allowViewLoop;
        if (typeof body.allowViewTeacherComment === 'boolean') parent.allowViewTeacherComment = body.allowViewTeacherComment;
        parent.updatedAt = new Date().toISOString();
        await persistLiveStore(store);
        return { ok: true as const };
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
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
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const resolvedIds =
          rawTargetIds.length > 0
            ? rawTargetIds
            : store.students
                .filter((s) => !s.archived && ctx.assignedClassIds.has(s.classId))
                .map((s) => s.id);

        // CHỈ lấy các câu chẩn đoán đã được duyệt (16 câu gốc) — tuyệt đối không đưa câu pending vào
        const diagQuestions = store.questions.filter(
          (q) =>
            q.phase === 'diagnostic' &&
            q.approvalStatus === 'approved' &&
            kIds.includes(q.knowledgeId)
        );

        let count = 0;
        resolvedIds.forEach((stuId, idx) => {
          const stu = store.students.find(
            (s) => s.id === stuId && !s.archived && ctx.assignedClassIds.has(s.classId)
          );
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

  // Giáo viên xác nhận câu tự luận (tính lại breakdown & totalCorrect phía server + kiểm tra quyền lớp)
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
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const asm = store.assessments.find((a) => a.id === assessmentId);
        if (!asm || !questionId || typeof confirmedCorrect !== 'boolean') {
          return { error: 'Không tìm thấy bài đánh giá hoặc câu tự luận.', status: 404 as const };
        }
        const stu = store.students.find((s) => s.id === asm.studentId);
        if (!stu || !ctx.assignedClassIds.has(stu.classId)) {
          return { error: 'Không có quyền xác nhận bài của học sinh lớp khác.', status: 403 as const };
        }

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
        return { assessment: asm, status: 200 as const };
      });
      if ('error' in updated) {
        res.status(updated.status).json({ error: updated.error });
        return;
      }
      res.json({ assessment: updated.assessment });
    }
  );

  // Lưu bản phân tích AI & bản nháp lộ trình (chờ duyệt + kiểm tra quyền lớp)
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
      const outcome = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const stu = store.students.find((s) => s.id === bundle.studentId);
        if (!stu || !ctx.assignedClassIds.has(stu.classId)) {
          return { ok: false as const, status: 403, error: 'Không có quyền lưu phân tích cho học sinh lớp khác.' };
        }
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
        return { ok: true as const };
      });
      if (!outcome.ok) {
        res.status(outcome.status).json({ error: outcome.error });
        return;
      }
      res.json({ ok: true });
    }
  );

  // Giáo viên chỉnh sửa, duyệt & phát hành hoặc xác nhận hoàn thành lộ trình (kiểm tra quyền lớp)
  app.put(
    '/api/live/teacher/loops/:loopId',
    requireTeacher,
    async (req: AuthedRequest, res: Response) => {
      const { loopId } = req.params;
      const incoming = req.body as Partial<LearningLoopPlan>;

      const result = await runSerialized(async () => {
        const store = await ensureLiveStoreLoaded();
        const ctx = resolveTeacherContext(store, req.liveAuth!);
        const existing = store.loops.find((l) => l.id === loopId);
        if (!existing) return { error: 'Không tìm thấy lộ trình.', status: 404 as const };
        const stu = store.students.find((s) => s.id === existing.studentId);
        if (!stu || !ctx.assignedClassIds.has(stu.classId)) {
          return { error: 'Không có quyền chỉnh sửa lộ trình của lớp khác.', status: 403 as const };
        }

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
        teacherAccounts: current.teacherAccounts ?? [],
        parentAccounts: current.parentAccounts ?? [],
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

    const { anonymousCode, accessCode, className } = (req.body ?? {}) as {
      anonymousCode?: string;
      accessCode?: string;
      className?: string;
    };
    const cleanAnon = String(anonymousCode ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    const normalized = normalizeAccessCode(String(accessCode ?? ''));
    if (cleanAnon.length < 3 || normalized.length < 6) {
      res.status(400).json({
        error: 'Vui lòng nhập đầy đủ Mã định danh (VD: HS-5A3-01) và Mã truy cập cá nhân.',
      });
      return;
    }

    const cleanClassFilter = String(className ?? '').trim().toLowerCase();

    const outcome = await runSerialized(async () => {
      const store = await ensureLiveStoreLoaded();
      const stu = store.students.find(
        (s) => !s.archived && s.anonymousCode.toUpperCase() === cleanAnon
      );
      if (!stu) {
        return {
          ok: false as const,
          status: 401,
          error: 'Mã định danh hoặc mã truy cập chưa đúng. Em kiểm tra lại nhé!',
        };
      }

      if (cleanClassFilter && stu.className.toLowerCase() !== cleanClassFilter) {
        return {
          ok: false as const,
          status: 403,
          error: `Hồ sơ ${stu.anonymousCode} không thuộc lớp ${className}.`,
        };
      }

      const auth = store.studentAuth[stu.id];
      if (!auth) {
        return {
          ok: false as const,
          status: 401,
          error: 'Tài khoản học sinh này chưa được cô giáo cấp mã truy cập.',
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
      if (codeStatus === 'disabled') {
        return {
          ok: false as const,
          status: 403,
          error: 'Mã truy cập của em hiện đang tạm vô hiệu hóa. Hãy báo cô giáo mở lại nhé!',
        };
      }
      if (codeStatus === 'revoked') {
        return { ok: false as const, status: 401, error: 'Mã truy cập này đã bị cô giáo thu hồi.' };
      }
      if (codeStatus === 'expired') {
        return { ok: false as const, status: 401, error: 'Mã truy cập đã hết hạn sử dụng.' };
      }

      const valid = verifySecretScrypt(
        normalized,
        auth.accessCodeHash,
        auth.accessCodeSalt,
        auth.scryptN ?? 4096
      );
      if (!valid) {
        auth.failedAttempts += 1;
        if (auth.failedAttempts >= 5) {
          auth.lockedUntil = new Date(Date.now() + 5 * 60_000).toISOString();
          auth.failedAttempts = 0;
        }
        appendAuditLog(store, {
          actorRole: 'student',
          actorId: stu.anonymousCode,
          action: 'student_login_failed',
          targetId: stu.anonymousCode,
          allowed: false,
          detail: 'Học sinh nhập sai mã truy cập cá nhân.',
        });
        await persistLiveStore(store);
        return {
          ok: false as const,
          status: 401,
          error: 'Mã định danh hoặc mã truy cập chưa đúng. Em kiểm tra kỹ từng chữ và số nhé!',
        };
      }

      auth.failedAttempts = 0;
      auth.lockedUntil = undefined;
      appendAuditLog(store, {
        actorRole: 'student',
        actorId: stu.anonymousCode,
        action: 'student_login_success',
        targetId: stu.anonymousCode,
        allowed: true,
        detail: `Học sinh ${stu.anonymousCode} đăng nhập thành công.`,
      });
      await persistLiveStore(store);

      const token = signToken(
        {
          role: 'student',
          studentId: stu.id,
          classId: stu.classId,
          codeVersion: auth.codeVersion,
        },
        8 * 3600 * 1000
      );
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

  // ================== PARENT LIVE ROUTES (CHỈ ĐỌC ĐÚNG HỌC SINH LIÊN KẾT) ==================

  app.post('/api/live/parent/login', async (req: Request, res: Response) => {
    const ip = req.ip || 'local';
    if (!checkLoginRateLimit(`parent:${ip}`, 15, 60_000)) {
      res.status(429).json({
        error: 'Thử đăng nhập sai quá nhiều lần. Vui lòng đợi 1 phút rồi thử lại.',
      });
      return;
    }

    const { identifier, accessCode } = (req.body ?? {}) as {
      identifier?: string;
      accessCode?: string;
    };
    const cleanIdent = String(identifier ?? '')
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]/g, '');
    const normalizedCode = normalizeAccessCode(String(accessCode ?? ''));

    if (cleanIdent.length < 3 || normalizedCode.length < 6) {
      res.status(400).json({
        error: 'Vui lòng nhập Mã học sinh/Mã phụ huynh và Mã truy cập phụ huynh do giáo viên cấp.',
      });
      return;
    }

    const outcome = await runSerialized(async () => {
      const store = await ensureLiveStoreLoaded();
      const parents = store.parentAccounts ?? [];

      // Tìm tài khoản phụ huynh khớp mã phụ huynh HOẶC mã định danh học sinh liên kết
      const matchedParents = parents.filter((p) => {
        if (p.parentCode.toUpperCase() === cleanIdent) return true;
        const stu = store.students.find((s) => s.id === p.studentId && !s.archived);
        return Boolean(stu && stu.anonymousCode.toUpperCase() === cleanIdent);
      });

      if (matchedParents.length === 0) {
        return {
          ok: false as const,
          status: 401,
          error: 'Không tìm thấy liên kết phụ huynh hoặc mã truy cập chưa chính xác.',
        };
      }

      // Kiểm tra từng tài khoản liên kết khớp mật khẩu/mã truy cập
      let matchedParent: ServerParentAccount | null = null;
      let lastBlockedError: { status: number; error: string } | null = null;

      for (const candidate of matchedParents) {
        const stu = store.students.find((s) => s.id === candidate.studentId && !s.archived);
        if (!stu) continue;

        if (candidate.lockedUntil && Date.now() < Date.parse(candidate.lockedUntil)) {
          lastBlockedError = {
            status: 429,
            error: 'Tài khoản phụ huynh tạm khóa 5 phút do nhập sai nhiều lần.',
          };
          continue;
        }
        const status = getParentCodeStatus(candidate);
        if (status === 'disabled') {
          lastBlockedError = {
            status: 403,
            error: 'Tài khoản phụ huynh hiện đang tạm vô hiệu hóa. Vui lòng liên hệ giáo viên.',
          };
          continue;
        }
        if (status === 'revoked') {
          lastBlockedError = {
            status: 401,
            error: 'Mã truy cập phụ huynh này đã bị thu hồi.',
          };
          continue;
        }
        if (status === 'expired') {
          lastBlockedError = {
            status: 401,
            error: 'Mã truy cập phụ huynh đã hết hạn. Vui lòng nhờ giáo viên cấp lại.',
          };
          continue;
        }

        if (
          candidate.accessCodeHash &&
          candidate.accessCodeSalt &&
          verifySecretScrypt(
            normalizedCode,
            candidate.accessCodeHash,
            candidate.accessCodeSalt,
            candidate.scryptN ?? 16384
          )
        ) {
          matchedParent = candidate;
          break;
        }
      }

      if (!matchedParent) {
        if (lastBlockedError && matchedParents.length === 1) {
          return { ok: false as const, status: lastBlockedError.status, error: lastBlockedError.error };
        }
        for (const p of matchedParents) {
          if (getParentCodeStatus(p) === 'active') {
            p.failedAttempts += 1;
            if (p.failedAttempts >= 5) {
              p.lockedUntil = new Date(Date.now() + 5 * 60_000).toISOString();
              p.failedAttempts = 0;
            }
          }
        }
        appendAuditLog(store, {
          actorRole: 'parent',
          actorId: cleanIdent,
          action: 'parent_login_failed',
          targetId: cleanIdent,
          allowed: false,
          detail: 'Phụ huynh nhập sai mã truy cập.',
        });
        await persistLiveStore(store);
        return {
          ok: false as const,
          status: 401,
          error: 'Mã liên kết hoặc mã truy cập phụ huynh chưa chính xác.',
        };
      }

      matchedParent.failedAttempts = 0;
      matchedParent.lockedUntil = undefined;
      const linkedStu = store.students.find((s) => s.id === matchedParent!.studentId && !s.archived)!;
      appendAuditLog(store, {
        actorRole: 'parent',
        actorId: matchedParent.id,
        action: 'parent_login_success',
        targetId: linkedStu.anonymousCode,
        allowed: true,
        detail: `Phụ huynh ${matchedParent.parentCode} đăng nhập theo dõi ${linkedStu.anonymousCode}.`,
      });
      await persistLiveStore(store);

      const token = signToken(
        {
          role: 'parent',
          parentId: matchedParent.id,
          studentId: linkedStu.id,
          classId: linkedStu.classId,
          codeVersion: matchedParent.codeVersion,
        },
        8 * 3600 * 1000
      );

      return {
        ok: true as const,
        token,
        parent: {
          id: matchedParent.id,
          parentCode: matchedParent.parentCode,
          parentName: matchedParent.parentName,
          relationship: matchedParent.relationship,
          studentId: linkedStu.id,
        },
      };
    });

    if (!outcome.ok) {
      res.status(outcome.status).json({ error: outcome.error });
      return;
    }
    res.json({ token: outcome.token, parent: outcome.parent });
  });

  app.post(
    '/api/live/parent/logout',
    requireParent,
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

  // Chỉ trả về dữ liệu của ĐÚNG 1 học sinh được liên kết và được giáo viên cho phép
  app.get('/api/live/parent/me', requireParent, async (req: AuthedRequest, res: Response) => {
    const { parentId, studentId } = req.liveAuth!;
    const store = await ensureLiveStoreLoaded();
    const parent = (store.parentAccounts ?? []).find((p) => p.id === parentId)!;
    const student = store.students.find((s) => s.id === studentId && !s.archived)!;
    const classroom = store.classrooms.find((c) => c.id === student.classId) ?? store.classroom;
    const disruption = store.disruptions.find((d) => d.studentId === student.id) ?? null;

    const rawAsm = store.assessments.find((a) => a.studentId === student.id);
    const visibleAssessment =
      parent.allowViewAssessment && rawAsm && rawAsm.status === 'submitted'
        ? {
            ...rawAsm,
            responses: [], // Không gửi chi tiết câu hỏi/đáp án thô không cần thiết
          }
        : null;

    const rawLoop = store.loops.find((l) => l.studentId === student.id);
    const approvedLoop =
      parent.allowViewLoop &&
      rawLoop &&
      ['approved', 'in_progress', 'pending_confirmation', 'completed'].includes(rawLoop.status)
        ? {
            ...rawLoop,
            teacherComment: parent.allowViewTeacherComment ? rawLoop.teacherComment : '',
            parentNote: parent.allowViewTeacherComment ? rawLoop.parentNote : '',
          }
        : null;

    res.json({
      parent: {
        id: parent.id,
        parentCode: parent.parentCode,
        parentName: parent.parentName,
        relationship: parent.relationship,
        studentId: student.id,
        allowViewAssessment: parent.allowViewAssessment,
        allowViewLoop: parent.allowViewLoop,
        allowViewTeacherComment: parent.allowViewTeacherComment,
      },
      classroom,
      student,
      disruption: disruption
        ? {
            id: disruption.id,
            studentId: disruption.studentId,
            classId: disruption.classId,
            startDate: disruption.startDate,
            endDate: disruption.endDate,
            sessionsMissed: disruption.sessionsMissed,
            subject: disruption.subject,
            topic: disruption.topic,
            lessonTitle: disruption.lessonTitle,
            knowledgeIds: disruption.knowledgeIds,
            curriculumRequirement: disruption.curriculumRequirement,
            materialsNote: disruption.materialsNote,
            teacherNote: parent.allowViewTeacherComment ? disruption.teacherNote : '',
            disruptionType: disruption.disruptionType,
            createdAt: disruption.createdAt,
          }
        : null,
      assessment: visibleAssessment,
      loop: approvedLoop,
    });
  });

  // Chặn mọi thao tác chỉnh sửa từ tài khoản phụ huynh (read-only)
  app.all('/api/live/parent/*', requireParent, (_req: Request, res: Response) => {
    res.status(403).json({
      error: 'Tài khoản phụ huynh chỉ có quyền xem tiến độ và nhận xét của con, không được chỉnh sửa bài làm hoặc lộ trình.',
    });
  });

  // Trả JSON 404/401 rõ ràng cho mọi route /api/live/* không hợp lệ (không rơi về HTML SPA)
  app.all('/api/live/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Đường dẫn API Live không tồn tại.' });
  });
}

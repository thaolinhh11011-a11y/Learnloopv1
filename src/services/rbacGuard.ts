import { LearnLoopStore, SessionContext, StudentProfile, UserRole } from '../types/learnloop';

/**
 * Kiểm tra phân quyền tại tầng dữ liệu (không chỉ ẩn nút trên giao diện).
 * Ngăn chặn tự nâng quyền và truy cập chéo lớp / học sinh / phụ huynh.
 */
export function buildSessionContext(store: LearnLoopStore): SessionContext {
  if (store.activeRole === 'teacher') {
    return {
      userId: 'TCH-5A3-01',
      role: 'teacher',
      displayName: store.classroom.teacherName,
      assignedClassIds: store.classrooms
        .filter((c) => c.teacherId === 'TCH-5A3-01' && !c.archived)
        .map((c) => c.id),
      linkedStudentIds: [],
    };
  }

  if (store.activeRole === 'parent') {
    const validLinks = store.parentLinks.filter(
      (link) => link.parentId === store.activeParentId && link.verified
    );
    return {
      userId: store.activeParentId,
      role: 'parent',
      displayName: validLinks[0]?.parentName ?? 'Phụ huynh lớp 5A3',
      assignedClassIds: [],
      linkedStudentIds: validLinks.map((l) => l.studentId),
    };
  }

  return {
    userId: store.activeStudentId,
    role: 'student',
    displayName:
      store.students.find((s) => s.id === store.activeStudentId)?.fullName ?? 'Học sinh 5A3',
    assignedClassIds: [],
    linkedStudentIds: [],
    studentId: store.activeStudentId,
  };
}

export function canAccessStudentRecord(
  session: SessionContext,
  student: StudentProfile
): boolean {
  if (session.role === 'teacher') {
    return session.assignedClassIds.includes(student.classId);
  }
  if (session.role === 'student') {
    return session.studentId === student.id;
  }
  if (session.role === 'parent') {
    return session.linkedStudentIds.includes(student.id);
  }
  return false;
}

export function canTeacherEditClass(session: SessionContext, classId: string): boolean {
  return session.role === 'teacher' && session.assignedClassIds.includes(classId);
}

/**
 * Ngăn người dùng tự nâng quyền (Privilege Escalation Guard).
 * Trong ứng dụng thực tế, chỉ tài khoản quản trị được xác thực ở backend mới được cấp role.
 */
export function assertRoleMutationAllowed(
  actorRole: UserRole,
  targetRole: UserRole,
  isDemoWorkspace: boolean
): { allowed: boolean; reason: string } {
  if (isDemoWorkspace) {
    return {
      allowed: true,
      reason: 'Đang ở Chế độ Minh họa (Demo) để trình diễn quy trình ba vai trò.',
    };
  }
  if (actorRole !== 'teacher' && targetRole === 'teacher') {
    return {
      allowed: false,
      reason: 'Từ chối nâng quyền: Học sinh hoặc phụ huynh không thể tự nâng thành vai trò Giáo viên.',
    };
  }
  return {
    allowed: false,
    reason: 'Chế độ Dữ liệu thật yêu cầu xác thực Firebase Auth và token phân quyền máy chủ.',
  };
}

export function getAuthorizedStudentsForSession(
  store: LearnLoopStore,
  session: SessionContext
): StudentProfile[] {
  return store.students.filter((s) => !s.archived && canAccessStudentRecord(session, s));
}

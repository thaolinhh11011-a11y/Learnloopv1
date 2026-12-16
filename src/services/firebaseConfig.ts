/**
 * Trạng thái sẵn sàng kết nối Firebase Auth, Firestore & Storage cho chế độ Dữ liệu thật.
 * Ở Giai đoạn 1, chế độ Demo dùng localStorage tách biệt hoàn toàn với dữ liệu thật.
 * Dữ liệu thật chỉ được mở khóa sau khi cấp phép Firebase, cấu hình Firestore Rules và xác thực người dùng.
 */
export interface FirebaseReadinessStatus {
  configured: boolean;
  authEnabled: boolean;
  firestoreEnabled: boolean;
  storageEnabled: boolean;
  reason: string;
}

export function getFirebaseReadinessStatus(): FirebaseReadinessStatus {
  // Kiểm tra biến môi trường VITE_FIREBASE_API_KEY hoặc cấu hình runtime nếu được cấp phép
  const hasPublicConfig = Boolean(import.meta.env.VITE_FIREBASE_PROJECT_ID);
  if (!hasPublicConfig) {
    return {
      configured: false,
      authEnabled: false,
      firestoreEnabled: false,
      storageEnabled: false,
      reason:
        'Chế độ Dữ liệu thật đang khóa an toàn: chưa cấu hình Firebase Auth, Firestore Security Rules và phân quyền backend.',
    };
  }

  return {
    configured: true,
    authEnabled: true,
    firestoreEnabled: true,
    storageEnabled: true,
    reason: 'Đã phát hiện cấu hình Firebase.',
  };
}

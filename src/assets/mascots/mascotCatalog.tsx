import React, { useState } from 'react';
import { MascotPersona, MascotSceneKey } from '../../types/learnloop';

export interface MascotSceneMeta {
  key: MascotSceneKey;
  label: string;
  usage: string;
  defaultImageUrl?: string;
}

export const MASCOT_SCENE_CATALOG: Record<MascotSceneKey, MascotSceneMeta> = {
  chao: {
    key: 'chao',
    label: 'Chào mừng',
    usage: 'Trang chủ & đón học sinh',
    defaultImageUrl: '/src/assets/images/mascot_chao_1797265418146.jpg',
  },
  lambai: {
    key: 'lambai',
    label: 'Làm bài',
    usage: 'Bài đánh giá chẩn đoán & luyện tập',
    defaultImageUrl: '/src/assets/images/mascot_lambai_1797265418649.jpg',
  },
  docsach: {
    key: 'docsach',
    label: 'Đọc sách',
    usage: 'Học liệu & tóm tắt lý thuyết',
    defaultImageUrl: '/src/assets/images/mascot_docsach_1797265418446.jpg',
  },
  maytinh: {
    key: 'maytinh',
    label: 'Máy tính',
    usage: 'AI phân tích & xử lý dữ liệu',
    defaultImageUrl: '/src/assets/images/mascot_maytinh_1797265417718.jpg',
  },
  nangcup: {
    key: 'nangcup',
    label: 'Nâng cúp',
    usage: 'Thành tích & hoàn thành trạm',
    defaultImageUrl: '/src/assets/images/mascot_nangcup_1797265421303.jpg',
  },
  anmung: {
    key: 'anmung',
    label: 'Ăn mừng',
    usage: 'Hoàn thành vòng lặp học tập',
    defaultImageUrl: '/src/assets/images/mascot_anmung_1797265421303.jpg',
  },
  bongda: {
    key: 'bongda',
    label: 'Bóng đá',
    usage: 'Hoạt động thể chất & giải lao',
  },
  vetranh: {
    key: 'vetranh',
    label: 'Vẽ tranh',
    usage: 'Sáng tạo & sơ đồ tư duy',
  },
  thuyettrinh: {
    key: 'thuyettrinh',
    label: 'Thuyết trình',
    usage: 'Chia sẻ tiến bộ cùng phụ huynh',
  },
};

const ChibiSvgFallback: React.FC<{
  scene: MascotSceneKey;
  persona?: MascotPersona;
  schoolLogo?: string;
}> = ({ scene, persona = 'minh_nam', schoolLogo }) => {
  const isGirl = persona === 'an_nu' || scene === 'vetranh';
  const badgeText = schoolLogo ? '' : 'FPT';

  return (
    <svg
      viewBox="0 0 240 240"
      className="h-full w-full select-none"
      role="img"
      aria-label={`Chibi FPT ${MASCOT_SCENE_CATALOG[scene].label}`}
    >
      <rect width="240" height="240" rx="24" fill="#FFF5E6" />
      <ellipse cx="120" cy="212" rx="64" ry="12" fill="#F2DEC2" />

      {/* Thân áo polo FPT cam viền trắng */}
      <path
        d="M84 134 C84 124 156 124 156 134 L162 174 L78 174 Z"
        fill="#F37021"
        stroke="#65432F"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {/* Cổ áo trắng */}
      <path
        d="M104 126 L120 140 L136 126"
        fill="#FFFCF7"
        stroke="#65432F"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      {/* Chữ FPT Education trắng ngực trái */}
      {badgeText && (
        <text
          x="136"
          y="153"
          fontSize="8.5"
          fontWeight="800"
          fill="#FFFFFF"
          textAnchor="middle"
        >
          FPT Edu
        </text>
      )}

      {/* Quần đùi nâu / váy nâu xếp ly */}
      {isGirl ? (
        <path
          d="M82 174 L158 174 L166 198 L74 198 Z"
          fill="#7D563C"
          stroke="#65432F"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      ) : (
        <path
          d="M84 174 L156 174 L154 198 L124 198 L120 186 L116 198 L86 198 Z"
          fill="#7D563C"
          stroke="#65432F"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />
      )}

      {/* Chân & tất trắng + giày */}
      <rect x="94" y="198" width="14" height="14" rx="4" fill="#FFFFFF" stroke="#65432F" strokeWidth="3" />
      <rect x="132" y="198" width="14" height="14" rx="4" fill="#FFFFFF" stroke="#65432F" strokeWidth="3" />
      <ellipse
        cx="101"
        cy="213"
        rx="12"
        ry="6"
        fill={isGirl ? '#243247' : '#FFFFFF'}
        stroke="#65432F"
        strokeWidth="3"
      />
      <ellipse
        cx="139"
        cy="213"
        rx="12"
        ry="6"
        fill={isGirl ? '#243247' : '#FFFFFF'}
        stroke="#65432F"
        strokeWidth="3"
      />

      {/* Tay chào / cầm đạo cụ theo hoạt cảnh */}
      <path
        d="M82 140 C62 132 56 118 62 110 C68 104 78 112 86 128"
        fill="#FFE0C8"
        stroke="#65432F"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <path
        d="M158 140 C176 132 184 122 178 112 C172 104 162 114 154 128"
        fill="#FFE0C8"
        stroke="#65432F"
        strokeWidth="3.5"
        strokeLinecap="round"
      />

      {/* Đạo cụ riêng cho 3 cảnh bổ trợ */}
      {scene === 'bongda' && (
        <g transform="translate(166, 178)">
          <circle cx="18" cy="18" r="16" fill="#FFFFFF" stroke="#65432F" strokeWidth="3" />
          <polygon points="18,9 24,14 22,22 14,22 12,14" fill="#65432F" />
        </g>
      )}
      {scene === 'vetranh' && (
        <g transform="translate(162, 114)">
          <rect x="0" y="0" width="38" height="30" rx="6" fill="#FFFCF7" stroke="#65432F" strokeWidth="3" />
          <circle cx="14" cy="14" r="6" fill="#FFD66B" />
          <path d="M8 24 L18 14 L26 22 L32 17" stroke="#0066B3" strokeWidth="2.5" fill="none" />
        </g>
      )}
      {scene === 'thuyettrinh' && (
        <g transform="translate(158, 92)">
          <rect x="0" y="0" width="52" height="38" rx="6" fill="#FFFFFF" stroke="#65432F" strokeWidth="3" />
          <path d="M10 26 L20 18 L30 22 L42 10" stroke="#F37021" strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      )}

      {/* Tóc sau (nữ) */}
      {isGirl && (
        <path
          d="M66 84 C62 120 70 142 82 146 L158 146 C170 142 178 120 174 84 Z"
          fill="#5B3A29"
          stroke="#65432F"
          strokeWidth="3.5"
        />
      )}

      {/* Đầu lớn chibi */}
      <ellipse
        cx="120"
        cy="82"
        rx="48"
        ry="44"
        fill="#FFE4CE"
        stroke="#65432F"
        strokeWidth="3.5"
      />

      {/* Tóc mái nâu đen */}
      <path
        d="M70 78 C72 34 168 34 170 78 C162 62 146 58 134 66 C122 52 106 56 96 66 C86 58 76 66 70 78 Z"
        fill="#5B3A29"
        stroke="#65432F"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />

      {/* Kẹp hoa trắng cho nữ */}
      {isGirl && (
        <g transform="translate(148, 52)">
          <circle cx="0" cy="-6" r="4.5" fill="#FFFFFF" stroke="#65432F" strokeWidth="1.5" />
          <circle cx="6" cy="0" r="4.5" fill="#FFFFFF" stroke="#65432F" strokeWidth="1.5" />
          <circle cx="0" cy="6" r="4.5" fill="#FFFFFF" stroke="#65432F" strokeWidth="1.5" />
          <circle cx="-6" cy="0" r="4.5" fill="#FFFFFF" stroke="#65432F" strokeWidth="1.5" />
          <circle cx="0" cy="0" r="3.5" fill="#FFD66B" />
        </g>
      )}

      {/* Mắt to anime + má hồng */}
      <ellipse cx="99" cy="86" rx="8" ry="10" fill="#4B2E1E" />
      <circle cx="96" cy="82" r="3" fill="#FFFFFF" />
      <ellipse cx="141" cy="86" rx="8" ry="10" fill="#4B2E1E" />
      <circle cx="138" cy="82" r="3" fill="#FFFFFF" />
      <ellipse cx="86" cy="96" rx="7" ry="4" fill="#F8A18D" opacity="0.7" />
      <ellipse cx="154" cy="96" rx="7" ry="4" fill="#F8A18D" opacity="0.7" />
      <path
        d="M113 98 Q120 105 127 98"
        fill="none"
        stroke="#65432F"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
};

interface MascotImageProps {
  scene: MascotSceneKey;
  customMascots?: Partial<Record<MascotSceneKey, string>>;
  persona?: MascotPersona;
  schoolLogo?: string;
  className?: string;
  alt?: string;
}

export const MascotImage: React.FC<MascotImageProps> = ({
  scene,
  customMascots,
  persona = 'minh_nam',
  schoolLogo,
  className = '',
  alt,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const meta = MASCOT_SCENE_CATALOG[scene];
  const src = customMascots?.[scene] || meta.defaultImageUrl;

  if (!src || imgFailed) {
    return (
      <div className={`overflow-hidden rounded-2xl bg-[#FFF5E6] ${className}`}>
        <ChibiSvgFallback scene={scene} persona={persona} schoolLogo={schoolLogo} />
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden rounded-2xl bg-[#FFF5E6] ${className}`}>
      <img
        src={src}
        alt={alt || `Nhân vật chibi FPT LearnLoop - ${meta.label}`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className="h-full w-full object-cover"
      />
      {schoolLogo && (
        <img
          src={schoolLogo}
          alt="Logo trường"
          referrerPolicy="no-referrer"
          className="absolute bottom-2 right-2 h-7 w-7 rounded-md bg-white/90 object-contain p-0.5 shadow-sm"
        />
      )}
    </div>
  );
};

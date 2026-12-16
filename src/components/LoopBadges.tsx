import React from 'react';
import { LoopStepStatus } from '../types/learnloop';

export const LOOP_STATUS_LABELS: Record<
  LoopStepStatus,
  { label: string; bg: string; border: string; text: string }
> = {
  ai_draft: {
    label: 'Bản nháp AI',
    bg: 'bg-[#EEF2F6]',
    border: 'border-[#CBD5E1]',
    text: 'text-[#334155]',
  },
  pending_review: {
    label: 'Chờ duyệt',
    bg: 'bg-[#FFF5D6]',
    border: 'border-[#E6B800]',
    text: 'text-[#734F00]',
  },
  approved: {
    label: 'Đã duyệt',
    bg: 'bg-[#E5F4FD]',
    border: 'border-[#0066B3]',
    text: 'text-[#004A82]',
  },
  needs_revision: {
    label: 'Cần điều chỉnh',
    bg: 'bg-[#FFE7D6]',
    border: 'border-[#E85D04]',
    text: 'text-[#8C3300]',
  },
  in_progress: {
    label: 'Đang thực hiện',
    bg: 'bg-[#FFF0E5]',
    border: 'border-[#F37021]',
    text: 'text-[#9C3C00]',
  },
  pending_confirmation: {
    label: 'Chờ xác nhận',
    bg: 'bg-[#FFF5D6]',
    border: 'border-[#D97706]',
    text: 'text-[#78350F]',
  },
  completed: {
    label: 'Hoàn thành',
    bg: 'bg-[#E9F6E2]',
    border: 'border-[#5CA347]',
    text: 'text-[#255C18]',
  },
};

export const LoopStatusTag: React.FC<{ status: LoopStepStatus }> = ({ status }) => {
  const cfg = LOOP_STATUS_LABELS[status];
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-xl border px-2.5 py-1 text-xs font-bold ${cfg.bg} ${cfg.border} ${cfg.text}`}
    >
      {cfg.label}
    </span>
  );
};

export const DemoDataTag: React.FC<{ label?: string }> = ({ label = 'Dữ liệu minh họa' }) => (
  <span className="inline-flex items-center whitespace-nowrap rounded-xl border border-[#E5C99B] bg-[#FFF5E6] px-2.5 py-1 text-xs font-bold text-[#65432F]">
    {label}
  </span>
);

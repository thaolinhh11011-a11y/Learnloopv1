import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  HelpCircle,
  Sparkles,
} from 'lucide-react';
import {
  KnowledgeId,
  KnowledgeNode,
  KnowledgeScoreSummary,
  LearningLoopPlan,
  MascotPersona,
  MascotSceneKey,
  NodeMasteryStatus,
} from '../types/learnloop';
import { DECIMAL_KNOWLEDGE_NODES, KNOWLEDGE_MAP_BY_ID } from '../data/decimalCurriculum';
import { MascotImage } from '../assets/mascots/mascotCatalog';

interface KnowledgeMapViewProps {
  breakdown: KnowledgeScoreSummary[];
  loop?: LearningLoopPlan;
  persona: MascotPersona;
  customMascots?: Partial<Record<MascotSceneKey, string>>;
  onStartStationPractice?: (knowledgeId: KnowledgeId) => void;
}

const STATUS_CONFIG: Record<
  NodeMasteryStatus,
  {
    label: string;
    bg: string;
    border: string;
    text: string;
    stationFill: string;
    icon: React.FC<{ className?: string }>;
  }
> = {
  mastered: {
    label: 'Đạt tiêu chí',
    bg: 'bg-[#E9F6E2]',
    border: 'border-[#5CA347]',
    text: 'text-[#255C18]',
    stationFill: '#B9DDA8',
    icon: CheckCircle2,
  },
  needs_reinforcement: {
    label: 'Cần củng cố',
    bg: 'bg-[#FFF5D6]',
    border: 'border-[#D99B00]',
    text: 'text-[#734F00]',
    stationFill: '#FFD66B',
    icon: Compass,
  },
  priority_support: {
    label: 'Ưu tiên hỗ trợ',
    bg: 'bg-[#FFE7D6]',
    border: 'border-[#E85D04]',
    text: 'text-[#8C3300]',
    stationFill: '#F37021',
    icon: AlertTriangle,
  },
  insufficient_data: {
    label: 'Chưa đủ dữ liệu',
    bg: 'bg-[#EEF2F6]',
    border: 'border-[#94A3B8]',
    text: 'text-[#475569]',
    stationFill: '#CBD5E1',
    icon: HelpCircle,
  },
};

export const KnowledgeMapView: React.FC<KnowledgeMapViewProps> = ({
  breakdown,
  loop,
  persona,
  customMascots,
  onStartStationPractice,
}) => {
  const [selectedId, setSelectedId] = useState<KnowledgeId>('TP-03');

  const getStationStatus = (nodeId: KnowledgeId): {
    status: NodeMasteryStatus;
    summary?: KnowledgeScoreSummary;
    reassessText?: string;
    inLoop: boolean;
  } => {
    const summary = breakdown.find((b) => b.knowledgeId === nodeId);
    const loopStep = loop?.steps.find((s) => s.knowledgeId === nodeId);

    // Nếu đã đánh giá lại đạt ở vòng lặp thì cập nhật trạng thái trạm lên đạt tiêu chí
    if (
      loopStep?.reassessmentCorrect !== undefined &&
      loopStep.reassessmentTotal &&
      loopStep.reassessmentCorrect >= loopStep.minCorrectRequired
    ) {
      return {
        status: 'mastered',
        summary,
        reassessText: `Đánh giá lại: ${loopStep.reassessmentCorrect}/${loopStep.reassessmentTotal}`,
        inLoop: true,
      };
    }

    return {
      status: summary?.masteryStatus ?? 'insufficient_data',
      summary,
      reassessText: loopStep?.practiceCompleted ? 'Đã luyện tập · Chờ đánh giá lại' : undefined,
      inLoop: Boolean(loopStep),
    };
  };

  const selectedNode: KnowledgeNode = KNOWLEDGE_MAP_BY_ID[selectedId];
  const selectedInfo = getStationStatus(selectedId);
  const selectedCfg = STATUS_CONFIG[selectedInfo.status];
  const selectedStep = loop?.steps.find((s) => s.knowledgeId === selectedId);

  return (
    <div className="space-y-6">
      {/* Thanh chú giải 4 trạng thái (màu + chữ + icon, không gắn nhãn yếu kém) */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#EBDCCB] bg-white px-5 py-3.5">
        <div>
          <h3 className="text-lg font-bold text-[#243247]">
            Vùng đất Tri thức Số thập phân (8 trạm)
          </h3>
          <p className="text-xs text-[#5B677A]">
            Bấm vào từng đảo trạm để xem kết quả chẩn đoán, kiến thức tiên quyết và nhiệm vụ củng cố.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {(Object.keys(STATUS_CONFIG) as NodeMasteryStatus[]).map((key) => {
            const cfg = STATUS_CONFIG[key];
            const Icon = cfg.icon;
            return (
              <span
                key={key}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold ${cfg.bg} ${cfg.border} ${cfg.text}`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                {cfg.label}
              </span>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Bản đồ tương tác: đảo/trạm, cầu, đường mòn, cây, mây, chibi */}
        <div className="relative overflow-hidden rounded-3xl border border-[#E5D5BE] bg-gradient-to-b from-[#E5F4FD] via-[#F2FAFF] to-[#FFF5E6] p-4 shadow-sm lg:col-span-8">
          <div className="relative aspect-[16/10] w-full min-h-[340px]">
            {/* SVG nền thiên nhiên: mây, biển, đảo, cầu nối & đường mòn */}
            <svg
              viewBox="0 0 1000 620"
              className="h-full w-full select-none"
              aria-label="Bản đồ vùng đất tri thức Số thập phân lớp 5"
            >
              {/* Mây trang trí */}
              <g fill="#FFFFFF" opacity="0.9">
                <ellipse cx="140" cy="70" rx="55" ry="22" />
                <ellipse cx="170" cy="62" rx="36" ry="18" />
                <ellipse cx="520" cy="58" rx="64" ry="20" />
                <ellipse cx="830" cy="84" rx="52" ry="19" />
              </g>

              {/* Đồi cỏ và vùng đất nối nhau */}
              <path
                d="M 40 440 Q 240 310 510 380 T 970 320 L 970 590 L 40 590 Z"
                fill="#E8F4DC"
              />
              <path
                d="M 30 510 Q 320 440 620 500 T 980 460 L 980 600 L 30 600 Z"
                fill="#FFF1D6"
              />

              {/* Cây cối minh họa */}
              {[
                { x: 65, y: 315 },
                { x: 315, y: 170 },
                { x: 560, y: 470 },
                { x: 790, y: 155 },
                { x: 930, y: 430 },
              ].map((tree, idx) => (
                <g key={idx} transform={`translate(${tree.x}, ${tree.y})`}>
                  <rect x="-4" y="14" width="8" height="18" rx="3" fill="#8C5E3C" />
                  <circle cx="0" cy="6" r="16" fill="#9CC889" />
                  <circle cx="-10" cy="12" r="11" fill="#B9DDA8" />
                  <circle cx="10" cy="12" r="11" fill="#B9DDA8" />
                </g>
              ))}

              {/* Đường mòn & cầu nối giữa 8 trạm */}
              {DECIMAL_KNOWLEDGE_NODES.slice(0, -1).map((node, i) => {
                const next = DECIMAL_KNOWLEDGE_NODES[i + 1];
                const x1 = node.mapPosition.x * 10;
                const y1 = node.mapPosition.y * 6;
                const x2 = next.mapPosition.x * 10;
                const y2 = next.mapPosition.y * 6;
                const mx = (x1 + x2) / 2;
                const my = (y1 + y2) / 2 - 24;
                return (
                  <g key={`${node.id}-${next.id}`}>
                    <path
                      d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`}
                      fill="none"
                      stroke="#D8B894"
                      strokeWidth="12"
                      strokeLinecap="round"
                    />
                    <path
                      d={`M ${x1} ${y1} Q ${mx} ${my} ${x2} ${y2}`}
                      fill="none"
                      stroke="#FFF9F0"
                      strokeWidth="4"
                      strokeDasharray="10 10"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}
            </svg>

            {/* Các trạm tương tác đặt theo tọa độ */}
            {DECIMAL_KNOWLEDGE_NODES.map((node) => {
              const info = getStationStatus(node.id);
              const cfg = STATUS_CONFIG[info.status];
              const Icon = cfg.icon;
              const isSelected = selectedId === node.id;

              return (
                <button
                  key={node.id}
                  type="button"
                  onClick={() => setSelectedId(node.id)}
                  style={{
                    left: `${node.mapPosition.x}%`,
                    top: `${node.mapPosition.y}%`,
                  }}
                  className={`group absolute -translate-x-1/2 -translate-y-1/2 rounded-2xl border-2 px-3 py-2 text-left transition-transform duration-150 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#0066B3]/40 ${
                    isSelected
                      ? 'z-20 scale-105 shadow-lg ring-4 ring-[#243247]/15'
                      : 'z-10 hover:scale-105 shadow-sm'
                  } ${cfg.bg} ${cfg.border}`}
                >
                  <div className="flex items-center gap-1.5">
                    <Icon className={`h-4 w-4 shrink-0 ${cfg.text}`} />
                    <span className="font-mono text-xs font-bold text-[#243247]">{node.id}</span>
                    {info.inLoop && (
                      <span className="rounded-md bg-[#243247] px-1.5 py-0.5 text-[10px] font-semibold text-white">
                        Lộ trình
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 whitespace-nowrap text-xs font-bold text-[#243247]">
                    {node.shortTitle}
                  </div>
                  <div className="mt-0.5 font-mono text-[11px] font-semibold tabular-nums text-[#475569]">
                    {info.summary && info.summary.totalCount > 0
                      ? `${info.summary.correctCount}/${info.summary.totalCount} đúng`
                      : 'Chưa đánh giá'}
                  </div>
                </button>
              );
            })}

            {/* Chibi Loopi đồng hành trên bản đồ */}
            <div className="pointer-events-none absolute bottom-3 left-3 hidden items-center gap-2.5 rounded-2xl border border-[#E6D5BD] bg-white/95 p-2 shadow-sm sm:flex">
              <MascotImage
                scene="chao"
                persona={persona}
                customMascots={customMascots}
                className="h-12 w-14 border border-[#F2E2CC]"
              />
              <div className="pr-2">
                <p className="text-xs font-bold text-[#243247]">Loopi đồng hành</p>
                <p className="text-[11px] text-[#5B677A]">
                  Chạm trạm cam/vàng để học tiếp!
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Chi tiết trạm đang chọn */}
        <div className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm lg:col-span-4">
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-[#0066B3]">
              Trạm {selectedNode.id} · {selectedNode.subject}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1 text-xs font-bold ${selectedCfg.bg} ${selectedCfg.border} ${selectedCfg.text}`}
            >
              <selectedCfg.icon className="h-3.5 w-3.5" />
              {selectedCfg.label}
            </span>
          </div>

          <h4 className="mt-2 text-lg font-extrabold text-[#243247]">{selectedNode.title}</h4>
          <p className="mt-1 text-xs leading-relaxed text-[#5B677A]">
            <strong className="text-[#243247]">Yêu cầu cần đạt:</strong>{' '}
            {selectedNode.curriculumRequirement}
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 rounded-2xl bg-[#FFF5E6] p-3.5">
            <div>
              <p className="text-[11px] font-medium text-[#65432F]">Kết quả chẩn đoán</p>
              <p className="font-mono text-lg font-bold tabular-nums text-[#243247]">
                {selectedInfo.summary && selectedInfo.summary.totalCount > 0
                  ? `${selectedInfo.summary.correctCount}/${selectedInfo.summary.totalCount}`
                  : '—'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#65432F]">Đánh giá lại</p>
              <p className="font-mono text-sm font-bold tabular-nums text-[#0066B3]">
                {selectedStep?.reassessmentCorrect !== undefined
                  ? `${selectedStep.reassessmentCorrect}/${selectedStep.reassessmentTotal} đạt`
                  : selectedStep
                    ? 'Đang mở luyện tập'
                    : 'Không cần học lại'}
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2 text-xs text-[#243247]">
            <div>
              <span className="font-bold text-[#65432F]">Kiến thức tiên quyết: </span>
              {selectedNode.prerequisites.length > 0 ? (
                <span className="font-mono font-semibold text-[#0066B3]">
                  {selectedNode.prerequisites.join(', ')}
                </span>
              ) : (
                <span>Trạm nền tảng đầu tiên</span>
              )}
            </div>
            <div className="rounded-2xl border border-[#F0E4D2] bg-[#FFFCF7] p-3 leading-relaxed">
              <p className="flex items-center gap-1.5 font-bold text-[#65432F]">
                <BookOpen className="h-3.5 w-3.5 text-[#F37021]" />
                Tóm tắt nhanh
              </p>
              <p className="mt-1 text-[#475569]">{selectedNode.summary}</p>
            </div>
          </div>

          {selectedStep ? (
            <div className="mt-4 space-y-2.5">
              <div className="rounded-2xl bg-[#FFF5E6] p-3 text-xs text-[#65432F]">
                <p className="flex items-center gap-1.5 font-bold">
                  <Sparkles className="h-3.5 w-3.5 text-[#F37021]" />
                  Nhiệm vụ trong lộ trình của em
                </p>
                <p className="mt-1">{selectedStep.completionCriteria}</p>
              </div>
              {onStartStationPractice && (
                <button
                  type="button"
                  onClick={() => onStartStationPractice(selectedNode.id)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F37021] px-4 py-3 text-sm font-bold text-white shadow-sm transition-colors hover:bg-[#E85D04]"
                >
                  Vào học & luyện tập trạm {selectedNode.id}
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              <div className="rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 text-xs text-[#475569]">
                Trạm này hiện chưa nằm trong danh sách củng cố bắt buộc của em. Em vẫn có thể mở bài học và tự luyện tập bất kỳ lúc nào.
              </div>
              {onStartStationPractice && (
                <button
                  type="button"
                  onClick={() => onStartStationPractice(selectedNode.id)}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-2xl border border-[#F37021] bg-[#FFF5E6] px-4 py-2.5 text-sm font-bold text-[#F37021] transition-colors hover:bg-[#FFEAD0]"
                >
                  Tự học & luyện tập trạm {selectedNode.id}
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

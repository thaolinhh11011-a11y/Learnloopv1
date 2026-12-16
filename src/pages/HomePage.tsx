import React from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Compass,
  GraduationCap,
  Layers,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { MascotSceneKey, UserRole } from '../types/learnloop';
import { MascotImage } from '../assets/mascots/mascotCatalog';
import { DemoDataTag } from '../components/LoopBadges';

interface HomePageProps {
  customMascots?: Partial<Record<MascotSceneKey, string>>;
  schoolLogo?: string;
  onEnterRole: (role: UserRole) => void;
  onJumpToCompare: () => void;
}

const SIX_STEPS = [
  {
    step: '01',
    title: 'Ghi nhận gián đoạn',
    desc: 'Giáo viên đánh dấu thời gian, bài học và yêu cầu cần đạt bị bỏ lỡ (không thu thập thông tin bệnh lý).',
  },
  {
    step: '02',
    title: 'Đánh giá chẩn đoán',
    desc: 'Học sinh làm bài kiểm tra ngắn từng câu, phân biệt rõ bỏ trống, làm sai và thiếu bằng chứng.',
  },
  {
    step: '03',
    title: 'AI phân tích lỗi sai',
    desc: 'Gemini AI phân tích dữ liệu ẩn danh theo mã kiến thức, chỉ ra giả thuyết hiểu sai và tiên quyết.',
  },
  {
    step: '04',
    title: 'Lộ trình cá nhân hóa',
    desc: 'Giáo viên rà soát, chỉnh sửa, sắp xếp thứ tự, đặt hạn và phê duyệt trước khi học sinh nhận.',
  },
  {
    step: '05',
    title: 'Luyện tập & Đánh giá lại',
    desc: 'Học sinh luyện tập cùng gợi ý của Loopi rồi làm câu tương đương mới để kiểm chứng tiến bộ.',
  },
  {
    step: '06',
    title: 'Giáo viên xác nhận & Lặp lại',
    desc: 'So sánh trước/sau trên Bản đồ Tri thức; giáo viên xác nhận hoàn thành hoặc mở vòng củng cố tiếp.',
  },
];

export const HomePage: React.FC<HomePageProps> = ({
  customMascots,
  schoolLogo,
  onEnterRole,
  onJumpToCompare,
}) => {
  return (
    <div className="space-y-16 pb-16">
      {/* Hero Section */}
      <section className="relative overflow-hidden rounded-[28px] border border-[#EBDCCB] bg-gradient-to-br from-[#FFF5E6] via-[#FFFCF7] to-[#E9F4FC] p-6 sm:p-10">
        <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
          <div className="flex flex-col justify-center space-y-5 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#65432F]">
              <span>Trường Tiểu học, THCS & THPT FPT Bắc Giang</span>
              <span aria-hidden="true">·</span>
              <span>Lớp 5A3</span>
              <span aria-hidden="true">·</span>
              <span>AI Educamp 2026–2027</span>
            </div>

            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-[#243247] sm:text-5xl">
              Không học lại tất cả –{' '}
              <span className="text-[#F37021]">Học đúng điều còn thiếu.</span>
            </h1>

            <p className="text-base font-bold text-[#0066B3] sm:text-lg">
              Mỗi bước nhỏ hôm nay – Vững vàng kiến thức ngày mai.
            </p>

            <p className="max-w-2xl text-base leading-relaxed text-[#475569]">
              LearnLoop đồng hành cùng em khám phá những kiến thức còn thiếu, xây dựng hành trình
              học tập phù hợp và tự tin bắt nhịp bài học.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onEnterRole('student')}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#F37021] px-6 py-3.5 text-base font-bold text-white shadow-sm transition-colors hover:bg-[#E85D04]"
              >
                Bắt đầu hành trình
                <ArrowRight className="h-5 w-5" />
              </button>
              <a
                href="#hanh-trinh"
                className="inline-flex items-center gap-2 rounded-2xl border-2 border-[#65432F]/20 bg-white px-5 py-3.5 text-base font-bold text-[#243247] transition-colors hover:border-[#F37021]"
              >
                Khám phá LearnLoop
              </a>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-[#E5D5BE] bg-white/90 p-4 shadow-sm lg:col-span-5">
            <div className="flex items-center justify-between gap-2 pb-3">
              <span className="text-xs font-bold text-[#65432F]">
                Hai bạn đồng hành Loopi (FPT Education)
              </span>
              <DemoDataTag label="Giai đoạn 1 · Lớp 5A3" />
            </div>
            <MascotImage
              scene="chao"
              customMascots={customMascots}
              schoolLogo={schoolLogo}
              className="aspect-[4/3] w-full border border-[#F2E2CC]"
              alt="Hai nhân vật chibi FPT chào mừng học sinh đến với LearnLoop"
            />
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs font-semibold text-[#475569]">
              <div className="rounded-xl bg-[#FFF5E6] px-2 py-2">
                <span className="block font-mono text-sm font-extrabold text-[#F37021]">8 trạm</span>
                Số thập phân
              </div>
              <div className="rounded-xl bg-[#E5F4FD] px-2 py-2">
                <span className="block font-mono text-sm font-extrabold text-[#0066B3]">6 bước</span>
                Vòng lặp kín
              </div>
              <div className="rounded-xl bg-[#E9F6E2] px-2 py-2">
                <span className="block font-mono text-sm font-extrabold text-[#255C18]">100%</span>
                Giáo viên duyệt
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Vấn đề thực tiễn */}
      <section id="gioi-thieu" className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-bold text-[#0066B3]">Vì sao LearnLoop ra đời?</p>
            <h2 className="text-2xl font-extrabold text-[#243247] sm:text-3xl">
              Giải quyết đúng khoảng trống sau gián đoạn học tập
            </h2>
          </div>
          <button
            type="button"
            onClick={onJumpToCompare}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#0066B3] bg-[#E5F4FD] px-4 py-2 text-xs font-bold text-[#004A82] hover:bg-[#D0EAFA]"
          >
            Xem 2 hồ sơ cùng điểm khác lỗi sai
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
          {[
            {
              title: 'Học sinh quay lại lớp',
              desc: 'Sau nghỉ ốm, nghỉ thi đấu hoặc kỳ nghỉ, các em thường lúng túng không biết mình hổng từ đâu nên dễ ngại học lại cả chương.',
            },
            {
              title: 'Giáo viên mất nhiều giờ soạn',
              desc: 'Thiết kế phiếu ôn riêng cho từng em sau gián đoạn tốn nhiều thời gian. AI hỗ trợ gợi ý, giáo viên giữ quyền quyết định chuyên môn.',
            },
            {
              title: 'Phụ huynh thiếu định hướng',
              desc: 'Cha mẹ muốn kèm con nhưng dễ giao tràn lan bài tập không đúng điểm hổng, khiến con áp lực không cần thiết.',
            },
            {
              title: 'Khác biệt cốt lõi của LearnLoop',
              desc: 'Không phải kho đề hay chatbot tự do. Hệ thống phân biệt củng cố thông thường với gián đoạn thực sự và khép kín đến khi đạt.',
            },
          ].map((item) => (
            <div
              key={item.title}
              className="rounded-3xl border border-[#E5D5BE] bg-white p-5 shadow-sm"
            >
              <h3 className="text-base font-extrabold text-[#243247]">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Infographic 6 bước */}
      <section id="hanh-trinh" className="space-y-6 rounded-[28px] border border-[#E5D5BE] bg-[#FFF5E6]/65 p-6 sm:p-8">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold text-[#F37021]">Quy trình khép kín</p>
          <h2 className="text-2xl font-extrabold text-[#243247] sm:text-3xl">
            Vòng lặp học tập 6 bước tại LearnLoop
          </h2>
          <p className="text-sm text-[#475569]">
            Không bắt học sinh học lại mọi nội dung đã biết, cũng không kết thúc chỉ vì đã làm đủ số bài.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {SIX_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-[#E5D5BE] bg-white p-5 shadow-sm"
            >
              <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#F37021] font-mono text-xs font-extrabold text-white">
                {item.step}
              </span>
              <h3 className="mt-3 text-base font-extrabold text-[#243247]">{item.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#475569]">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Ba thẻ vai trò */}
      <section id="ba-vai-tro" className="space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold text-[#0066B3]">Ba vai trò phối hợp</p>
          <h2 className="text-2xl font-extrabold text-[#243247] sm:text-3xl">
            Chọn không gian trải nghiệm theo vai trò
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="flex flex-col justify-between rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#FFF5E6] text-[#F37021]">
                  <GraduationCap className="h-6 w-6" />
                </span>
                <DemoDataTag label="Lớp 5A3" />
              </div>
              <h3 className="mt-4 text-xl font-extrabold text-[#243247]">Không gian Học sinh</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                Giao diện truyện tranh ấm áp cùng bạn đồng hành Loopi. Làm bài chẩn đoán từng câu,
                khám phá Bản đồ Tri thức và luyện tập đúng phần còn thiếu.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterRole('student')}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#F37021] px-4 py-3 text-sm font-bold text-white hover:bg-[#E85D04]"
            >
              Vào không gian Học sinh
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E5F4FD] text-[#0066B3]">
                  <Layers className="h-6 w-6" />
                </span>
                <span className="text-xs font-bold text-[#0066B3]">Quyết định chuyên môn</span>
              </div>
              <h3 className="mt-4 text-xl font-extrabold text-[#243247]">Không gian Giáo viên</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                Ghi nhận gián đoạn, quản lý lớp 5A3, kho kiến thức, ngân hàng câu hỏi, chạy Gemini AI
                phân tích, chỉnh sửa lộ trình và xác nhận hoàn thành.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterRole('teacher')}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#0066B3] px-4 py-3 text-sm font-bold text-white hover:bg-[#004E8A]"
            >
              Vào không gian Giáo viên
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <div className="flex flex-col justify-between rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
            <div>
              <div className="flex items-center justify-between">
                <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-[#E9F6E2] text-[#255C18]">
                  <Users className="h-6 w-6" />
                </span>
                <span className="text-xs font-bold text-[#255C18]">Đồng hành nhẹ nhàng</span>
              </div>
              <h3 className="mt-4 text-xl font-extrabold text-[#243247]">Không gian Phụ huynh</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#475569]">
                Nắm rõ con cần củng cố đúng trạm nào, tiến bộ trước/sau ra sao và lời khuyên cụ thể
                của giáo viên để hỗ trợ tại nhà đúng trọng tâm.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onEnterRole('parent')}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#243247] px-4 py-3 text-sm font-bold text-white hover:bg-[#152030]"
            >
              Vào không gian Phụ huynh
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* Điểm nổi bật: Knowledge Map, Learning Loop, Loopi */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#0066B3]">
            <MapPin className="h-5 w-5" />
            Knowledge Map trực quan
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#475569]">
            8 trạm kiến thức Số thập phân kết nối bằng cầu và đường mòn, hiển thị rõ màu sắc kèm
            biểu tượng và chữ: Đạt tiêu chí, Cần củng cố, Ưu tiên hỗ trợ, Chưa đủ dữ liệu.
          </p>
        </div>

        <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#F37021]">
            <RefreshCw className="h-5 w-5" />
            Learning Loop kiểm chứng trước/sau
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#475569]">
            Không kết luận làm chủ chỉ từ 1 câu đúng. Mỗi trạm đều có bài luyện tập và bộ câu
            đánh giá lại tương đương để đo sự tiến bộ thực chất.
          </p>
        </div>

        <div className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#65432F]">
            <Sparkles className="h-5 w-5 text-[#F37021]" />
            Loopi đồng hành an toàn
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[#475569]">
            Loopi là một trong hai bạn chibi đồng phục FPT do học sinh lựa chọn (không phải robot),
            chỉ sử dụng gợi ý đã được giáo viên phê duyệt, không mở chatbot tự do cho trẻ.
          </p>
        </div>
      </section>

      {/* Cơ sở khoa học & Digital School */}
      <section className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm sm:p-8 space-y-6">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-bold text-[#0066B3]">Cơ sở khoa học & Định hướng Digital School</p>
          <h2 className="text-2xl font-extrabold text-[#243247]">
            Ba trụ cột sư phạm kết hợp Gemini AI có kiểm duyệt
          </h2>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-5">
            <h3 className="text-sm font-extrabold text-[#243247]">1. Đánh giá chẩn đoán</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Phân rã theo từng mã kiến thức (<span className="font-mono">TP-01..TP-08</span>) thay vì
              chỉ nhìn một điểm tổng, phân biệt bỏ trống với trả lời sai và tránh kết luận vội khi thiếu bằng chứng.
            </p>
          </div>
          <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-5">
            <h3 className="text-sm font-extrabold text-[#243247]">2. Học tập cá nhân hóa</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Gemini AI hỗ trợ phân tích lỗi sai và đề xuất thứ tự trạm tiên quyết trên dữ liệu ẩn danh;
              giáo viên giữ quyền chỉnh sửa, duyệt và giao lộ trình.
            </p>
          </div>
          <div className="rounded-2xl border border-[#E5D5BE] bg-[#FFFCF7] p-5">
            <h3 className="text-sm font-extrabold text-[#243247]">3. Học tập làm chủ (Mastery)</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-[#475569]">
              Mỗi trạm chỉ đóng vòng khi học sinh hoàn thành luyện tập và vượt bài đánh giá lại bằng câu
              tương đương mới, sẵn sàng mở rộng sang Tiếng Việt, Khoa học, Lịch sử và Địa lí.
            </p>
          </div>
        </div>
      </section>

      {/* Hướng dẫn từng vai trò, FAQ & Bảo mật */}
      <section
        id="huong-dan"
        className="rounded-3xl border border-[#E5D5BE] bg-white p-6 shadow-sm sm:p-8"
      >
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-lg font-extrabold text-[#243247]">
              <Compass className="h-5 w-5 text-[#F37021]" />
              Hướng dẫn thử nghiệm & Câu hỏi thường gặp (FAQ)
            </h3>
            <ul className="space-y-2 text-sm text-[#475569]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#5CA347]" />
                <span>
                  <strong>So sánh 2 hồ sơ 10/16 điểm:</strong> Vào Không gian Giáo viên →{' '}
                  <em>AI & Đối chiếu 2 hồ sơ</em> để thấy Văn Gia Khang (hổng TP-02/03) và Ngụy Mai
                  Nhi (hổng TP-07/08) nhận hai lộ trình khác hẳn nhau.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#5CA347]" />
                <span>
                  <strong>Chạy trọn vẹn 6 bước:</strong> Chọn học sinh{' '}
                  <em>Nguyễn Tuấn Long (HS-5A3-03)</em> để làm bài chẩn đoán, bấm{' '}
                  <em>Phân tích bằng Gemini AI</em> ở Không gian Giáo viên, duyệt lộ trình, luyện
                  tập, đánh giá lại và xuất CSV minh chứng.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#5CA347]" />
                <span>
                  <strong>Khi AI gặp lỗi hoặc hết hạn mức:</strong> Hệ thống tự chuyển sang phương
                  án quy tắc và gắn nhãn rõ ràng, không bao giờ giả lập thành Gemini AI.
                </span>
              </li>
            </ul>
          </div>

          <div id="bao-mat" className="space-y-3 rounded-2xl bg-[#FFF5E6] p-5">
            <h3 className="flex items-center gap-2 text-lg font-extrabold text-[#65432F]">
              <ShieldCheck className="h-5 w-5 text-[#0066B3]" />
              Chính sách bảo vệ trẻ em & An toàn dữ liệu
            </h3>
            <p className="text-sm leading-relaxed text-[#475569]">
              Không thu thập thông tin bệnh lý khi ghi nhận gián đoạn. Không hiển thị quảng cáo hay
              bảng xếp hạng gây áp lực. Khi gọi Gemini AI từ máy chủ, hệ thống chỉ gửi mã ẩn danh (
              <code className="font-mono">HS-5A3-01</code>), mạch kiến thức và bài làm—tuyệt đối
              không gửi họ tên thật. Chế độ Dữ liệu thật chỉ mở sau khi xác thực và kiểm thử phân
              quyền backend.
            </p>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E5D5BE] pt-8 text-xs text-[#5B677A]">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="font-bold text-[#243247]">
              LearnLoop · Trường Tiểu học, THCS & THPT FPT Bắc Giang · Định hướng Digital School
            </p>
            <p>
              AI Educamp 2026–2027 · Giai đoạn 1 & 2 (Phạm vi lớp 5A3, Toán Số thập phân) · Sản
              phẩm dự án giáo dục cấp trường, không tuyên bố đại diện phê duyệt chính thức của FPT Education.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-semibold">
            <a href="#gioi-thieu" className="hover:text-[#243247]">
              Giới thiệu
            </a>
            <a href="#hanh-trinh" className="hover:text-[#243247]">
              Vòng lặp 6 bước
            </a>
            <a href="#huong-dan" className="hover:text-[#243247]">
              Hướng dẫn & FAQ
            </a>
            <a href="#bao-mat" className="hover:text-[#243247]">
              Bảo mật trẻ em
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

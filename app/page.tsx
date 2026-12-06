import PacketGenerator from "@/components/PacketGenerator";
import { PageHead } from "@/components/ui";

export default function Home() {
  return (
    <main className="page">
      <PageHead step="01" stage="인쇄 전" title="시험지 준비" lead="원본 PDF에 표지와 스캔 인식용 QR을 더해요." />
      <PacketGenerator />
    </main>
  );
}

import SimpleSplitter from "@/components/SimpleSplitter";
import { PageHead } from "@/components/ui";

export default function SplitPage() {
  return (
    <main className="page">
      <PageHead
        step="+"
        stage="QR 없는 시험지"
        title="장수대로 나누기"
        lead="QR도 표지 번호도 없는 스캔이나 사진을 순서대로 N장씩 잘라 PDF로 만들어요. 파일은 브라우저 밖으로 나가지 않아요."
      />
      <SimpleSplitter />
    </main>
  );
}

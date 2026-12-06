import ScanSorter from "@/components/ScanSorter";

export default function SortPage() {
  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 24px" }}>
      <h1 style={{ margin: 0 }}>스캔 분류</h1>
      <p style={{ color: "var(--muted)", marginTop: 4 }}>
        복합기로 한 번에 스캔한 PDF를 넣으면 페이지 QR로 학생별 묶음을 나누고 빠진 면을 찾습니다. 파일은 브라우저 밖으로 나가지 않습니다.
      </p>
      <ScanSorter />
    </main>
  );
}

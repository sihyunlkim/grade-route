import PacketGenerator from "@/components/PacketGenerator";

export default function Home() {
  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 24px" }}>
      <h1 style={{ margin: 0 }}>GradeRoute</h1>
      <p style={{ color: "var(--muted)", marginTop: 4 }}>
        1단계 · 시험지 양식 만들기: 표지 추가 + 모든 면에 페이지 QR 찍기
      </p>
      <PacketGenerator />
    </main>
  );
}

import RosterEditor from "@/components/RosterEditor";

export default function StudentsPage() {
  return (
    <main style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 24px" }}>
      <h1 style={{ margin: 0 }}>학생 명단</h1>
      <p style={{ color: "var(--muted)", marginTop: 4 }}>
        명단은 이 컴퓨터의 이 브라우저에만 저장됩니다. 서버로 보내지 않습니다. 시험지, 결과, PDF는 저장하지 않습니다.
      </p>
      <RosterEditor />
    </main>
  );
}

import RosterEditor from "@/components/RosterEditor";
import { PageHead } from "@/components/ui";

export default function StudentsPage() {
  return (
    <main className="page">
      <PageHead step="03" stage="학생 관리" title="학생 명단" lead="학생 번호로 답안지를 연결해요. 이름이 같아도 번호는 달라야 해요." />
      <RosterEditor />
    </main>
  );
}

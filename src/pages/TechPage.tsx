import PublicShell from '../public/PublicShell';
import { ASSIGN_WEIGHTS } from '../algo/assign';

export default function TechPage() {
  return (
    <PublicShell active="#/tech">
      <main className="plain page-top">
        <h1>기술 소개</h1>
        <p>어려운 말보다, 화면이 실제로 하는 계산만 적습니다. 아래 내용은 브라우저 안의 계획과 시뮬레이션에 해당합니다.</p>
        <h2>구역을 나누는 방법</h2>
        <p>그린 구역을 드론 수만큼 나눕니다. 각 드론은 자기 구역을 왕복하며 촬영합니다. 왕복 간격은 카메라가 한 번에 보는 땅의 너비와, 사진이 겹치는 비율로 정합니다. 높이 날수록 한 번에 보는 땅은 넓어집니다.</p>
        <h2>촬영과 확인</h2>
        <p>지도의 칸은 아직 안 본 곳, 촬영한 곳, 확인한 곳으로 나뉩니다. 드론이 지나갔다고 수색이 끝난 것은 아닙니다. 사진을 보고 확인해야 확인 완료가 됩니다.</p>
        <h2>멈춘 뒤 누구를 보낼지</h2>
        <p>발표에서는 가장 가까운 드론이 이어받는다고 설명했습니다. 비교용으로 그 방식도 남아 있습니다. 기본 방식은 아래 항목을 함께 보고, 점수가 낮은 드론을 고릅니다. 통신이 끊겼거나, 고장 났거나, 배터리가 너무 적거나, 돌아올 힘이 없으면 후보에서 빠집니다.</p>
        <table>
          <thead><tr><th>보는 것</th><th>비중</th></tr></thead>
          <tbody>
            <tr><td>거리</td><td>{ASSIGN_WEIGHTS.distance}</td></tr>
            <tr><td>도착까지 걸리는 시간</td><td>{ASSIGN_WEIGHTS.eta}</td></tr>
            <tr><td>배터리</td><td>{ASSIGN_WEIGHTS.battery}</td></tr>
            <tr><td>예상 에너지</td><td>{ASSIGN_WEIGHTS.energy}</td></tr>
            <tr><td>이미 맡은 일의 양</td><td>{ASSIGN_WEIGHTS.progress}</td></tr>
            <tr><td>속도</td><td>{ASSIGN_WEIGHTS.performance}</td></tr>
            <tr><td>통신 상태</td><td>{ASSIGN_WEIGHTS.link}</td></tr>
            <tr><td>기체 이상</td><td>{ASSIGN_WEIGHTS.fault}</td></tr>
            <tr><td>임무 우선순위</td><td>{ASSIGN_WEIGHTS.priority}</td></tr>
            <tr><td>돌아올 수 있는지</td><td>{ASSIGN_WEIGHTS.rth}</td></tr>
          </tbody>
        </table>
        <p>이 비중은 프로그램에 들어 있는 값입니다. 실제 구조에서 더 빠르다는 뜻은 아닙니다.</p>
      </main>
    </PublicShell>
  );
}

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
        <h2>발표에서 말한 변화</h2>
        <p>처음에는 한 기기에서만 쓰고, 사람이 승인해야 다른 드론이 이어받았습니다. 이후 6자리 코드나 QR과 이름만으로 참여하게 바꿨고, 멈춤을 알아채면 다른 드론이 남은 구역을 이어받게 했습니다. 발표 설명은 가장 가까운 드론이 이어받는 방식이었습니다. 지금 시뮬레이터는 거리와 함께 배터리, 통신도 비교합니다.</p>
        <h2>출발이 된 숫자</h2>
        <p>2025년 한 해 실종 신고는 실종아동등 54,569건(<a href="https://www.index.go.kr/unity/potal/main/EachDtlPageDetail.do?idx_cd=1610">e-나라지표, 경찰청</a>)과 성인 70,814건(<a href="https://www.ngetnews.com/news/articleView.html?idxno=553151">뉴스저널리즘, 국회입법조사처 분석</a>)을 더한 125,383건입니다. 2026.12.15 확인.</p>
        <p>드론 1대 최대 비행 시간은 DJI 공식 사양 <a href="https://enterprise.dji.com/matrice-30/specs">Matrice 30 41분</a>, <a href="https://enterprise.dji.com/mavic-3-enterprise/specs">Mavic 3E 45분</a>, <a href="https://enterprise.dji.com/matrice-350-rtk/specs">Matrice 350 RTK 55분</a>이며 바람과 짐이 없는 조건입니다. 실제 비행은 더 짧을 수 있습니다. 2026.12.15 확인.</p>
        <p>실제 드론 연결은 모의 테스트까지입니다. 실제 비행 시험과 수색 봉사단의 사용 반응은 아직 확인하지 않았습니다.</p>
      </main>
    </PublicShell>
  );
}

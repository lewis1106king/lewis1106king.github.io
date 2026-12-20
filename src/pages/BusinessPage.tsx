import PublicShell from '../public/PublicShell';

export default function BusinessPage() {
  return (
    <PublicShell active="#/">
      <main className="plain page-top">
        <h1>발표 사업 자료</h1>
        <p>아래 숫자는 메이커데이 발표 자료의 출처와 우리 결정, 가정을 옮긴 것입니다. 지불 의사 조사는 하지 않았습니다.</p>
        <ul>
          <li>QGroundControl: 무료, 설치형. 출처 <a href="https://qgroundcontrol.com/">qgroundcontrol.com</a>. 2026.12.15 확인.</li>
          <li>DJI FlightHub 2 Business 12개월 2,650,000원. 출처 국내 판매점 drone-box.co.kr, ecorobotech.co.kr. 2026.12.15 확인.</li>
          <li>DFOS 관제 월 600,000원, 1년 결제 6,000,000원. 출처 <a href="https://www.dfos.kr/license">dfos.kr/license</a>.</li>
          <li>TEAM S 제안: 1년 48만 원, 도입 지원 20만 원. 우리 결정.</li>
        </ul>
        <p>첫해 한 곳 68만 원, 서버와 주소 1년 약 74만 원, 두 곳이면 본전, 다섯 곳이면 약 173만 원이 남는다는 내용은 발표의 가정입니다.</p>
      </main>
    </PublicShell>
  );
}

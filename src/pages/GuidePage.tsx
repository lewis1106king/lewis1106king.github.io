import PublicShell from '../public/PublicShell';

export default function GuidePage() {
  return (
    <PublicShell active="#/guide">
      <main className="plain page-top">
        <h1>이용 안내</h1>
        <h2>먼저 모의로 보기</h2>
        <p>모의 시뮬레이터는 가입 없이 바로 실행됩니다. 시작을 누르면 가상 드론이 움직입니다. 드론 고장 발생은 화면 속 시험이며, 실제 기체에 명령을 보내지 않습니다.</p>
        <h2>여러 사람이 같이 보기</h2>
        <p>실제 드론 관제에서 임무를 만들면 6자리 코드와 QR이 나옵니다. 다른 사람은 코드나 QR과 이름을 넣고 들어옵니다. 발표 자료의 사용 방법과 같습니다.</p>
        <h2>실제 기체</h2>
        <p>Chrome 또는 Edge에서 MAVLink USB, 또는 직접 연 WebSocket 주소로 상태를 읽을 수 있습니다. DJI 소비자용 기체는 이 브라우저에 바로 연결되지 않습니다. 시동과 이륙은 조종사가 확인한 뒤에만 보냅니다. 이 웹은 비행제어장치가 아닙니다.</p>
        <h2>아직 아닌 것</h2>
        <ul>
          <li>실제 드론 비행 시험은 발표 기준으로 아직입니다. 모의 연결 시험까지입니다.</li>
          <li>서버 로그인이 없습니다. 화면의 역할 구분은 이 브라우저에서만 적용됩니다.</li>
          <li>여러 기기 맞춤은 공개 MQTT 중계를 쓰는 개발·시연 환경입니다. 코드를 아는 기기는 상태를 볼 수 있습니다.</li>
          <li>사진과 마지막 목격 위치는 공개 중계로 올리지 않고 이 브라우저에 둡니다.</li>
        </ul>
        <p><a href="#/control">관제센터로 이동</a> · <a href="#/present">발표 모드</a> · <a href="#/records">모의 기록</a></p>
      </main>
    </PublicShell>
  );
}

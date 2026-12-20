import PublicShell from '../public/PublicShell';

export default function ControlPage() {
  return (
    <PublicShell active="#/control">
      <main className="plain page-top">
        <h1>관제센터</h1>
        <p>시뮬레이터와 관제센터는 분리되어 있습니다. 아래에서 모드를 고릅니다.</p>
        <section>
          <h2>모의 관제 모드</h2>
          <p>브라우저 안의 임무 기록과 지도를 다룹니다. 실제 기체에 명령을 보내지 않습니다.</p>
          <a className="btn-solid" href="#/workspace">모의 관제 시작</a>
        </section>
        <section>
          <h2>실제 드론 연결 모드</h2>
          <p>실제 연결은 아직 켤 수 없습니다. MAVLink, PX4, ArduPilot 연동은 코드에 읽기 구조만 있고, 하드웨어 비행 시험과 안전 검증, 인증된 서버가 끝나지 않았습니다.</p>
          <button type="button" className="btn-line" disabled>실제 드론 연결 모드 · 비활성</button>
          <p>공개 MQTT 중계는 인증이 없어 실제 기체 제어에 쓰지 않습니다. 시동과 이륙 명령도 이 화면에서 보내지 않습니다.</p>
        </section>
      </main>
    </PublicShell>
  );
}

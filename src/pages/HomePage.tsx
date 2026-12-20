import { useEffect, useMemo, useState } from 'react';
import PublicShell from '../public/PublicShell';
import HeroSim from '../public/HeroSim';
import SimMap from '../public/SimMap';
import { defaultConfig, SearchSim, type SimSnapshot } from '../sim/engine';

const media = (name: string) => `${import.meta.env.BASE_URL}media/${name}`;

const STEPS = [
  { title: '수색 지역 설정', text: '지도 위에 찾을 구역을 그립니다.' },
  { title: '드론별 구역 배정', text: '여러 대가 서로 다른 구역을 맡습니다.' },
  { title: '동시 탐색', text: '각 드론이 자기 구역을 오가며 촬영합니다.' },
  { title: '이상 감지', text: '통신이 끊기거나 배터리가 부족하면 표시합니다.' },
  { title: '남은 임무 이어받기', text: '다른 드론이 아직 끝나지 않은 구역을 이어받습니다.' },
  { title: '결과 확인', text: '촬영한 곳과 아직 확인하지 않은 곳을 구분해 봅니다.' },
];

function storyFrames(): SimSnapshot[] {
  const sim = new SearchSim(defaultConfig({ droneCount: 3, failAtS: null, failKind: null, gpsNoiseM: 0 }));
  const frames = [sim.snapshot()];
  for (let i = 0; i < 8; i += 1) sim.step();
  frames.push(sim.snapshot());
  for (let i = 0; i < 70; i += 1) sim.step();
  frames.push(sim.snapshot());
  sim.inject('lost', 'D01');
  frames.push(sim.snapshot());
  for (let i = 0; i < 16; i += 1) sim.step();
  frames.push(sim.snapshot());
  for (let i = 0; i < 50; i += 1) sim.step();
  frames.push(sim.snapshot());
  return frames;
}

export default function HomePage() {
  const frames = useMemo(() => storyFrames(), []);
  const [step, setStep] = useState(0);
  const home = defaultConfig().home;

  useEffect(() => {
    const nodes = [...document.querySelectorAll<HTMLElement>('[data-step]')];
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      setStep(Number((visible.target as HTMLElement).dataset.step ?? 0));
    }, { threshold: 0.55 });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);

  return (
    <PublicShell active="#/">
      <section className="hero">
        <div>
          <p className="eyebrow">TEAM S</p>
          <h1>다중 드론 협력 수색 및 통합 관제 시스템</h1>
          <p className="lead">여러 대의 드론이 수색 구역을 분담하고, 일부 드론에 장애가 발생하면 다른 드론이 남은 임무를 이어받는 협력 수색 시스템입니다.</p>
          <div className="hero-actions">
            <a className="btn-solid" href="#/lab">시뮬레이터 체험하기</a>
            <a className="btn-line" href="#/tech">시스템 소개</a>
            <a className="btn-line" href="#/control">관제센터 접속</a>
          </div>
          <p className="fine">오른쪽 지도는 브라우저 안의 모의 비행입니다. 실제 구조 활동이 아닙니다.</p>
        </div>
        <HeroSim />
      </section>

      <section className="band">
        <div className="band-copy">
          <h2>넓은 곳을 오래 찾아야 하지만, 드론 한 대는 금방 멈춥니다.</h2>
          <p>마송고등학교 팀의 발표에서 출발한 질문입니다. 드론 수업에서 직접 날려 보다가, 드론이 멈추면 수색을 어떻게 이어갈지 고민했습니다.</p>
          <dl className="facts">
            <div>
              <dt>약 12.5만 건</dt>
              <dd>2025년 한 해 실종 신고. 실종아동등 54,569건(<a href="https://www.index.go.kr/unity/potal/main/EachDtlPageDetail.do?idx_cd=1610">e-나라지표, 경찰청</a>)과 성인 70,814건(<a href="https://www.ngetnews.com/news/articleView.html?idxno=553151">뉴스저널리즘, 국회입법조사처 분석</a>)을 더한 125,383건입니다. 2026.12.15 확인.</dd>
            </div>
            <div>
              <dt>40~55분</dt>
              <dd>드론 1대 최대 비행 시간. DJI 공식 사양 <a href="https://enterprise.dji.com/matrice-30/specs">Matrice 30 41분</a>, <a href="https://enterprise.dji.com/mavic-3-enterprise/specs">Mavic 3E 45분</a>, <a href="https://enterprise.dji.com/matrice-350-rtk/specs">Matrice 350 RTK 55분</a>이며 바람과 짐이 없는 조건입니다. 실제 비행은 더 짧을 수 있습니다. 2026.12.15 확인.</dd>
            </div>
          </dl>
        </div>
        <figure>
          <img src={media('mountain.jpg')} alt="산과 숲이 있는 풍경. 실제 수색 현장이 아닌 설명용 사진입니다." />
          <figcaption>설명용 사진 · Kalen Emsley · Unsplash License · 실제 수색 현장이 아닙니다.</figcaption>
        </figure>
      </section>

      <section className="plain">
        <h2>해결하려는 문제</h2>
        <div className="split-list">
          <p>한 대로 넓은 지역을 보면 시간이 오래 걸리고, 배터리가 먼저 떨어집니다.</p>
          <p>통신이 끊기거나 기체가 멈추면 남은 곳을 누가 찾을지 바로 정하기 어렵습니다.</p>
          <p>이미 본 곳과 아직 보지 않은 곳이 섞이면, 여러 대를 관리하는 사람이 지칩니다.</p>
        </div>
        <h2>이렇게 나눕니다</h2>
        <div className="split-list">
          <p>구역을 나눠 동시에 찾고, 지도에서 진행을 봅니다.</p>
          <p>이상이 생기면 남은 임무를 다른 드론에 넘깁니다. 거리, 배터리, 통신 상태를 함께 봅니다.</p>
          <p>촬영 기록과 진행 상황을 한곳에서 확인합니다.</p>
        </div>
        <figure className="wide-photo">
          <img src={media('drone.jpg')} alt="숲 위를 나는 드론. 설명용 사진이며 이 팀의 실제 비행 기록이 아닙니다." />
          <figcaption>설명용 사진 · Unsplash, photo-1473968512647 · Unsplash License · 실제 수색이나 이 팀의 비행 장면이 아닙니다.</figcaption>
        </figure>
      </section>

      <section className="story">
        <div className="story-map">
          <p className="sim-label">시뮬레이션 장면 · 실제 엔진으로 미리 계산한 상태</p>
          <SimMap snap={frames[step] ?? frames[0]} satellite={false} home={home} faultAt={step >= 3 ? frames[3]?.drones.find((drone) => drone.id === 'D01') ?? null : null} />
          <ol className="legend-mini">
            <li>회색: 아직 촬영하지 않음</li>
            <li>하늘색: 촬영함</li>
            <li>초록: 확인까지 끝남</li>
          </ol>
        </div>
        <div className="story-steps">
          {STEPS.map((item, index) => (
            <article key={item.title} data-step={index} className={step === index ? 'on' : ''}>
              <p>{index + 1}</p>
              <h2>{item.title}</h2>
              <p>{item.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="plain">
        <h2>발표에서 말한 변화</h2>
        <p>처음에는 한 기기에서만 쓰고, 사람이 승인해야 다른 드론이 이어받았습니다. 이후 6자리 코드나 QR과 이름만으로 참여하게 바꿨고, 멈춤을 알아채면 다른 드론이 남은 구역을 이어받게 했습니다. 발표 설명은 가장 가까운 드론이 이어받는 방식이었습니다. 지금 시뮬레이터는 거리와 함께 배터리, 통신도 비교합니다. 두 방식의 차이는 성능 검증 페이지의 측정값으로만 말합니다.</p>
        <p>실제 드론 연결은 모의 테스트까지입니다. 실제 비행 시험과 수색 봉사단의 사용 반응은 아직 확인하지 않았습니다.</p>
        <p><a href="#/lab">시뮬레이터</a> · <a href="#/bench">성능 검증 결과</a> · <a href="#/present">발표 모드</a> · <a href="#/control">관제센터</a></p>
      </section>

      <section className="plain">
        <h2>만든 사람</h2>
        <p>마송고등학교 김정우, 김상현. 메이커데이 최종 발표 제목은 「멈추지 않는 드론 수색」입니다. 수상 기록은 발표 자료에 없어 적지 않습니다.</p>
      </section>

      <section className="plain">
        <h2>사업 자료</h2>
        <p>발표의 가격과 비용 가정은 소개 홈의 핵심 설명이 아닙니다. <a href="#/business">별도 자료</a>에 출처와 함께 옮겨 두었습니다.</p>
      </section>

      <footer className="public-foot">
        <a href="https://github.com/lewis1106king/lewis1106king.github.io">GitHub 저장소</a>
        <p>지도 © OpenStreetMap. 위성 영상 Tiles © Esri. 이전 발표 화면은 <a href="https://lewis1106king.github.io/">lewis1106king.github.io</a>에 있습니다.</p>
        <p>이 페이지의 움직이는 지도는 시뮬레이션입니다.</p>
      </footer>
    </PublicShell>
  );
}

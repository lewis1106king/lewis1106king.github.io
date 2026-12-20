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
    const pick = () => {
      const mapBox = document.querySelector('.story-map')?.getBoundingClientRect();
      const anchor = window.innerWidth <= 900 && mapBox ? mapBox.bottom + 36 : window.innerHeight * 0.42;
      let best = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      for (const node of nodes) {
        const heading = node.querySelector('h2') ?? node;
        const rect = heading.getBoundingClientRect();
        const dist = Math.abs(rect.top + rect.height / 2 - anchor);
        if (dist < bestDist) {
          bestDist = dist;
          best = Number(node.dataset.step ?? 0);
        }
      }
      setStep(best);
    };
    const observer = new IntersectionObserver(() => pick(), { threshold: [0, 0.2, 0.4, 0.6, 0.8, 1] });
    nodes.forEach((node) => observer.observe(node));
    window.addEventListener('scroll', pick, { passive: true });
    window.addEventListener('resize', pick);
    pick();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', pick);
      window.removeEventListener('resize', pick);
    };
  }, []);

  return (
    <PublicShell active="#/">
      <section className="hero">
        <div>
          <p className="eyebrow">TEAM S</p>
          <h1>다중 드론 협력 수색</h1>
          <p className="lead">구역을 나누고, 멈춘 드론의 남은 수색을 이어받습니다.</p>
          <div className="hero-actions">
            <a className="btn-solid" href="#/lab">시뮬레이터 체험하기</a>
            <a className="btn-line" href="#/tech">시스템 소개</a>
          </div>
          <p className="fine">브라우저 안의 모의 비행입니다. 실제 구조 활동이 아닙니다.</p>
        </div>
        <HeroSim />
      </section>

      <section className="band">
        <div className="band-copy">
          <h2>한 대로는 금방 멈춥니다</h2>
          <p>넓은 곳을 오래 찾으려면 여러 대가 나눠야 합니다.</p>
          <p className="source">2025년 실종 신고 약 12.5만 건. 실종아동등 54,569건(<a href="https://www.index.go.kr/unity/potal/main/EachDtlPageDetail.do?idx_cd=1610">e-나라지표, 경찰청</a>)과 성인 70,814건(<a href="https://www.ngetnews.com/news/articleView.html?idxno=553151">뉴스저널리즘, 국회입법조사처 분석</a>)을 더한 125,383건. 2026.12.15 확인.</p>
          <p className="source">드론 1대 최대 비행 40~55분. <a href="https://enterprise.dji.com/matrice-30/specs">Matrice 30 41분</a>, <a href="https://enterprise.dji.com/mavic-3-enterprise/specs">Mavic 3E 45분</a>, <a href="https://enterprise.dji.com/matrice-350-rtk/specs">Matrice 350 RTK 55분</a>. 바람과 짐이 없는 공식 사양. 2026.12.15 확인.</p>
        </div>
        <figure>
          <img src={media('mountain.jpg')} alt="산과 숲이 있는 풍경. 실제 수색 현장이 아닌 설명용 사진입니다." />
          <figcaption>설명용 사진 · Kalen Emsley · Unsplash License</figcaption>
        </figure>
      </section>

      <section className="plain showcase">
        <h2>멈추면, 남은 구역을 넘깁니다</h2>
        <p>거리와 함께 배터리, 통신을 보고 이어받을 드론을 고릅니다.</p>
        <figure className="wide-photo">
          <img src={media('drone.jpg')} alt="숲 위를 나는 드론. 설명용 사진이며 이 팀의 실제 비행 기록이 아닙니다." />
          <figcaption>설명용 사진 · Unsplash · Unsplash License · 이 팀의 비행 장면이 아닙니다.</figcaption>
        </figure>
      </section>

      <section className="story">
        <div className="story-map">
          <p className="sim-label">시뮬레이션 장면 · 실제 엔진으로 미리 계산한 상태</p>
          <SimMap snap={frames[step] ?? frames[0]} satellite={false} home={home} faultAt={step >= 3 ? frames[3]?.drones.find((drone) => drone.id === 'D01') ?? null : null} />
          <ul className="legend-mini">
            <li><i className="swatch is-photo" />촬영함</li>
            <li><i className="swatch is-done" />확인까지 끝남</li>
            <li><i className="swatch is-wait" />아직 촬영하지 않음</li>
          </ul>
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

      <section className="plain close">
        <h2>마송고등학교 김정우, 김상현</h2>
        <p>메이커데이 발표 「멈추지 않는 드론 수색」에서 출발했습니다.</p>
        <p className="fine">실제 드론 연결은 모의 테스트까지입니다. 실제 비행 시험은 아직 확인하지 않았습니다.</p>
        <p className="hero-actions">
          <a className="btn-solid" href="#/lab">시뮬레이터</a>
          <a className="btn-line" href="#/bench">성능 검증</a>
          <a className="btn-line" href="#/present">발표 모드</a>
        </p>
      </section>

      <footer className="public-foot">
        <a href="https://github.com/lewis1106king/lewis1106king.github.io">GitHub 저장소</a>
        <p>지도 © OpenStreetMap. 위성 영상 Tiles © Esri. 가격과 비용 가정은 <a href="#/business">사업 자료</a>에 있습니다. 이전 발표 화면은 <a href="https://lewis1106king.github.io/">lewis1106king.github.io</a>에 있습니다.</p>
      </footer>
    </PublicShell>
  );
}

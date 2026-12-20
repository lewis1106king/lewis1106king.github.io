import { useState } from 'react';
import { motion } from 'framer-motion';
import LookDialog from '../components/LookDialog';
import MapCanvas from '../mission/MapCanvas';
import Press from '../components/Press';

const rise = {
  hidden: { opacity: 0, y: 24 },
  show: { opacity: 1, y: 0 },
};

export default function LandingPage({ onStart, onJoin, onLab, onBench }: { onStart: () => void; onJoin: () => void; onLab: () => void; onBench: () => void }) {
  const [lookOpen, setLookOpen] = useState(false);
  return (
    <div className="site">
      <header className="nav">
        <span className="word">수색 연결</span>
        <button className="text-link" type="button" onClick={() => setLookOpen(true)}>화면</button>
      </header>
      <main>
        <section className="hero">
          <motion.div initial="hidden" animate="show" variants={rise} transition={{ type: 'spring', stiffness: 80, damping: 18 }}>
            <p className="eyebrow">팀 S?</p>
            <h1>다중 드론 수색을<br />한 화면에서 관제합니다.</h1>
            <p className="sub">시뮬레이션과 실제 기체 링크를 구분합니다. 끊기면 거리·배터리·복귀 가능성을 보고 재배정합니다.</p>
            <div className="desktop-cta">
              <Press onClick={onStart}>새 수색 시작</Press>
              <button className="text-link" type="button" onClick={onJoin}>코드가 있어요</button>
              <button className="text-link" type="button" onClick={onLab}>시뮬레이터</button>
              <button className="text-link" type="button" onClick={onBench}>측정 결과</button>
            </div>
          </motion.div>
          <motion.div
            className="hero-map"
            initial={{ opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 70, damping: 18, delay: 0.06 }}
          >
            <MapCanvas zones={[]} points={[]} members={[]} showLocate />
          </motion.div>
        </section>
        <motion.section
          className="quiet-block"
          initial="hidden"
          whileInView="show"
          viewport={{ once: true, amount: 0.6 }}
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.08 } } }}
        >
          <div className="trio">
            {[
              ['구역', '다각형을 나누고, 화각·고도·중첩으로 경로와 촬영 격자를 만듭니다.'],
              ['기체', 'USB나 MAVLink 주소로 읽습니다. 시동은 조종사 확인 뒤에만 보냅니다.'],
              ['인계', '두절·배터리 부족 시 미완료 격자를 가용 기체에 재배정합니다.'],
            ].map(([title, body]) => (
              <motion.article key={title} variants={rise} transition={{ type: 'spring', stiffness: 90, damping: 18 }}>
                <b>{title}</b>
                <span>{body}</span>
              </motion.article>
            ))}
          </div>
        </motion.section>
      </main>
      {lookOpen ? <LookDialog onClose={() => setLookOpen(false)} /> : null}
      <div className="dock">
        <Press onClick={onStart}>새 수색 시작</Press>
        <button className="text-link" type="button" onClick={onJoin}>코드가 있어요</button>
        <button className="text-link" type="button" onClick={onLab}>시뮬레이터</button>
      </div>
    </div>
  );
}

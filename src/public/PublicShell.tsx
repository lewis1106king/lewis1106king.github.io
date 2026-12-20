import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';

const LINKS = [
  { href: '#/', label: '홈' },
  { href: '#/lab', label: '3D 시뮬레이터' },
  { href: '#/present', label: '발표 모드' },
  { href: '#/tech', label: '기술 및 연구' },
  { href: '#/bench', label: '성능 검증' },
  { href: '#/compare', label: '방식 비교' },
  { href: '#/guide', label: '이용 안내' },
];

export default function PublicShell({
  active,
  dark,
  bare,
  children,
}: {
  active: string;
  dark?: boolean;
  bare?: boolean;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const previousNight = root.dataset.night;
    const previousTheme = root.dataset.theme;
    root.dataset.night = dark ? '1' : '0';
    root.dataset.theme = dark ? 'dark' : 'light';
    root.classList.add('public-root');
    return () => {
      root.classList.remove('public-root');
      if (previousNight) root.dataset.night = previousNight;
      else delete root.dataset.night;
      if (previousTheme) root.dataset.theme = previousTheme;
    };
  }, [dark]);

  return (
    <div className={dark ? 'public-site sim-site' : 'public-site'}>
      {bare ? null : <header className="public-nav">
        <a className="public-brand" href="#/">TEAM S</a>
        <button type="button" className="public-menu" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>{menuOpen ? '메뉴 닫기' : '메뉴'}</button>
        <nav aria-label="소개 메뉴" className={menuOpen ? 'open' : ''}>
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className={active === link.href ? 'on' : ''} onClick={() => setMenuOpen(false)}>{link.label}</a>
          ))}
        </nav>
        <a className="public-ops" href="#/control">관제센터 접속</a>
      </header>}
      {children}
    </div>
  );
}

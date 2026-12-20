import type { ReactNode } from 'react';
import { useEffect } from 'react';

const LINKS = [
  { href: '#/', label: '홈' },
  { href: '#/tech', label: '기술 소개' },
  { href: '#/lab', label: '모의 시뮬레이터' },
  { href: '#/control', label: '관제센터' },
  { href: '#/bench', label: '성능 검증' },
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
        <nav aria-label="소개 메뉴">
          {LINKS.map((link) => (
            <a key={link.href} href={link.href} className={active === link.href ? 'on' : ''}>{link.label}</a>
          ))}
        </nav>
        <a className="public-ops" href="#/control">관제센터 접속</a>
      </header>}
      {children}
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import '../present/player.css';

const VIDEO_SRC = `${import.meta.env.BASE_URL}media/teams-intro.mp4`;
const VIDEO_SRC_720 = `${import.meta.env.BASE_URL}media/teams-intro-720.mp4`;
const POSTER = `${import.meta.env.BASE_URL}media/teams-intro-poster.jpg`;
const CAPTIONS = `${import.meta.env.BASE_URL}media/teams-intro.ko.vtt`;

function preferredVideoSrc() {
  if (typeof window === 'undefined') return VIDEO_SRC;
  return window.matchMedia('(min-width: 800px)').matches ? VIDEO_SRC : VIDEO_SRC_720;
}

export default function PresentPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hideTimer = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showUi, setShowUi] = useState(true);
  const [failed, setFailed] = useState(false);
  const [videoSrc, setVideoSrc] = useState(preferredVideoSrc);

  const reveal = () => {
    setShowUi(true);
    if (hideTimer.current) window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) setShowUi(false);
    }, 2800);
  };

  useEffect(() => {
    document.title = 'TEAM S 기술 소개 영상';
    return () => {
      if (hideTimer.current) window.clearTimeout(hideTimer.current);
    };
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const video = videoRef.current;
      if (!video) return;
      if (event.key === ' ' || event.key === 'k') {
        event.preventDefault();
        if (video.paused) void video.play();
        else video.pause();
        reveal();
      } else if (event.key === 'ArrowRight') {
        video.currentTime = Math.min(video.duration || 0, video.currentTime + 5);
        reveal();
      } else if (event.key === 'ArrowLeft') {
        video.currentTime = Math.max(0, video.currentTime - 5);
        reveal();
      } else if (event.key === 'm') {
        video.muted = !video.muted;
        setMuted(video.muted);
        reveal();
      } else if (event.key === 'f') {
        void toggleFullscreen();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const play = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      await video.play();
      setPlaying(true);
      reveal();
    } catch {
      setFailed(true);
    }
  };

  const pause = () => {
    videoRef.current?.pause();
    setPlaying(false);
    setShowUi(true);
  };

  const restart = async () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    await play();
  };

  const toggleFullscreen = async () => {
    const stage = document.querySelector('.player-stage');
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (stage?.requestFullscreen) await stage.requestFullscreen();
      else video?.webkitEnterFullscreen?.();
    } catch {
      video?.webkitEnterFullscreen?.();
    }
  };

  return (
    <main className={`player-stage${showUi ? ' show-ui' : ''}`} onPointerDown={reveal}>
      <video
        ref={videoRef}
        className="player-video"
        poster={POSTER}
        src={videoSrc}
        playsInline
        {...{ 'webkit-playsinline': 'true' }}
        preload="metadata"
        controls={false}
        loop={loop}
        muted={muted}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(event) => {
          const video = event.currentTarget;
          setProgress(video.duration ? video.currentTime / video.duration : 0);
        }}
        onEnded={() => {
          setPlaying(false);
          setShowUi(true);
        }}
        onError={() => {
          if (videoSrc !== VIDEO_SRC_720) {
            setVideoSrc(VIDEO_SRC_720);
            setFailed(false);
            return;
          }
          setFailed(true);
        }}
      >
        <track kind="captions" srcLang="ko" label="한국어" src={CAPTIONS} />
      </video>
      {failed ? <p className="player-error">소개 영상을 재생하지 못했습니다.</p> : null}
      <div className="player-bar">
        <button type="button" onClick={() => { if (playing) pause(); else void play(); }}>{playing ? '일시정지' : '재생'}</button>
        <button type="button" onClick={() => { void restart(); }}>처음부터</button>
        <input
          aria-label="재생 진행"
          type="range"
          min={0}
          max={1000}
          value={Math.round(progress * 1000)}
          onChange={(event) => {
            const video = videoRef.current;
            if (!video || !video.duration) return;
            video.currentTime = (Number(event.target.value) / 1000) * video.duration;
            setProgress(Number(event.target.value) / 1000);
          }}
        />
        <button type="button" onClick={() => {
          const next = !muted;
          setMuted(next);
          if (videoRef.current) videoRef.current.muted = next;
        }}>{muted ? '음소거 해제' : '음소거'}</button>
        <button type="button" onClick={() => { void toggleFullscreen(); }}>전체화면</button>
        <button type="button" onClick={() => {
          const next = !loop;
          setLoop(next);
          if (videoRef.current) videoRef.current.loop = next;
        }}>{loop ? '반복 켜짐' : '반복 재생'}</button>
      </div>
    </main>
  );
}

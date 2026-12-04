import { useEffect, useRef, useState } from 'react';
import { Maximize2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { mediaUrl } from '@/services/api';
import type { PinVideo, ProjectImage } from '@/types';
import { cn } from '@/utils';
import { Img } from './Img';

function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function VideoCardMedia({
  video,
  poster,
  alt,
  sizes,
  eager,
  hasFooterLink,
}: {
  video: PinVideo;
  poster: ProjectImage;
  alt: string;
  sizes: string;
  eager?: boolean;
  hasFooterLink?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const userPausedRef = useRef(false);
  const userMutedRef = useRef(false);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);
  const [duration, setDuration] = useState(video.duration || 0);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const preIo = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setNear(true);
          preIo.disconnect();
        }
      },
      { rootMargin: '250px' },
    );
    const playIo = new IntersectionObserver(
      ([entry]) => {
        setVisible(entry.isIntersecting && entry.intersectionRatio >= 0.25);
      },
      { threshold: [0, 0.25, 0.6] },
    );
    preIo.observe(el);
    playIo.observe(el);
    return () => {
      preIo.disconnect();
      playIo.disconnect();
    };
  }, []);

  useEffect(() => {
    const v = videoRef.current;
    if (!v || failed) return;
    if ((visible || hovered) && !userPausedRef.current) {
      setNear(true);
      if (!userMutedRef.current) v.muted = true; // Never autoplay unmuted
      const p = v.play();
      if (p) p.then(() => setPlaying(true)).catch(() => setPlaying(false));
    } else if (!visible && !hovered) {
      v.pause();
      setPlaying(false);
    }
  }, [visible, hovered, failed]);

  const togglePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      userPausedRef.current = false;
      void v.play().then(() => setPlaying(true)).catch(() => undefined);
    } else {
      userPausedRef.current = true;
      v.pause();
      setPlaying(false);
    }
  };

  const toggleMute = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const v = videoRef.current;
    if (!v) return;
    userMutedRef.current = true;
    v.muted = !muted;
    setMuted(!muted);
  };

  return (
    <div
      ref={wrapRef}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') setHovered(true);
      }}
      onPointerLeave={() => setHovered(false)}
      className="relative overflow-hidden rounded-2xl bg-black/5"
      style={{ aspectRatio: `${poster.width} / ${poster.height}` }}
    >
      <Img
        image={poster}
        alt={alt}
        eager={eager}
        cover
        sizes={sizes}
        imgClassName="will-change-transform group-hover/card:scale-[1.05]"
      />
      {!failed && (
        <video
          ref={videoRef}
          src={mediaUrl(video.url)}
          poster={mediaUrl(poster.url)}
          muted={muted}
          loop
          playsInline
          preload={visible || hovered ? 'auto' : near ? 'metadata' : 'none'}
          onLoadedMetadata={(e) => {
            if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
              setDuration(Math.round(e.currentTarget.duration));
            }
          }}
          onLoadedData={() => setHasFrame(true)}
          onPlay={() => {
            setHasFrame(true);
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
          onEnded={(e) => {
            if (!userPausedRef.current) {
              e.currentTarget.currentTime = 0;
              void e.currentTarget.play().catch(() => undefined);
            }
          }}
          onError={() => setFailed(true)}
          className={cn(
            'absolute inset-0 size-full object-cover will-change-transform transition-[opacity,transform] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/card:scale-[1.05]',
            hasFrame || playing ? 'opacity-100' : 'opacity-0',
          )}
        />
      )}
      <button
        type="button"
        aria-label={playing ? 'Pause video' : 'Play video'}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={togglePlay}
        className="absolute top-2.5 left-2.5 z-10 flex items-center gap-1 rounded-full bg-black/70 px-2.5 py-1 text-xs font-semibold text-white transition-opacity hover:bg-black/85 md:group-hover/card:opacity-0"
      >
        {playing ? <Pause size={11} className="fill-white" /> : <Play size={11} className="fill-white" />}
        {formatTime(duration)}
      </button>
      <div
        className={cn(
          'absolute left-2.5 z-10 flex gap-1.5 opacity-100 transition-opacity md:opacity-0 md:group-hover/card:opacity-100',
          hasFooterLink ? 'bottom-12' : 'bottom-2.5',
        )}
      >
        <button
          type="button"
          aria-label={playing ? 'Pause video' : 'Play video'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={togglePlay}
          className="grid size-8 place-items-center rounded-full bg-black/70 text-white hover:bg-black/90"
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
        </button>
        <button
          type="button"
          aria-label={muted ? 'Unmute video' : 'Mute video'}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={toggleMute}
          className="grid size-8 place-items-center rounded-full bg-black/70 text-white hover:bg-black/90"
        >
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
      </div>
    </div>
  );
}

export function VideoDetailPlayer({
  video,
  poster,
  title,
}: {
  video: PinVideo;
  poster: ProjectImage;
  title: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [muted, setMuted] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [scrubbing, setScrubbing] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(video.duration || 0);
  const [aspect, setAspect] = useState(() => `${video.width || poster.width} / ${video.height || poster.height}`);
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleLoading = () => {
    if (loadTimerRef.current) clearTimeout(loadTimerRef.current);
    loadTimerRef.current = setTimeout(() => setLoading(true), 350);
  };
  const clearLoading = () => {
    if (loadTimerRef.current) {
      clearTimeout(loadTimerRef.current);
      loadTimerRef.current = null;
    }
    setLoading(false);
  };

  useEffect(() => {
    setHasFrame(false);
    setError(false);
    setCurrent(0);
    setDuration(video.duration || 0);
    setAspect(`${video.width || poster.width} / ${video.height || poster.height}`);
    const v = videoRef.current;
    if (!v) return;
    if (v.readyState >= 2) {
      setHasFrame(true);
      clearLoading();
    } else {
      scheduleLoading();
    }
    v.muted = true;
    void v.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    return () => clearLoading();
  }, [video.url, video.duration, video.width, video.height, poster.width, poster.height]);

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play().then(() => setPlaying(true)).catch(() => setError(true));
    } else {
      v.pause();
      setPlaying(false);
    }
  };

  const toggleMute = () => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !muted;
    setMuted(!muted);
  };

  const toggleFullscreen = () => {
    const el = containerRef.current;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else if (el?.requestFullscreen) {
      void el.requestFullscreen().catch(() => v?.webkitEnterFullscreen?.());
    } else {
      v?.webkitEnterFullscreen?.();
    }
  };

  const seek = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = videoRef.current;
    if (!v) return;
    const t = Number(e.target.value);
    v.currentTime = t;
    setCurrent(t);
  };

  if (error) {
    return (
      <div className="relative overflow-hidden rounded-b-[32px] bg-black md:rounded-[31px]">
        <Img image={poster} alt={title} eager className="opacity-70" />
        <div className="absolute inset-0 grid place-items-center bg-black/50 p-6 text-center text-white">
          <div>
            <p className="font-semibold">This video could not be played</p>
            <button
              type="button"
              onClick={() => setError(false)}
              className="mt-3 rounded-full bg-white px-4 py-2 text-sm font-semibold text-ink"
            >
              Try again
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="group/player relative flex max-h-[65vh] w-full items-center justify-center overflow-hidden rounded-b-[32px] bg-black md:max-h-[78vh] md:rounded-[31px]"
      style={{ aspectRatio: aspect }}
    >
      {!hasFrame && <Img image={poster} alt={title} eager cover className="opacity-95" />}
      <video
        ref={videoRef}
        src={mediaUrl(video.url)}
        poster={mediaUrl(poster.url)}
        muted={muted}
        loop
        playsInline
        preload="auto"
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onLoadStart={() => {
          if (!videoRef.current || videoRef.current.readyState < 2) scheduleLoading();
        }}
        onLoadedData={() => {
          setHasFrame(true);
          clearLoading();
        }}
        onCanPlay={() => clearLoading()}
        onWaiting={() => scheduleLoading()}
        onPlaying={() => {
          setHasFrame(true);
          clearLoading();
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onEnded={(e) => {
          e.currentTarget.currentTime = 0;
          void e.currentTarget.play().catch(() => undefined);
        }}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onDurationChange={(e) => {
          if (e.currentTarget.duration && Number.isFinite(e.currentTarget.duration)) {
            setDuration(e.currentTarget.duration);
          }
        }}
        onLoadedMetadata={(e) => {
          clearLoading();
          const v = e.currentTarget;
          if (v.duration && Number.isFinite(v.duration)) {
            setDuration(v.duration);
          }
          if (v.videoWidth > 0 && v.videoHeight > 0) {
            setAspect(`${v.videoWidth} / ${v.videoHeight}`);
          }
        }}
        onError={() => {
          clearLoading();
          setError(true);
        }}
        className="block size-full max-h-[65vh] cursor-pointer object-contain md:max-h-[78vh]"
      />

      {loading && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center bg-black/20">
          <span className="size-9 animate-spin rounded-full border-3 border-white/40 border-t-white" role="status" aria-label="Loading video" />
        </div>
      )}

      {!playing && !loading && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="Play video"
          className="absolute top-1/2 left-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/65 text-white transition-transform hover:scale-105"
        >
          <Play size={28} className="translate-x-0.5 fill-white" />
        </button>
      )}

      <div
        className={cn(
          'absolute inset-x-0 bottom-0 flex flex-col gap-2 bg-linear-to-t from-black/75 via-black/35 to-transparent p-4 text-white transition-opacity duration-200',
          playing && !scrubbing && 'md:opacity-0 md:group-hover/player:opacity-100 md:group-focus-within/player:opacity-100',
        )}
      >
        <input
          type="range"
          min={0}
          max={duration || 1}
          step={0.05}
          value={Math.min(current, duration || 1)}
          onChange={seek}
          onPointerDown={() => setScrubbing(true)}
          onPointerUp={() => setScrubbing(false)}
          aria-label="Seek video"
          className="h-1.5 w-full cursor-pointer accent-[#e60023]"
        />
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="grid size-9 place-items-center rounded-full bg-white/15 hover:bg-white/25"
            >
              {playing ? <Pause size={18} /> : <Play size={18} />}
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="grid size-9 place-items-center rounded-full bg-white/15 hover:bg-white/25"
            >
              {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
            </button>
            <span className="text-xs font-semibold tabular-nums">
              {formatTime(current)} / {formatTime(duration)}
            </span>
          </div>
          <button
            type="button"
            onClick={toggleFullscreen}
            aria-label="Fullscreen"
            className="grid size-9 place-items-center rounded-full bg-white/15 hover:bg-white/25"
          >
            <Maximize2 size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

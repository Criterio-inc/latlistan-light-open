import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Spelar låtens 30-sekundersklipp (previewUrl från Apple) på värdens dator.
 * Klippet loopar tills rundan är slut, så gästerna hinner tänka.
 */
export function useSongPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const audio = new Audio();
    audio.loop = true;
    audio.preload = 'auto';
    audio.onplay = () => setIsPlaying(true);
    audio.onpause = () => setIsPlaying(false);
    audio.onerror = () => {
      setIsPlaying(false);
      setError('Klippet gick inte att spela. Kontrollera internet, eller hoppa över låten.');
    };
    audioRef.current = audio;
    return () => {
      audio.pause();
      audio.src = '';
      audioRef.current = null;
    };
  }, []);

  const play = useCallback(async (url: string) => {
    const audio = audioRef.current;
    if (!audio) return;
    setError(null);
    if (audio.src !== url) audio.src = url;
    try {
      await audio.play();
    } catch (err: any) {
      // Webbläsaren kräver ett klick innan ljud får spelas; play-knappen löser det.
      if (err?.name === 'NotAllowedError') setError('Klicka på spela-knappen för att starta musiken.');
      else if (err?.name !== 'AbortError') setError('Klippet gick inte att spela. Kontrollera internet, eller hoppa över låten.');
    }
  }, []);

  const pause = useCallback(() => {
    audioRef.current?.pause();
  }, []);

  return { isPlaying, error, play, pause };
}

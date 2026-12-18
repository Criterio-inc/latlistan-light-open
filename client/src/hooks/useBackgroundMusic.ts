import { useEffect, useRef, useState } from 'react';
import { Howl } from 'howler';

interface BackgroundMusicOptions {
  autoPlay?: boolean;
  initialVolume?: number;
}

export function useBackgroundMusic(options: BackgroundMusicOptions = {}) {
  const { autoPlay = false, initialVolume = 0.3 } = options;
  const soundRef = useRef<Howl | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [volume, setVolume] = useState(initialVolume);

  useEffect(() => {
    // Initialize Howler instance
    soundRef.current = new Howl({
      src: ['/background-music.mp3'],
      loop: true,
      volume: initialVolume,
      autoplay: autoPlay,
      onload: () => {
        console.log('✅ Background music loaded');
      },
      onloaderror: (id, error) => {
        console.error('❌ Failed to load background music:', error);
      },
      onplay: () => {
        setIsPlaying(true);
        console.log('🎵 Background music started');
      },
      onpause: () => {
        setIsPlaying(false);
        console.log('⏸️  Background music paused');
      },
      onstop: () => {
        setIsPlaying(false);
        console.log('⏹️  Background music stopped');
      }
    });

    // Auto-play if enabled
    if (autoPlay) {
      setIsPlaying(true);
    }

    // Cleanup on unmount
    return () => {
      if (soundRef.current) {
        soundRef.current.unload();
      }
    };
  }, []);

  const play = () => {
    if (soundRef.current && !isPlaying) {
      soundRef.current.play();
    }
  };

  const pause = () => {
    if (soundRef.current && isPlaying) {
      soundRef.current.pause();
    }
  };

  const stop = () => {
    if (soundRef.current) {
      soundRef.current.stop();
    }
  };

  const togglePlay = () => {
    if (isPlaying) {
      pause();
    } else {
      play();
    }
  };

  const toggleMute = () => {
    if (soundRef.current) {
      const newMutedState = !isMuted;
      setIsMuted(newMutedState);
      soundRef.current.mute(newMutedState);
    }
  };

  const changeVolume = (newVolume: number) => {
    // Clamp volume between 0 and 1
    const clampedVolume = Math.max(0, Math.min(1, newVolume));
    setVolume(clampedVolume);
    if (soundRef.current) {
      soundRef.current.volume(clampedVolume);
    }
  };

  const fadeOut = (duration: number = 1000) => {
    if (soundRef.current && isPlaying) {
      soundRef.current.fade(volume, 0, duration);
      setTimeout(() => {
        pause();
        if (soundRef.current) {
          soundRef.current.volume(volume); // Reset volume for next play
        }
      }, duration);
    }
  };

  const fadeIn = (duration: number = 1000) => {
    if (soundRef.current) {
      soundRef.current.volume(0);
      play();
      soundRef.current.fade(0, volume, duration);
    }
  };

  const fadeTo = (targetVolume: number, duration: number = 1000) => {
    if (soundRef.current) {
      const clampedTarget = Math.max(0, Math.min(1, targetVolume));
      soundRef.current.fade(soundRef.current.volume(), clampedTarget, duration);
      setVolume(clampedTarget);
    }
  };

  return {
    play,
    pause,
    stop,
    togglePlay,
    toggleMute,
    changeVolume,
    fadeOut,
    fadeIn,
    fadeTo,
    isPlaying,
    isMuted,
    volume
  };
}

import { useState, useEffect, useRef } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useBackgroundMusic } from '@/hooks/useBackgroundMusic';
import ThemePicker from '@/components/ThemePicker';
import { useDJVoice } from '@/hooks/useDJVoice';
import Shell from '@/components/Shell';
import QRCodeDisplay from '@/components/QRCodeDisplay';
import GameControl from '@/components/GameControl';
import WinnerScreen from '@/components/WinnerScreen';
import { socketService } from '@/lib/socket';
import type { GameState, RoundResult } from '@shared/types';

export default function MasterPage() {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [results, setResults] = useState<RoundResult[]>([]);
  const [confirmError, setConfirmError] = useState<string | null>(null);
  const [djText, setDjText] = useState<string | null>(null);
  const [isDJPlaying, setIsDJPlaying] = useState(false);
  const [djSong, setDjSong] = useState<GameState['currentSong']>(null); // Song being commented on by DJ
  const { toast } = useToast();
  const gameStateRef = useRef<GameState | null>(null);
  const backgroundMusic = useBackgroundMusic({ autoPlay: true, initialVolume: 0.4 });
  const dj = useDJVoice();
  const speakRef = useRef(dj.speak);
  speakRef.current = dj.speak;

  // Keep ref in sync with state
  useEffect(() => {
    gameStateRef.current = gameState;
  }, [gameState]);

  // Manage background music volume based on game phase and DJ commentary
  useEffect(() => {
    if (!gameState) return;

    // Pause during DJ commentary
    if (isDJPlaying) {
      backgroundMusic.fadeTo(0, 500); // Fade out quickly when DJ speaks
      return;
    }

    // Adjust volume based on game phase
    switch (gameState.phase) {
      case 'setup':
        // Lugnt medan värden väljer teman
        backgroundMusic.fadeTo(0.2, 1000);
        break;
      case 'lobby':
        // Medium volume while waiting for players
        backgroundMusic.fadeTo(0.4, 1000);
        break;
      case 'playing':
        // Tyst under rundan: låtklippet är det gästerna ska lyssna på
        backgroundMusic.fadeTo(0, 1000);
        break;
      case 'reveal':
        // Higher volume during reveal for excitement
        backgroundMusic.fadeTo(0.5, 1000);
        break;
      case 'finished':
        // Fade out on winner screen
        backgroundMusic.fadeOut(2000);
        break;
    }
  }, [gameState?.phase, isDJPlaying]);

  useEffect(() => {
    socketService.connect();

    // Finns ett spel kvar från förra sidladdningen? Ta tillbaka det i stället för att skapa nytt (F-09).
    const startNewGame = () => {
      socketService.createGame((data) => {
        setGameState(data.gameState);
        setResults([]);
      });
    };
    const hostSession = socketService.getHostSession();
    if (hostSession) {
      socketService.reclaimGame(hostSession.gameCode, hostSession.hostToken,
        (data) => { setGameState(data.gameState); },
        () => { socketService.clearHostSession(); startNewGame(); }
      );
    } else {
      startNewGame();
    }

    // Efter ett nätverksglapp: ta tillbaka spelet tyst.
    socketService.setReconnectHandler(() => {
      const session = socketService.getHostSession();
      if (session) {
        socketService.reclaimGame(session.gameCode, session.hostToken,
          (data) => setGameState(data.gameState),
          () => toast({ title: 'Spelet gick inte att återta', description: 'Starta ett nytt spel.', variant: 'destructive' })
        );
      }
    });

    socketService.onGameStateUpdate((newState) => {
      setGameState(newState);
    });

    socketService.onGameStarted((newState) => {
      setGameState(newState);
    });

    socketService.onResultsRevealed((data) => {
      setResults(data.results);
      setGameState(data.gameState);
    });

    socketService.onPlayerDisconnected((data) => {
      toast({
        title: 'Spelare frånkopplad',
        description: `${data.playerName} tappade kontakten och kan komma tillbaka`,
        duration: 5000
      });
    });

    // DJ:n läser upp repliken med Macens röst. Klippet pausas under tiden; fem sekunder
    // efter repliken startar nästa runda (servern har en egen reservklocka).
    socketService.onDJCommentary(async (data) => {
      setDjText(data.text);
      setDjSong(data.song);
      setIsDJPlaying(true);
      try {
        await speakRef.current(data.text);
      } finally {
        setIsDJPlaying(false);
        setDjSong(null);
      }
      setTimeout(() => {
        if (gameStateRef.current?.phase === 'reveal') socketService.nextRound();
      }, 5000);
    });

    socketService.onRoundStarted((newState) => {
      setGameState(newState);
      setResults([]);
      setDjText(null);
    });

    socketService.onError((message) => {
      // Under temavalet ska felet synas på sidan, inte bara blinka förbi i hörnet.
      if (gameStateRef.current?.phase === 'setup') {
        setConfirmError(message);
      }
      toast({
        title: 'Fel',
        description: message,
        variant: 'destructive'
      });
    });

    return () => {
      socketService.disconnect();
    };
  }, [toast]);

  const handleThemesConfirm = (themes: string[], gameMode: 'before-or-after' | 'timeline') => {
    setConfirmError(null);
    socketService.chooseThemes(themes, gameMode, (data) => {
      setGameState(data.gameState);
    });
  };

  const handleStartGame = () => {
    socketService.startGame();
  };

  const handleRevealResults = () => {
    socketService.revealResults();
  };

  const handleNextRound = () => {
    if (gameState?.phase === 'reveal') {
      socketService.nextRound();
    }
  };

  const handleSkipSong = () => {
    socketService.skipSong();
  };

  if (!gameState) {
    return (
      <Shell>
        <p className="text-3xl text-white font-black text-center">Skapar spel…</p>
      </Shell>
    );
  }

  if (gameState.phase === 'setup') {
    return <ThemePicker onConfirm={handleThemesConfirm} confirmError={confirmError} dj={dj} />;
  }

  if (gameState.phase === 'lobby') {
    return (
      <QRCodeDisplay
        gameCode={gameState.id}
        playerCount={gameState.players.length}
        players={gameState.players}
        onStartGame={handleStartGame}
      />
    );
  }

  if (gameState.phase === 'finished' && gameState.winner) {
    return (
      <WinnerScreen
        winner={gameState.winner}
        allPlayers={gameState.players}
        sharedWinners={gameState.sharedWinners}
        onNewGame={() => {
          socketService.clearHostSession();
          setResults([]);
          setDjText(null);
          socketService.createGame((data) => setGameState(data.gameState));
        }}
      />
    );
  }

  const muteButton = (
    <button
      onClick={backgroundMusic.toggleMute}
      className="w-11 h-11 rounded-full bg-black/60 border border-white/60 hover:bg-black/80 flex items-center justify-center text-white"
      title={backgroundMusic.isMuted ? "Slå på bakgrundsmusik" : "Stäng av bakgrundsmusik"}
      aria-label={backgroundMusic.isMuted ? "Slå på bakgrundsmusik" : "Stäng av bakgrundsmusik"}
    >
      {backgroundMusic.isMuted ? <VolumeX className="w-5 h-5" /> : <Volume2 className="w-5 h-5" />}
    </button>
  );

  return (
    <Shell wide center={false} header={<>
      <span className="text-white text-base sm:text-lg">Spelkod <span className="font-mono font-black text-xl sm:text-2xl text-yellow-400 tracking-widest">{gameState.id}</span></span>
      {muteButton}
    </>}>
      <div>
        <GameControl
          currentSong={isDJPlaying && djSong ? djSong : gameState.currentSong}
          roundNumber={gameState.roundNumber}
          players={gameState.players}
          phase={gameState.phase}
          onNextRound={handleNextRound}
          onRevealNow={handleRevealResults}
          onSkipSong={handleSkipSong}
          answerDeadline={gameState.answerDeadline}
          isDJPlaying={isDJPlaying}
          djText={djText}
          results={results}
          gameMode={gameState.gameMode}
        />

      </div>
    </Shell>
  );
}

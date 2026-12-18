import { useCallback, useEffect, useState } from 'react';

/**
 * DJ:ns röst: Macens inbyggda talsyntes (Web Speech API) med en svensk röst.
 * Ingen tjänst och ingen nyckel. Finns ingen svensk röst är DJ:n tyst och texten
 * visas bara på skärmen. Av/på sparas i webbläsaren.
 */
const ENABLED_KEY = 'latlistan_dj';

function readEnabled(): boolean {
  try { return localStorage.getItem(ENABLED_KEY) !== 'av'; } catch { return true; }
}

function swedishVoice(): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === 'undefined') return null;
  const voices = speechSynthesis.getVoices().filter(v => v.lang.toLowerCase().startsWith('sv'));
  // Alva är Macens standardröst för svenska; annars första bästa.
  return voices.find(v => /alva/i.test(v.name) && /premium|enhanced|förbättrad/i.test(v.name))
    || voices.find(v => /alva/i.test(v.name))
    || voices[0]
    || null;
}

export function useDJVoice() {
  const [enabled, setEnabledState] = useState(readEnabled);
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(() => swedishVoice());

  useEffect(() => {
    if (typeof speechSynthesis === 'undefined') return;
    const update = () => setVoice(swedishVoice());
    speechSynthesis.addEventListener('voiceschanged', update);
    update();
    return () => speechSynthesis.removeEventListener('voiceschanged', update);
  }, []);

  const setEnabled = useCallback((on: boolean) => {
    setEnabledState(on);
    try { localStorage.setItem(ENABLED_KEY, on ? 'på' : 'av'); } catch { /* privat läge */ }
    if (!on && typeof speechSynthesis !== 'undefined') speechSynthesis.cancel();
  }, []);

  /** Läser upp texten. Löses när repliken är slut, eller direkt om rösten är av eller saknas. */
  const speak = useCallback((text: string): Promise<void> => {
    const v = voice || swedishVoice();
    if (!enabled || !v || typeof speechSynthesis === 'undefined') return Promise.resolve();
    return new Promise(resolve => {
      speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.voice = v;
      utterance.lang = v.lang;
      utterance.rate = 1.05;
      utterance.pitch = 1.05;
      // Säkerhetsnät: vissa webbläsare skickar aldrig onend.
      const guard = setTimeout(resolve, Math.max(4000, text.length * 120));
      const done = () => { clearTimeout(guard); resolve(); };
      utterance.onend = done;
      utterance.onerror = done;
      speechSynthesis.speak(utterance);
    });
  }, [enabled, voice]);

  return { enabled, setEnabled, speak, available: !!voice, voiceName: voice?.name ?? null };
}

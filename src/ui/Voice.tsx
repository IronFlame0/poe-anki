import { useEffect, useRef, useState } from 'preact/hooks';

export function Voice({ word }: { word: string }) {
  const [status, setStatus] = useState('');
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const timer = useRef<number>(0);
  const synth = window.speechSynthesis;
  const stop = () => {
    clearTimeout(timer.current);
    if (active.current) {
      active.current = null;
      synth.cancel();
    }
  };
  useEffect(() => {
    synth?.getVoices();
    return stop;
  }, []);
  function play(useDefault = false) {
    const failure = 'Озвучка недоступна. Проверь английский голос в настройках устройства и громкость мультимедиа.';
    if (!synth || !window.SpeechSynthesisUtterance) return setStatus(failure);
    stop();
    try {
      const voices = synth.getVoices().filter(v => /^en([-_]|$)/i.test(v.lang));
      const local = voices.filter(v => v.localService);
      const voice = (local.length ? local : voices).sort((a,b) =>
        Number(b.lang === 'en-GB') - Number(a.lang === 'en-GB'))[0];
      const utterance = new SpeechSynthesisUtterance(word);
      if (!useDefault && voice) utterance.voice = voice;
      utterance.lang = utterance.voice?.lang || 'en-US';
      utterance.rate = 0.9;
      active.current = utterance;
      const failed = () => {
        if (active.current !== utterance) return;
        stop();
        if (!useDefault && voice) play(true);
        else setStatus(failure);
      };
      utterance.onstart = () => {
        if (active.current !== utterance) return;
        clearTimeout(timer.current);
        timer.current = window.setTimeout(failed, 12000);
        setStatus('Воспроизведение…');
      };
      utterance.onerror = failed;
      utterance.onend = () => {
        if (active.current !== utterance) return;
        active.current = null;
        clearTimeout(timer.current);
        setStatus('');
      };
      setStatus('Загрузка голоса…');
      timer.current = window.setTimeout(failed, 4000);
      if (synth.paused) synth.resume();
      synth.speak(utterance);
    } catch { stop(); setStatus(failure); }
  }
  return <>
    <button class="speak" aria-label="Произнести" onClick={() => play()}>🔊</button>
    {status && <span class="voice-status muted" role="status">{status}</span>}
  </>;
}

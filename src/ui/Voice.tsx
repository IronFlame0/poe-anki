import { useCallback, useEffect, useRef, useState } from 'preact/hooks';

let stopCurrent:(()=>void)|undefined;

export function Voice({ word, auto, label='Произнести' }: { word: string; auto?:boolean; label?:string }) {
  const [status, setStatus] = useState('');
  const active = useRef<SpeechSynthesisUtterance | null>(null);
  const timer = useRef<number>(0);
  const synth = window.speechSynthesis;
  const stop = useCallback(() => {
    if(stopCurrent===stop) stopCurrent=undefined;
    clearTimeout(timer.current);
    if (active.current) {
      active.current = null;
      synth.cancel();
      setStatus('');
    }
  },[synth]);
  useEffect(() => {
    synth?.getVoices();
    if(auto) play();
    return stop;
  }, []);
  function play(useDefault = false) {
    const failure = 'Озвучка недоступна. Проверь английский голос в настройках устройства и громкость мультимедиа.';
    if (!synth || !window.SpeechSynthesisUtterance) return setStatus(failure);
    stopCurrent?.();
    stopCurrent=stop;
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
        timer.current = window.setTimeout(failed, Math.max(12000,word.length*200));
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
    <button class="speak" aria-label={label} onClick={() => play()}>🔊</button>
    {status && <span class="voice-status muted" role="status">{status}</span>}
  </>;
}

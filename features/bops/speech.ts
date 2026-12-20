"use client";

/**
 * Press-and-hold speech input via the browser's Web Speech API, only while the user holds the button.
 * Browsers may send audio to their own speech service; the UI says so. Nothing is recorded or stored by TANIN.
 */
import { useCallback, useEffect, useRef, useState } from "react";

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type Ctor = new () => RecognitionLike;

function getCtor(): Ctor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: Ctor; webkitSpeechRecognition?: Ctor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export type SpeechError = "unsupported" | "denied" | "no-speech" | "failed";

export function useHoldToTalk(onFinal: (text: string) => void, onError: (e: SpeechError) => void) {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  /** What the browser has heard so far while the button is held (shown live). */
  const [heard, setHeard] = useState("");
  const rec = useRef<RecognitionLike | null>(null);
  const transcript = useRef("");
  const released = useRef(false);
  const done = useRef(true);

  useEffect(() => setSupported(getCtor() !== null), []);
  // Unmount: never leave the microphone running.
  const detach = useCallback(() => {
    const r = rec.current;
    rec.current = null;
    if (r) {
      r.onend = r.onerror = r.onresult = null;
      r.abort();
    }
  }, []);
  useEffect(() => detach, [detach]);

  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    setListening(false);
    const text = transcript.current.trim();
    if (text) onFinal(text);
    else onError("no-speech");
  }, [onFinal, onError]);

  const start = useCallback(() => {
    const C = getCtor();
    if (!C) return onError("unsupported");
    detach();
    const r = new C();
    r.lang = navigator.language || "en-IN";
    r.interimResults = true;
    r.continuous = true;
    transcript.current = "";
    setHeard("");
    released.current = false;
    done.current = false;
    r.onresult = (e) => {
      if (rec.current !== r || done.current) return;
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i]![0]!.transcript;
      transcript.current = text;
      setHeard(text);
    };
    r.onerror = (e) => {
      if (rec.current !== r || done.current) return;
      done.current = true;
      setListening(false);
      onError(e.error === "not-allowed" || e.error === "service-not-allowed" ? "denied" : e.error === "no-speech" ? "no-speech" : "failed");
    };
    // The final result can arrive just after stop(); only finish once the engine ends.
    r.onend = () => {
      if (rec.current !== r) return;
      rec.current = null;
      setListening(false);
      // Some engines stop early. Wait for explicit release even then.
      if (released.current) finish();
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      done.current = true;
      detach();
      onError("failed");
    }
  }, [detach, finish, onError]);

  const stop = useCallback(() => {
    if (released.current || done.current) return;
    released.current = true;
    if (rec.current) rec.current.stop();
    else finish();
  }, [finish]);

  const cancel = useCallback(() => {
    done.current = true;
    released.current = false;
    detach();
    setListening(false);
    setHeard("");
  }, [detach]);

  return { supported, listening, heard, start, stop, cancel };
}

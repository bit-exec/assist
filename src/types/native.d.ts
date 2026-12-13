export interface NativeFetchResult {
  ok: boolean;
  title?: string;
  description?: string;
  excerpt?: string;
  url?: string;
  error?: string;
}

export interface NativeBridgeAPI {
  isDesktop: boolean;
  platform: string;
  fetchUrl: (url: string) => Promise<NativeFetchResult>;
  notify: (title: string, body: string) => Promise<boolean>;
  setAssistantName: (name: string) => Promise<void>;
  windowControl: (action: 'minimize' | 'maximize' | 'close') => Promise<void>;
  onGlobalSummon: (
    callback: (payload: { mode?: 'dump' | 'voice' | 'focus' }) => void
  ) => () => void;
}

export interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [subIndex: number]: { transcript: string };
    };
  };
}

export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

declare global {
  interface Window {
    nativeBridge?: NativeBridgeAPI;
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    Capacitor?: {
      isNativePlatform?: () => boolean;
      getPlatform?: () => string;
    };
  }
}

export {};

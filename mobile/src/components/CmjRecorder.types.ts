export interface RecordedClip {
  uri: string;
  fps: number | null;
  durationMs: number;
}

export interface CmjRecorderProps {
  athleteName: string;
  attemptNo: number;
  maxSeconds: number;
  /** Kayıt bu kadar saniye sonra kendiliğinden biter. */
  autoStopSeconds: number;
  preferredFps: number[];
  onRecorded: (clip: RecordedClip) => void;
  onCancel: () => void;
}

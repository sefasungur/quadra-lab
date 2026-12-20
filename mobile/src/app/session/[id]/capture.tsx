import * as Crypto from 'expo-crypto';
import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { CmjRecorder } from '../../../components/CmjRecorder';
import { Loading } from '../../../components/ui';
import { useApp } from '../../../lib/app-state';
import type { TestSession } from '../../../lib/types';

/** Çekim: deneme kimliği çekim başında üretilir; klip yükleme kuyruğuna alınır. */
export default function Capture() {
  const { id, athleteId } = useLocalSearchParams<{ id: string; athleteId: string }>();
  const { api, uploads } = useApp();
  const router = useRouter();
  const [s, setS] = useState<TestSession | null>(null);
  const attemptId = useRef(Crypto.randomUUID());
  const capturedAt = useRef(new Date().toISOString());

  useEffect(() => { api.session(id).then(setS); }, [api, id]);
  if (!s) return <Loading />;
  const p = s.participants.find((x) => x.athlete.id === athleteId);
  if (!p) return <Loading />;

  return (
    <CmjRecorder
      athleteName={p.athlete.name}
      attemptNo={p.attempts.length + 1}
      maxSeconds={s.protocol.rules.max_clip_seconds}
      autoStopSeconds={s.protocol.rules.clip_seconds ?? 4}
      preferredFps={s.protocol.setup.fps_preferred}
      onCancel={() => router.back()}
      onRecorded={async (clip) => {
        await uploads.add({
          attemptId: attemptId.current,
          sessionId: id,
          athleteId,
          uri: clip.uri,
          capturedAt: capturedAt.current,
          device: { platform: Platform.OS, fps: clip.fps, duration_ms: clip.durationMs },
        });
        router.back();
      }}
    />
  );
}

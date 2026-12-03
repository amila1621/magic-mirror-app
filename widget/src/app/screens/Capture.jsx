import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/index.js';
import { captureVideoFrame } from '../../lib/image.js';
import Screen from '../components/Screen.jsx';
import Icon from '../components/Icon.jsx';

const hasCamera = () =>
  typeof navigator !== 'undefined' && navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function';

/** Optional getUserMedia preview; stops the camera on unmount. */
function LiveCamera({ onCaptured, onCancel, onError }) {
  const { t } = useI18n();
  const video = useRef(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let stream = null;
    let stopped = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } }, audio: false })
      .then((s) => {
        if (stopped) return s.getTracks().forEach((tr) => tr.stop());
        stream = s;
        video.current.srcObject = s;
        return video.current.play();
      })
      .catch(() => onCancel('denied'));
    return () => {
      stopped = true;
      if (stream) stream.getTracks().forEach((tr) => tr.stop());
    };
  }, [onCancel]);

  async function capture() {
    setBusy(true);
    try {
      onCaptured(await captureVideoFrame(video.current));
    } catch (err) {
      onError(err);
    }
  }

  return (
    <div className="mm-camera">
      <video ref={video} playsInline muted aria-label={t('capture.camera_label')} />
      <div className="mm-actions mm-actions-row">
        <button type="button" className="mm-btn" onClick={() => onCancel()}>
          {t('capture.camera_cancel')}
        </button>
        <button type="button" className="mm-btn mm-btn-primary" onClick={capture} disabled={busy} aria-busy={busy}>
          {t('capture.camera_capture')}
        </button>
      </div>
    </div>
  );
}

/**
 * Wardrobe Insights opt-in: unticked by default, never required to scan.
 * insights = {brand, age, checked, onChange}; absent when the brand has it off.
 */
function InsightsOptIn({ insights, disabled }) {
  const { t } = useI18n();
  return (
    <label className="mm-optin">
      <input
        type="checkbox"
        checked={insights.checked}
        onChange={(e) => insights.onChange(e.target.checked)}
        disabled={disabled}
      />
      <span>
        <span className="mm-optin-title">{t('insights.optin', { brand: insights.brand })}</span>
        <span className="mm-small mm-optin-detail">{t('insights.optin_detail', { age: insights.age })}</span>
      </span>
    </label>
  );
}

/** Screen 2: camera file input, gallery input, optional live camera. */
export default function Capture({ onFile, onCaptured, onError, insights }) {
  const { t } = useI18n();
  const [live, setLive] = useState(false);
  const [denied, setDenied] = useState(false);
  const [busy, setBusy] = useState(false);

  function pick(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = ''; // the same file can be picked again later
    if (file) {
      setBusy(true);
      onFile(file);
    }
  }

  if (live) {
    return (
      <Screen title={t('capture.title')}>
        <LiveCamera
          onCaptured={onCaptured}
          onError={onError}
          onCancel={(reason) => {
            setLive(false);
            if (reason === 'denied') setDenied(true);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen title={t('capture.title')} subtitle={t('capture.hint')}>
      <div className="mm-actions">
        <label className={`mm-btn mm-btn-primary mm-file${busy ? ' is-disabled' : ''}`}>
          <Icon name="camera" />
          <span>{t('capture.take_photo')}</span>
          <input type="file" accept="image/*" capture="environment" onChange={pick} disabled={busy} />
        </label>
        <label className={`mm-btn mm-file${busy ? ' is-disabled' : ''}`}>
          <Icon name="image" />
          <span>{t('capture.choose_photo')}</span>
          <input type="file" accept="image/jpeg,image/png,image/webp,image/*" onChange={pick} disabled={busy} />
        </label>
        {hasCamera() && !denied && (
          <button type="button" className="mm-btn mm-btn-ghost" onClick={() => setLive(true)} disabled={busy}>
            <Icon name="video" />
            <span>{t('capture.live_camera')}</span>
          </button>
        )}
      </div>
      {insights && <InsightsOptIn insights={insights} disabled={busy} />}
      {denied && (
        <p className="mm-small mm-notice" role="status">
          {t('capture.camera_denied')}
        </p>
      )}
      {busy && (
        <p className="mm-small" role="status" aria-live="polite">
          {t('capture.processing')}
        </p>
      )}
    </Screen>
  );
}

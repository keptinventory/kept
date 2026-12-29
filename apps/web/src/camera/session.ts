/**
 * The capture camera (D34): the back camera, asked for 4K so the browser gives
 * the best it has, kept open for the whole session. Every reason it can't open has a name, so
 * the screen can say which ("Kept can't use the camera", D31) and offer the file
 * picker instead, which always works.
 *
 * Needs HTTPS (or localhost): `navigator.mediaDevices` doesn't exist on a plain-HTTP page.
 */

import { TRY } from '@/try/flag';

export const CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  audio: false,
  video: { facingMode: 'environment', width: { ideal: 3840 }, height: { ideal: 2160 } },
};

export type CameraProblem =
  /** Plain HTTP: no camera API at all (D31). */
  | 'insecure'
  /** This browser has no `getUserMedia`. */
  | 'unsupported'
  /** The person, or the browser's settings, said no. */
  | 'denied'
  /** No camera on this device. */
  | 'no_camera'
  /** Another app holds the camera. */
  | 'busy'
  | 'failed'
  /** Try Kept on the docs site (D246): no camera is asked for. */
  | 'demo';

export type MediaAccess = Pick<MediaDevices, 'getUserMedia'> &
  Partial<Pick<MediaDevices, 'enumerateDevices'>>;

export type CameraEnv = {
  secure: boolean;
  media: MediaAccess | null;
};

/** The page's own environment. */
export function cameraEnv(): CameraEnv {
  const secure = typeof window !== 'undefined' && window.isSecureContext === true;
  // Undefined on a plain-HTTP page, although the DOM types say it is always there.
  const devices =
    typeof navigator !== 'undefined'
      ? (navigator.mediaDevices as MediaDevices | undefined)
      : undefined;
  const media = typeof devices?.getUserMedia === 'function' ? devices : null;
  return { secure, media };
}

/** A problem known before asking: over HTTP, or no camera API. */
export function problemUpfront(env: CameraEnv): CameraProblem | null {
  if (TRY) return 'demo';
  if (!env.secure) return 'insecure';
  if (!env.media) return 'unsupported';
  return null;
}

/** A `getUserMedia` rejection, by its DOMException name. */
export function classifyCameraError(e: unknown): CameraProblem {
  const name = e && typeof e === 'object' && 'name' in e ? String(e.name) : '';
  if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError')
    return 'denied';
  if (
    name === 'NotFoundError' ||
    name === 'OverconstrainedError' ||
    name === 'DevicesNotFoundError'
  )
    return 'no_camera';
  if (name === 'NotReadableError' || name === 'AbortError' || name === 'TrackStartError')
    return 'busy';
  return 'failed';
}

/** One chosen camera (#516): that device exactly, at the same size as the usual pick. */
export function constraintsFor(deviceId: string): MediaStreamConstraints {
  const { facingMode: _, ...size } = CAMERA_CONSTRAINTS.video as MediaTrackConstraints;
  return { audio: false, video: { deviceId: { exact: deviceId }, ...size } };
}

export type OpenCamera =
  | {
      ok: true;
      stream: MediaStream;
      stop: () => void;
      /** The camera that opened, where the browser says. */
      deviceId?: string;
      /** A chosen camera didn't open, so the usual back camera did. */
      fellBack: boolean;
      /** The chosen camera opened facing the person, so it was let go (never offer it again). */
      facedUser: boolean;
    }
  | { ok: false; problem: CameraProblem };

const settingsOf = (stream: MediaStream) => stream.getVideoTracks?.()[0]?.getSettings?.();

const stopAll = (stream: MediaStream) => {
  for (const track of stream.getTracks()) track.stop();
};

function opened(stream: MediaStream, fellBack: boolean, facedUser = false): OpenCamera {
  const deviceId = settingsOf(stream)?.deviceId;
  return {
    ok: true,
    stream,
    stop: () => stopAll(stream),
    ...(deviceId ? { deviceId } : {}),
    fellBack,
    facedUser,
  };
}

/**
 * Opens the back camera, or the one chosen on this device (`deviceId`). A chosen camera that
 * won't open (gone, or busy) gives way to the usual pick, so Scan never sticks on it; a camera
 * the person refused is reported as it is. A chosen camera that opens facing the person (its
 * label didn't say, as on an iPhone in another language) is let go at once for the usual pick.
 */
export async function openCamera(
  env: CameraEnv = cameraEnv(),
  { deviceId }: { deviceId?: string } = {},
): Promise<OpenCamera> {
  const upfront = problemUpfront(env);
  if (upfront || !env.media) return { ok: false, problem: upfront ?? 'unsupported' };
  let facedUser = false;
  if (deviceId) {
    try {
      const stream = await env.media.getUserMedia(constraintsFor(deviceId));
      if (settingsOf(stream)?.facingMode !== 'user') return opened(stream, false);
      stopAll(stream);
      facedUser = true;
    } catch (e) {
      if (classifyCameraError(e) === 'denied') return { ok: false, problem: 'denied' };
    }
  }
  try {
    return opened(
      await env.media.getUserMedia(CAMERA_CONSTRAINTS),
      deviceId !== undefined,
      facedUser,
    );
  } catch (e) {
    return { ok: false, problem: classifyCameraError(e) };
  }
}

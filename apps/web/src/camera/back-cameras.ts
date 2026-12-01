/**
 * Which back camera Scan uses (#516). A phone may have several back cameras, and the one the
 * browser picks can be the ultra-wide, which can't focus close enough to read a small code. Once
 * the camera is allowed, the device list names them; Scan offers a switch when there are two or
 * more, and remembers the choice on this device only.
 *
 * Which way a camera faces comes from the browser's capabilities where it gives them, else from
 * the label ("camera2 0, facing back" on Android, "Back Camera" on an iPhone in English). When no
 * camera says, every camera counts, so a desktop with two webcams can switch too. A camera known
 * to face the person is never offered.
 */
import type { MediaAccess } from './session';

export type CameraChoice = { deviceId: string; label: string };

export const SCAN_CAMERA_KEY = 'kept.scan.camera';

const BACK = /\b(back|rear|environment)\b/i;
const FRONT = /\b(front|user|selfie)\b/i;

/** Which way a camera faces, when the browser or its label says. */
export function facingOf(d: MediaDeviceInfo): 'back' | 'front' | null {
  const caps = (d as Partial<InputDeviceInfo>).getCapabilities?.();
  const modes = caps?.facingMode ?? [];
  if (modes.includes('environment')) return 'back';
  if (modes.includes('user')) return 'front';
  if (BACK.test(d.label)) return 'back';
  if (FRONT.test(d.label)) return 'front';
  return null;
}

/**
 * The cameras the switch goes round. Empty before the camera is allowed (the browser hides the
 * ids until then) or where the device list can't be read.
 */
export async function backCameras(media: MediaAccess): Promise<CameraChoice[]> {
  if (typeof media.enumerateDevices !== 'function') return [];
  let devices: MediaDeviceInfo[];
  try {
    devices = await media.enumerateDevices();
  } catch {
    return [];
  }
  const videos = devices.filter((d) => d.kind === 'videoinput' && d.deviceId);
  const facing = videos.map(facingOf);
  const known = videos.filter((_, i) => facing[i] === 'back');
  const pick = known.length > 0 ? known : videos.filter((_, i) => facing[i] !== 'front');
  return pick.map((d) => ({ deviceId: d.deviceId, label: d.label }));
}

/** The camera after the one in use, round to the first. */
export function nextCamera(cameras: CameraChoice[], current?: string): CameraChoice | null {
  if (cameras.length === 0) return null;
  const i = cameras.findIndex((c) => c.deviceId === current);
  return cameras[(i + 1) % cameras.length] ?? null;
}

/** The camera chosen on this device, if any. */
export function savedCamera(): CameraChoice | null {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(SCAN_CAMERA_KEY) ?? 'null');
    if (
      v &&
      typeof v === 'object' &&
      'deviceId' in v &&
      typeof v.deviceId === 'string' &&
      v.deviceId
    ) {
      const label = 'label' in v && typeof v.label === 'string' ? v.label : '';
      return { deviceId: v.deviceId, label };
    }
    return null;
  } catch {
    return null;
  }
}

export function rememberCamera(c: CameraChoice): void {
  try {
    localStorage.setItem(SCAN_CAMERA_KEY, JSON.stringify(c));
  } catch {
    // No storage: the browser's own pick next time.
  }
}

export function forgetCamera(): void {
  try {
    localStorage.removeItem(SCAN_CAMERA_KEY);
  } catch {
    // No storage: nothing was kept.
  }
}

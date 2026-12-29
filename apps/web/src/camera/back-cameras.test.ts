/**
 * Which back camera Scan uses (#516): the cameras a switch cycles through, read from the device
 * list once the camera is allowed, and the choice remembered on this device. Plain data in and
 * out: no camera is opened.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  backCameras,
  facingOf,
  forgetCamera,
  nextCamera,
  rememberCamera,
  SCAN_CAMERA_KEY,
  savedCamera,
} from './back-cameras';

const video = (deviceId: string, label: string, facingMode?: string[]): MediaDeviceInfo =>
  ({
    kind: 'videoinput',
    deviceId,
    groupId: 'g',
    label,
    toJSON: () => ({}),
    ...(facingMode ? { getCapabilities: () => ({ facingMode }) } : {}),
  }) as unknown as MediaDeviceInfo;

const mic = { kind: 'audioinput', deviceId: 'm', groupId: 'g', label: 'Mic' } as MediaDeviceInfo;

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('which way a camera faces', () => {
  it('reads the capabilities first, then the label', () => {
    expect(facingOf(video('a', 'whatever', ['environment']))).toBe('back');
    expect(facingOf(video('a', 'whatever', ['user']))).toBe('front');
    expect(facingOf(video('a', 'camera2 0, facing back', []))).toBe('back');
    expect(facingOf(video('a', 'camera2 1, facing front'))).toBe('front');
    expect(facingOf(video('a', 'Back Ultra Wide Camera'))).toBe('back');
    expect(facingOf(video('a', 'Rear camera'))).toBe('back');
    expect(facingOf(video('a', 'Front Camera'))).toBe('front');
    expect(facingOf(video('a', 'USB Camera'))).toBeNull();
    expect(facingOf(video('a', ''))).toBeNull();
  });
});

describe('the cameras the switch offers', () => {
  const list = (devices: MediaDeviceInfo[]) => ({
    getUserMedia: vi.fn(),
    enumerateDevices: vi.fn(async () => devices),
  });

  it('offers only the back cameras when it can tell', async () => {
    const media = list([
      video('b0', 'camera2 0, facing back'),
      video('f1', 'camera2 1, facing front'),
      video('b2', 'camera2 2, facing back'),
      mic,
    ]);
    expect(await backCameras(media)).toEqual([
      { deviceId: 'b0', label: 'camera2 0, facing back' },
      { deviceId: 'b2', label: 'camera2 2, facing back' },
    ]);
  });

  it('offers every camera when it can tell for none of them', async () => {
    const media = list([video('c1', 'Integrated Camera'), video('c2', 'USB Camera')]);
    expect((await backCameras(media)).map((c) => c.deviceId)).toEqual(['c1', 'c2']);
  });

  it('leaves out a front camera, even when the others say nothing', async () => {
    const media = list([video('c1', 'Camera A'), video('f', 'Front Camera'), video('c2', '')]);
    expect((await backCameras(media)).map((c) => c.deviceId)).toEqual(['c1', 'c2']);
  });

  it('offers nothing before the camera is allowed (no ids yet), or without the device list', async () => {
    expect(await backCameras(list([video('', ''), video('', '')]))).toEqual([]);
    expect(await backCameras({ getUserMedia: vi.fn() })).toEqual([]);
    expect(
      await backCameras({
        getUserMedia: vi.fn(),
        enumerateDevices: vi.fn().mockRejectedValue(new Error('no')),
      }),
    ).toEqual([]);
  });
});

describe('the next camera', () => {
  const cams = [
    { deviceId: 'a', label: 'A' },
    { deviceId: 'b', label: 'B' },
    { deviceId: 'c', label: 'C' },
  ];
  it('goes round, starting from the one in use', () => {
    expect(nextCamera(cams, 'a')?.deviceId).toBe('b');
    expect(nextCamera(cams, 'c')?.deviceId).toBe('a');
    expect(nextCamera(cams, 'unknown')?.deviceId).toBe('a');
    expect(nextCamera([], 'a')).toBeNull();
  });
});

describe('the remembered camera', () => {
  it('is kept on this device, and forgotten on request', () => {
    expect(savedCamera()).toBeNull();
    rememberCamera({ deviceId: 'b2', label: 'camera2 2, facing back' });
    expect(Object.keys(localStorage)).toEqual([SCAN_CAMERA_KEY]);
    expect(savedCamera()).toEqual({ deviceId: 'b2', label: 'camera2 2, facing back' });
    forgetCamera();
    expect(savedCamera()).toBeNull();
  });

  it('reads nothing from a damaged entry, or without storage', () => {
    localStorage.setItem(SCAN_CAMERA_KEY, '{not json');
    expect(savedCamera()).toBeNull();
    localStorage.setItem(SCAN_CAMERA_KEY, JSON.stringify({ deviceId: 7 }));
    expect(savedCamera()).toBeNull();
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(savedCamera()).toBeNull();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(() => rememberCamera({ deviceId: 'x', label: '' })).not.toThrow();
  });
});

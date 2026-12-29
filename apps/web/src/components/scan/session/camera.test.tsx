/**
 * The scan session's camera opens the back camera chosen on Scan (#516), and the browser's own
 * back camera when none was chosen. The camera is a fake and the decode loop is replaced: no real
 * camera is opened.
 */
import { waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CameraEnv } from '@/camera/session';
import { renderUI } from '@/test/render';
import { SessionCamera } from './camera';

vi.mock('@/camera/scanner', () => ({ startScanLoop: () => () => {} }));
vi.mock('@/camera/worker-detect', () => ({ workerDecoder: () => null }));

function fakeCamera() {
  const getUserMedia = vi.fn(
    async () => ({ getTracks: () => [], getVideoTracks: () => [] }) as unknown as MediaStream,
  );
  const camera: CameraEnv = { secure: true, media: { getUserMedia } };
  return { camera, getUserMedia };
}

const view = (camera: CameraEnv) => (
  <SessionCamera
    detect={async () => []}
    decoder={null}
    paused={false}
    onReads={vi.fn()}
    camera={camera}
    flashes={[]}
  />
);

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
});
afterEach(() => localStorage.clear());

describe('the session camera', () => {
  it('opens the back camera chosen on Scan', async () => {
    localStorage.setItem(
      'kept.scan.camera',
      JSON.stringify({ deviceId: 'b2', label: 'camera2 2, facing back' }),
    );
    const { camera, getUserMedia } = fakeCamera();
    await renderUI(view(camera));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    expect(getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'b2' } }) }),
    );
  });

  it('never opens a remembered camera that faces the person', async () => {
    localStorage.setItem(
      'kept.scan.camera',
      JSON.stringify({ deviceId: 'f1', label: 'Frontkamera' }),
    );
    const stopFront = vi.fn();
    const getUserMedia = vi
      .fn()
      .mockResolvedValueOnce({
        getTracks: () => [{ stop: stopFront }],
        getVideoTracks: () => [{ getSettings: () => ({ deviceId: 'f1', facingMode: 'user' }) }],
      } as unknown as MediaStream)
      .mockResolvedValue({
        getTracks: () => [],
        getVideoTracks: () => [],
      } as unknown as MediaStream);
    await renderUI(view({ secure: true, media: { getUserMedia } }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    expect(stopFront).toHaveBeenCalled();
    expect(getUserMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ facingMode: 'environment' }) }),
    );
    await waitFor(() => expect(localStorage.getItem('kept.scan.camera')).toBeNull());
  });

  it('opens the browser’s own back camera when none was chosen', async () => {
    const { camera, getUserMedia } = fakeCamera();
    await renderUI(view(camera));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    expect(getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ facingMode: 'environment' }) }),
    );
  });
});

/**
 * The live scanner when the decoder gives up (#486): it lets go of the camera, says the scanner
 * didn't start rather than blaming the browser, and "Try again" opens the camera and the
 * decode loop afresh. The camera is a fake stream and the loop is replaced: the test decides when
 * the decoder gives up. No real camera is opened.
 */
import { act, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CameraEnv } from '@/camera/session';
import { renderUI } from '@/test/render';
import { ScannerView } from './scanner-view';

const loop = vi.hoisted(() => ({
  starts: 0,
  unavailable: null as (() => void) | null,
}));
vi.mock('@/camera/scanner', () => ({
  buzz: () => {},
  startScanLoop: (
    _video: unknown,
    _detect: unknown,
    _onRead: unknown,
    opts: { onUnavailable?: () => void },
  ) => {
    loop.starts += 1;
    loop.unavailable = opts.onUnavailable ?? null;
    return () => {};
  },
}));

function fakeCamera() {
  const stops: ReturnType<typeof vi.fn>[] = [];
  const getUserMedia = vi.fn(async () => {
    const stop = vi.fn();
    stops.push(stop);
    return { getTracks: () => [{ stop }] } as unknown as MediaStream;
  });
  const camera: CameraEnv = { secure: true, media: { getUserMedia } };
  return { camera, getUserMedia, stops };
}

beforeEach(() => {
  HTMLMediaElement.prototype.play = vi.fn(async () => {});
  loop.starts = 0;
  loop.unavailable = null;
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('when the decoder gives up', () => {
  it('lets go of the camera, and Try again opens it and the decoder afresh', async () => {
    const { camera, getUserMedia, stops } = fakeCamera();
    const onProblem = vi.fn();
    const onRetry = vi.fn();
    const { user } = await renderUI(
      <ScannerView
        detect={async () => []}
        paused={false}
        onRead={vi.fn()}
        onProblem={onProblem}
        onRetry={onRetry}
        camera={camera}
      />,
    );
    await waitFor(() => expect(loop.starts).toBe(1));
    act(() => loop.unavailable?.());

    expect(await screen.findByText("Kept can't scan here")).toBeInTheDocument();
    expect(screen.getByText("The scanner didn't start.")).toBeInTheDocument();
    expect(screen.queryByText(/This browser can't read codes/)).not.toBeInTheDocument();
    expect(onProblem).toHaveBeenCalledWith('no_scanner');
    // The camera isn't held while nothing can be read.
    expect(stops[0]).toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(loop.starts).toBe(2));
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Kept can't scan here")).not.toBeInTheDocument();
    expect(screen.getByLabelText('Camera view')).toBeInTheDocument();
  });

  it('offers Try again for a busy camera, but not for one that is turned off', async () => {
    const busy = vi.fn(async () => {
      throw new DOMException('Could not start video source', 'NotReadableError');
    });
    const first = await renderUI(
      <ScannerView
        detect={async () => []}
        paused={false}
        onRead={vi.fn()}
        camera={{ secure: true, media: { getUserMedia: busy } }}
      />,
    );
    expect(await screen.findByText(/Another app is using the camera/)).toBeInTheDocument();
    await first.user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(busy).toHaveBeenCalledTimes(2));
    first.unmount();

    const denied = vi.fn(async () => {
      throw new DOMException('Permission denied', 'NotAllowedError');
    });
    await renderUI(
      <ScannerView
        detect={async () => []}
        paused={false}
        onRead={vi.fn()}
        camera={{ secure: true, media: { getUserMedia: denied } }}
      />,
    );
    expect(await screen.findByText('Camera access is off for Kept.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});

describe('choosing the back camera (#516)', () => {
  const dev = (deviceId: string, label: string) =>
    ({ kind: 'videoinput', deviceId, groupId: 'g', label }) as MediaDeviceInfo;
  const PHONE = [
    dev('b0', 'camera2 0, facing back'),
    dev('f1', 'camera2 1, facing front'),
    dev('b2', 'camera2 2, facing back'),
  ];

  /** A phone whose default back camera is `b0`; a chosen id opens that camera, if it exists. */
  function fakePhone(
    devices: MediaDeviceInfo[],
    defaultId = 'b0',
    { facingUser = [] as string[], settings = true } = {},
  ) {
    const stops: ReturnType<typeof vi.fn>[] = [];
    const getUserMedia = vi.fn(async (c?: MediaStreamConstraints) => {
      const video = (c?.video ?? {}) as MediaTrackConstraints;
      const exact = (video.deviceId as { exact?: string } | undefined)?.exact;
      if (exact && !devices.some((d) => d.deviceId === exact))
        throw new DOMException('gone', 'OverconstrainedError');
      const id = exact ?? defaultId;
      const stop = vi.fn();
      stops.push(stop);
      const facingMode = facingUser.includes(id) ? 'user' : 'environment';
      return {
        getTracks: () => [{ stop }],
        ...(settings
          ? { getVideoTracks: () => [{ getSettings: () => ({ deviceId: id, facingMode }) }] }
          : {}),
      } as unknown as MediaStream;
    });
    const enumerateDevices = vi.fn(async () => devices);
    const camera: CameraEnv = { secure: true, media: { getUserMedia, enumerateDevices } };
    return { camera, getUserMedia, stops };
  }

  const view = (camera: CameraEnv, paused = false) => (
    <ScannerView detect={async () => []} paused={paused} onRead={vi.fn()} camera={camera} />
  );

  afterEach(() => localStorage.clear());

  it('switches to the next back camera, lets go of the first, and remembers the choice', async () => {
    const { camera, getUserMedia, stops } = fakePhone(PHONE);
    const { user } = await renderUI(view(camera));
    // With nothing chosen yet, the browser's own back camera, as before.
    expect(getUserMedia).toHaveBeenNthCalledWith(1, {
      audio: false,
      video: { facingMode: 'environment', width: { ideal: 3840 }, height: { ideal: 2160 } },
    });

    await user.click(await screen.findByRole('button', { name: 'Switch camera' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: false,
      video: { deviceId: { exact: 'b2' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
    });
    expect(stops[0]).toHaveBeenCalled();
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('kept.scan.camera') ?? 'null')).toEqual({
        deviceId: 'b2',
        label: 'camera2 2, facing back',
      }),
    );
    // Round again: back to the first back camera, never the front one.
    await user.click(await screen.findByRole('button', { name: 'Switch camera' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(3));
    expect(getUserMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'b0' } }) }),
    );
  });

  it('keeps Switch camera and its focus while the next camera opens, then says it switched', async () => {
    const { camera, getUserMedia } = fakePhone(PHONE);
    // The next camera takes a moment to open.
    let opened: (() => void) | undefined;
    const open = getUserMedia.getMockImplementation();
    const { user } = await renderUI(view(camera));
    const button = await screen.findByRole('button', { name: 'Switch camera' });
    getUserMedia.mockImplementationOnce(async (c?: MediaStreamConstraints) => {
      await new Promise<void>((r) => {
        opened = r;
      });
      return (open as NonNullable<typeof open>)(c);
    });
    await user.click(button);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    // Opening: the same button, still focused, and nothing said yet.
    expect(screen.getByRole('button', { name: 'Switch camera' })).toBe(button);
    expect(button).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('');
    act(() => opened?.());
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Camera switched'));
    expect(screen.getByRole('button', { name: 'Switch camera' })).toHaveFocus();
  });

  // The #606 review: the switched-to camera drops out, so the usual one opens again and only one
  // back camera is left. The button keeps its place and the focus, and nothing says it switched.
  it('keeps Switch camera and its focus, and says nothing, when the next camera turns out to face the person', async () => {
    const TWO = [dev('c0', 'Rückkamera'), dev('c1', 'Frontkamera')];
    const { camera, getUserMedia } = fakePhone(TWO, 'c0', { facingUser: ['c1'] });
    const { user } = await renderUI(view(camera));
    const button = await screen.findByRole('button', { name: 'Switch camera' });
    await user.click(button);
    // c1 opened facing the person, was let go, and c0 opened again.
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(3));
    await waitFor(() => expect(screen.getByLabelText('Camera view')).toBeInTheDocument());
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Switch camera' })).toBe(button);
    expect(button).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('');
    // Pressed again, there is nowhere to go: nothing opens.
    await user.click(button);
    await act(async () => {});
    expect(getUserMedia).toHaveBeenCalledTimes(3);
    // Once the focus leaves it, the button goes: one back camera has no switch.
    await user.tab();
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Switch camera' })).not.toBeInTheDocument(),
    );
  });

  it('keeps Switch camera and its focus, and says nothing, when the next camera is gone', async () => {
    const devices = [...PHONE];
    const { camera, getUserMedia } = fakePhone(devices);
    const { user } = await renderUI(view(camera));
    const button = await screen.findByRole('button', { name: 'Switch camera' });
    // b2 is unplugged, or the browser stops listing it, before the press.
    devices.splice(2, 1);
    await user.click(button);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(3));
    expect(getUserMedia).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'b2' } }) }),
    );
    await waitFor(() => expect(screen.getByLabelText('Camera view')).toBeInTheDocument());
    await act(async () => {});
    expect(screen.getByRole('button', { name: 'Switch camera' })).toBe(button);
    expect(button).toHaveFocus();
    expect(screen.getByRole('status')).toHaveTextContent('');
    expect(localStorage.getItem('kept.scan.camera')).toBeNull();
  });

  it('opens the remembered camera next time', async () => {
    localStorage.setItem(
      'kept.scan.camera',
      JSON.stringify({ deviceId: 'b2', label: 'camera2 2, facing back' }),
    );
    const { camera, getUserMedia } = fakePhone(PHONE);
    await renderUI(view(camera));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    expect(getUserMedia).toHaveBeenCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'b2' } }) }),
    );
  });

  it('falls back to the usual camera and forgets a remembered one that is gone', async () => {
    localStorage.setItem('kept.scan.camera', JSON.stringify({ deviceId: 'old', label: 'USB' }));
    const { camera, getUserMedia } = fakePhone(PHONE);
    await renderUI(view(camera));
    expect(await screen.findByRole('button', { name: 'Switch camera' })).toBeInTheDocument();
    expect(getUserMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ facingMode: 'environment' }) }),
    );
    expect(screen.getByLabelText('Camera view')).toBeInTheDocument();
    expect(localStorage.getItem('kept.scan.camera')).toBeNull();
  });

  it('finds a remembered camera again by its name when the browser gave it a new id', async () => {
    localStorage.setItem(
      'kept.scan.camera',
      JSON.stringify({ deviceId: 'old-b2', label: 'camera2 2, facing back' }),
    );
    const { camera, getUserMedia } = fakePhone(PHONE);
    await renderUI(view(camera));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(3));
    expect(getUserMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'b2' } }) }),
    );
    expect(JSON.parse(localStorage.getItem('kept.scan.camera') ?? 'null')?.deviceId).toBe('b2');
  });

  // Labels a camera's facing can't be read from (an iPhone in German): every camera is offered
  // until one opens facing the person.
  const UNNAMED = [
    dev('c0', 'Rückkamera'),
    dev('c1', 'Frontkamera'),
    dev('c2', 'Rückkamera (Ultraweitwinkel)'),
  ];

  it('never keeps a camera that turns out to face the person, and leaves it out of the round', async () => {
    const { camera, getUserMedia, stops } = fakePhone(UNNAMED, 'c0', { facingUser: ['c1'] });
    const { user } = await renderUI(view(camera));
    await user.click(await screen.findByRole('button', { name: 'Switch camera' }));
    // c1 opened, said it faces the person, was let go, and the usual camera opened again.
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(3));
    expect(getUserMedia).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'c1' } }) }),
    );
    expect(stops[1]).toHaveBeenCalled();
    expect(localStorage.getItem('kept.scan.camera')).toBeNull();

    // c0 and c2 are left: the next press goes to c2, and that is remembered.
    await user.click(await screen.findByRole('button', { name: 'Switch camera' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(4));
    expect(getUserMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ deviceId: { exact: 'c2' } }) }),
    );
    await waitFor(() =>
      expect(JSON.parse(localStorage.getItem('kept.scan.camera') ?? 'null')?.deviceId).toBe('c2'),
    );
  });

  it('forgets a remembered camera that faces the person', async () => {
    localStorage.setItem(
      'kept.scan.camera',
      JSON.stringify({ deviceId: 'c1', label: 'Frontkamera' }),
    );
    const { camera, getUserMedia } = fakePhone(UNNAMED, 'c0', { facingUser: ['c1'] });
    await renderUI(view(camera));
    await waitFor(() => expect(localStorage.getItem('kept.scan.camera')).toBeNull());
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia).toHaveBeenLastCalledWith(
      expect.objectContaining({ video: expect.objectContaining({ facingMode: 'environment' }) }),
    );
  });

  it("goes round even where the browser doesn't say which camera is open", async () => {
    const { camera, getUserMedia } = fakePhone(PHONE, 'b0', { settings: false });
    const { user } = await renderUI(view(camera));
    await user.click(await screen.findByRole('button', { name: 'Switch camera' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    await user.click(await screen.findByRole('button', { name: 'Switch camera' }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(3));
    const opened = getUserMedia.mock.calls.map(
      (c) =>
        (
          (c[0]?.video as MediaTrackConstraints | undefined)?.deviceId as
            | { exact?: string }
            | undefined
        )?.exact,
    );
    expect(opened).toEqual([undefined, 'b0', 'b2']);
  });

  it('shows no switch with one back camera, on a desktop with one camera, or while an answer shows', async () => {
    const one = fakePhone([dev('b0', 'Back Camera'), dev('f1', 'Front Camera')]);
    const a = await renderUI(view(one.camera));
    await waitFor(() => expect(screen.getByLabelText('Camera view')).toBeInTheDocument());
    await act(async () => {});
    expect(screen.queryByRole('button', { name: 'Switch camera' })).not.toBeInTheDocument();
    a.unmount();

    const desk = fakePhone([dev('c1', 'Integrated Camera')], 'c1');
    const b = await renderUI(view(desk.camera));
    await act(async () => {});
    expect(screen.queryByRole('button', { name: 'Switch camera' })).not.toBeInTheDocument();
    b.unmount();

    const two = fakePhone(PHONE);
    function Answering() {
      const [paused, setPaused] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setPaused(true)}>
            Answer
          </button>
          {view(two.camera, paused)}
        </>
      );
    }
    const c = await renderUI(<Answering />);
    expect(await screen.findByRole('button', { name: 'Switch camera' })).toBeInTheDocument();
    await c.user.click(screen.getByRole('button', { name: 'Answer' }));
    expect(screen.queryByRole('button', { name: 'Switch camera' })).not.toBeInTheDocument();
  });
});

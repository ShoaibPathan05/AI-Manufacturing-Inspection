import { analyzeConveyorRgbaFrame } from './videoFrameAnalysis';

let workerBgGray: Float32Array | null = null;

self.onmessage = (
  event: MessageEvent<{
    type: 'reset' | 'frame';
    id?: number;
    width?: number;
    height?: number;
    buffer?: ArrayBuffer;
  }>,
) => {
  const payload = event.data;
  if (payload.type === 'reset') {
    workerBgGray = null;
    return;
  }

  if (
    payload.type === 'frame' &&
    payload.buffer &&
    typeof payload.width === 'number' &&
    typeof payload.height === 'number'
  ) {
    const rgba = new Uint8ClampedArray(payload.buffer);
    const analyzed = analyzeConveyorRgbaFrame(rgba, payload.width, payload.height, workerBgGray);
    workerBgGray = analyzed.nextBgGray;
    self.postMessage({
      id: payload.id,
      regions: analyzed.regions,
      meanLuminance: analyzed.meanLuminance,
    });
  }
};

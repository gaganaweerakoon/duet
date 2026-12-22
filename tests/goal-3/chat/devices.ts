import { expect, type Page } from "@playwright/test";
declare global {
  interface Window {
    captures: MediaStream[];
    deny?: boolean;
    delay?: boolean;
    grant?: () => void;
    rtc: RTCPeerConnection[];
  }
}
// Deterministic hardware input. MediaRecorder, codecs, SDP, ICE and RTP stay real.
export async function devices(p: Page) {
  await p.addInitScript(() => {
    window.captures = [];
    window.rtc = [];
    if (window.RTCPeerConnection)
      window.RTCPeerConnection = class extends RTCPeerConnection {
        constructor(config?: RTCConfiguration) {
          super(config);
          window.rtc.push(this);
        }
      };
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (window.deny)
        throw new DOMException("Permission denied", "NotAllowedError");
      const stream = new MediaStream();
      const audio = new AudioContext(),
        osc = audio.createOscillator();
      if (constraints?.audio) {
        const output = audio.createMediaStreamDestination();
        osc.connect(output);
        osc.start();
        stream.addTrack(output.stream.getAudioTracks()[0]);
      }
      const canvas = document.createElement("canvas");
      canvas.height = 320;
      canvas.width = 480;
      const pen = canvas.getContext("2d")!;
      if (constraints?.video)
        stream.addTrack(canvas.captureStream(15).getVideoTracks()[0]);
      let step = 0;
      const loop = setInterval(() => {
        if (stream.getTracks().every((t) => t.readyState === "ended")) {
          clearInterval(loop);
          if (constraints?.audio) osc.stop();
          void audio.close();
          return;
        }
        pen.fillStyle = "#10392d";
        pen.fillRect(0, 0, 480, 320);
        pen.font = "bold 45px sans-serif";
        pen.fillStyle = "#baf5d4";
        pen.fillText("Duet", 48, 156);
        pen.fillStyle = "#e2b74f";
        pen.fillRect(32 + (step++ % 300), 200, 104, 15);
      }, 70);
      window.captures.push(stream);
      if (window.delay)
        await new Promise<void>((resolve) => (window.grant = resolve));
      return stream;
    };
  });
}
export async function released(p: Page) {
  await expect
    .poll(
      () =>
        p.evaluate(
          () =>
            window.captures.every((s) =>
              s.getTracks().every((t) => t.readyState === "ended"),
            ) && window.rtc.every((pc) => pc.signalingState === "closed"),
        ),
      { timeout: 16000 },
    )
    .toBe(true);
}

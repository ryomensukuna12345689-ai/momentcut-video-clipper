# MomentCut

A browser-based, AI-free automatic video highlight finder. Upload a long recording, scan audio energy and low-resolution scene changes, then automatically cut candidate moments into separate files.

## Current MVP

- Local browser processing; source video is not uploaded.
- MP4, MOV, WEBM and MKV input (codec compatibility varies).
- Audio RMS / energy analysis and sampled visual scene-change analysis.
- Weighted highlight ranking, overlap suppression and configurable clip count/length/sensitivity.
- Automatic stream-copy cutting with individual downloads and ZIP export.
- No captions, subtitles, AI models, AI APIs, accounts or paid processing APIs.

## Run locally

```bash
npm install
npm run dev
```

Build with `npm run build`.

## Important limitations

This is a browser-local MVP, not a production-grade cloud video pipeline. FFmpeg.wasm needs substantial browser memory and can be slow on long or high-resolution files. The current interface limits input files to 2 GB. Cutting uses stream copy to prioritize speed, so clip starts can align to nearby keyframes rather than the exact requested timestamp. Codec/container compatibility varies; H.264 MP4 is the safest input.

The signal-based detector finds energetic or visually changing moments. It does not understand semantic meaning, jokes, story context or gameplay events, and therefore cannot guarantee that every selected segment is genuinely interesting. A future high-performance release should use a native FFmpeg processing service with a job queue and hardware acceleration, while retaining the same non-AI scoring approach.

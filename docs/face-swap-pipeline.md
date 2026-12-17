# Face swap / video re-creation pipeline (fas.lol)

## Goal
Given a reference video with a person, replace the face (and optionally hairstyle/clothing color) with a target image, preserving motion, camera, background, timing and audio.

## Proven working pipeline (Wan 3.0 via OpenRouter)
1. **Inspect reference**: `ffprobe` (duration, size, fps). Split into shots manually or via scene detect. Example: 13.7s, 720x1280, 30fps, 3 shots (0–4.5s, 4.5–9.5s, 9.5–13.7s).
2. **Upload assets through fas.lol API** so they get public HTTPS URLs:
   - `POST /editor/api/uploads/presign` → `PUT` to returned `presignedUrl`.
   - `GET /editor/media/<user-id>/<name>` is public and usable by providers.
3. **Per-shot generation**: model `alibaba/wan-3.0`, payload:
   - `prompt`: "Replace the person's face and hairstyle with ... Keep original motion, camera, background, lighting, framing and audio."
   - `resolution: "480p"` (supported: 480p/720p/1080p).
   - `input_references`: `[{type:"video_url",video_url:{url}}, {type:"image_url",image_url:{url}}]`.
   - Do **not** pass `duration`/`aspect_ratio` when video input is used — Wan treats it as edit and derives these from source; unknown params may cause 400.
   - Poll `GET /api/v1/videos/<id>` until `completed`; download `urls[0]` with the provider key.
4. **Stitch**: ffmpeg concat demuxer of the 3 generated clips + original audio:
   ```
   ffmpeg -nostdin -y -f concat -safe 0 -i list.txt -i reference.mp4 \
     -map 0:v -map 1:a -c:v libx264 -crf 23 -pix_fmt yuv420p \
     -c:a aac -b:a 128k -shortest -movflags +faststart final.mp4
   ```
   `-nostdin` is required when running from a piped script, otherwise ffmpeg eats the rest of the script.

## Important findings
- Wan 3.0 returns ~5.0s clips even from longer source segments; stitching 3 clips then re-adding audio works but seams may be visible. Single-job long-video alternatives below.
- Seedance 2.5 rejects real-person likeness: "input video may contain real person; generate target with Seedream first". It also rejects `duration`/`aspect_ratio` for video-edit jobs — output follows source.
- Gemini Omni fails here: "Video generation with uploaded video or audio is unavailable in your region".
- OpenRouter/Wan blocks recognizable public figures: "output content is suspected to include the likeness of a public figure". Workaround: generate a fictional, non-identifiable reference image first (image model, $0.04) and use that.
- Higgsfield Genjutsu Motion Transfer is purpose-built for this task (source video + 1–8 target face images, 4–30s, keeps audio), but needs an API key and is not integrated yet. Cost 480p ~$0.154/s, 720p ~$0.3446/s.

## Verified single-job run (alibaba/happywan, 2026-12-17)
- Submitted full 13.674s source + one fictional glamour reference image in a single job with `task: edit`, `resolution: 480p`, `generate_audio: true` and Russian text in the prompt.
- **Important:** `task: edit` rejects `duration` and `aspect_ratio` — both must be omitted; output length and aspect follow the source video automatically.
- Result: `13.541667s`, 480x854, with audio, cost **$1.355**, no stitch seams. Frame check: pigtails, red deep neckline, laundromat preserved. STT confirms mostly Russian speech (some words garbled).
- OpenRouter job took ~6–7 min; our 5-minute poller timed out but the job completed successfully afterward. Always re-check the remote job by ID before declaring failure.

## Single-job candidates from OpenRouter `/api/v1/videos/models`
- `alibaba/happywan` — 2–45s, `task: edit`, text/image/video/audio input, up to 50 reference images; ~$0.05/s output + $0.05/s input video at 480p. Best candidate for one-pass full-length edit.
- `alibaba/happywan-prime` — same but faster; ~$0.068/s out + $0.0408/s in at 480p.
- `meta/muse-video-2` — 4–30s, video+image+audio input, synced audio; $0.08/s out + $0.08/s in.
- `black-forest-labs/flux-3-1-video` — 5–20s, up to 8 mixed refs, 720p ~$0.10/s out + $0.11/s reference.
- `bytedance/seedance-2.5` — 4–30s, video edit/extension, but strict identity policy.
- `runway/aleph-2` — in-context video edit, no fixed duration, $0.28/s min $0.56 (expensive but strong at preserving non-target details).

## Cost of proven 3-shot run
Wan 3.0 480p, three ~5s jobs ≈ $0.56 each ≈ **$1.68**, plus optional $0.04 for a generated target image.

## Policy
Only swap faces with the consent of the person; check Meta ad policies before publishing.

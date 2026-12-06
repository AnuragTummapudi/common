#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <path-to-human-narration-audio> [output-mp4]"
  echo "Example: $0 ~/Downloads/common-narration.wav"
  exit 1
fi

AUDIO_INPUT="$1"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
VIDEO_INPUT="${SCRIPT_DIR}/common-ethglobal-visuals.mp4"
OUTPUT_FILE="${2:-${SCRIPT_DIR}/common-ethglobal-final.mp4}"

if [ ! -f "$VIDEO_INPUT" ]; then
  echo "Error: Visual master not found at $VIDEO_INPUT"
  exit 1
fi

if [ ! -f "$AUDIO_INPUT" ]; then
  echo "Error: Narration audio not found at $AUDIO_INPUT"
  exit 1
fi

echo "Merging human narration ($AUDIO_INPUT) with visual track ($VIDEO_INPUT)..."

# Copy video stream untouched (1920x1080 @ 30fps), normalize speech to -16 LUFS,
# pad/trim audio cleanly to match the exact visual duration, and optimize MP4 faststart.
VIDEO_DURATION="$(ffprobe -v error -show_entries format=duration -of default=noprint_wrappers=1:nokey=1 "$VIDEO_INPUT")"

ffmpeg -y \
  -i "$VIDEO_INPUT" \
  -i "$AUDIO_INPUT" \
  -filter_complex "[1:a]loudnorm=I=-16:TP=-1.5:LRA=11,apad=whole_dur=${VIDEO_DURATION}[a]" \
  -map 0:v:0 \
  -map "[a]" \
  -c:v copy \
  -c:a aac \
  -b:a 192k \
  -ar 48000 \
  -t "$VIDEO_DURATION" \
  -movflags +faststart \
  "$OUTPUT_FILE"

echo "Done! Final submission video written to: $OUTPUT_FILE"
ffprobe -v error -show_entries format=duration,size:stream=codec_type,codec_name,width,height,r_frame_rate "$OUTPUT_FILE"

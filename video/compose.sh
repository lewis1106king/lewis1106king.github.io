#!/usr/bin/env bash
# Encode the TEAM S concept video.
# Burn-in plan:
#   1. Scale the 1280x720 frames to 1920x1080.
#   2. Keep the concept-video label, title cards, algorithm bars, and comparison labels.
#   3. Burn the Korean VTT captions at the bottom.
#   4. Write H.264 MP4 (yuv420p, faststart), a 720p copy, a poster, and the VTT sidecar.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
FRAMES="$ROOT/out/frames"
AUDIO="$ROOT/audio"
FONT="$ROOT/fonts/Pretendard-Regular.otf"
VTT="$ROOT/teams-intro.ko.vtt"
OUT="$ROOT/out"
PUBLIC="$ROOT/../public/media"
mkdir -p "$OUT" "$AUDIO" "$PUBLIC"

need_frames=2160
have_frames=$(find "$FRAMES" -maxdepth 1 -name 'frame_*.png' | wc -l)
if [[ "$have_frames" -lt "$need_frames" ]]; then
  echo "Need $need_frames frames, found $have_frames" >&2
  exit 1
fi
for i in $(seq 1 "$need_frames"); do
  frame=$(printf "%s/frame_%04d.png" "$FRAMES" "$i")
  if [[ ! -f "$frame" ]]; then
    echo "Missing $frame" >&2
    exit 1
  fi
done

# Original bed and cues. No third-party music.
ffmpeg -y -f lavfi -i "sine=frequency=92:sample_rate=48000:duration=90" \
  -f lavfi -i "sine=frequency=146:sample_rate=48000:duration=90" \
  -f lavfi -i "anoisesrc=color=pink:sample_rate=48000:duration=90:amplitude=0.012" \
  -f lavfi -i "sine=frequency=420:sample_rate=48000:duration=0.28" \
  -f lavfi -i "sine=frequency=620:sample_rate=48000:duration=0.22" \
  -filter_complex "\
    [0]volume=0.035[a];\
    [1]volume=0.02[b];\
    [2]volume=0.28[c];\
    [3]adelay=35600|35600,volume=0.18,afade=t=out:st=0.16:d=0.12[fail];\
    [4]adelay=60800|60800,volume=0.16,afade=t=out:st=0.12:d=0.10[hand];\
    [a][b][c][fail][hand]amix=inputs=5:normalize=0,alimiter=limit=0.8" \
  -c:a pcm_s16le "$OUT/bed.wav"

ffmpeg -y \
  -i "$OUT/bed.wav" \
  -i "$AUDIO/n1.mp3" -i "$AUDIO/n2.mp3" -i "$AUDIO/n3.mp3" -i "$AUDIO/n4.mp3" \
  -i "$AUDIO/n5.mp3" -i "$AUDIO/n6.mp3" -i "$AUDIO/n7.mp3" -i "$AUDIO/n8.mp3" \
  -filter_complex "\
    [1]adelay=500|500,volume=1.7[n1];\
    [2]adelay=8200|8200,volume=1.7[n2];\
    [3]adelay=18600|18600,volume=1.7[n3];\
    [4]adelay=35600|35600,volume=1.7[n4];\
    [5]adelay=45600|45600,volume=1.7[n5];\
    [6]adelay=60800|60800,volume=1.7[n6];\
    [7]adelay=75400|75400,volume=1.7[n7];\
    [8]adelay=85600|85600,volume=1.7[n8];\
    [0][n1][n2][n3][n4][n5][n6][n7][n8]amix=inputs=9:normalize=0:duration=first,alimiter=limit=0.95[a]" \
  -map "[a]" -t 90 -c:a aac -b:a 160k "$OUT/soundtrack.m4a"

# Scene 5 bars follow sim-facts.json ranking, not invented scores.
# D02 distance 241.38m / battery 83.76% / link 93.47%.
# D03 distance 419.04m / battery 81.77% / link 91.34%.
# Bar widths are proportional to those exported values.
ffmpeg -y -framerate 24 -i "$FRAMES/frame_%04d.png" -i "$OUT/soundtrack.m4a" \
  -vf "scale=1920:1080:flags=lanczos,\
drawtext=fontfile=${FONT}:text='모의 실험 개념 영상 · 실제 비행 아님':fontsize=28:fontcolor=white:x=36:y=32:box=1:boxcolor=black@0.45:boxborderw=8,\
drawtext=fontfile=${FONT}:text='TEAM S':fontsize=78:fontcolor=white:x=(w-text_w)/2:y=78:shadowcolor=black@0.6:shadowx=2:shadowy=2:enable='between(t,0.4,7.6)',\
drawtext=fontfile=${FONT}:text='다중 드론 협력 수색·관제 시스템':fontsize=40:fontcolor=white:x=(w-text_w)/2:y=168:shadowcolor=black@0.6:shadowx=2:shadowy=2:enable='between(t,0.4,7.6)',\
drawbox=x=70:y=120:w=520:h=210:color=black@0.55:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='D02 선택':fontsize=32:fontcolor=0xF2B01A:x=90:y=136:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='거리':fontsize=24:fontcolor=white:x=90:y=184:enable='between(t,45,60)',\
drawbox=x=170:y=190:w=190:h=16:color=0xF2B01A:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='배터리':fontsize=24:fontcolor=white:x=90:y=224:enable='between(t,45,60)',\
drawbox=x=170:y=230:w=276:h=16:color=0xF2B01A:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='통신':fontsize=24:fontcolor=white:x=90:y=264:enable='between(t,45,60)',\
drawbox=x=170:y=270:w=308:h=16:color=0xF2B01A:t=fill:enable='between(t,45,60)',\
drawbox=x=70:y=350:w=520:h=210:color=black@0.55:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='D03':fontsize=32:fontcolor=0xC084FC:x=90:y=366:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='거리':fontsize=24:fontcolor=white:x=90:y=414:enable='between(t,45,60)',\
drawbox=x=170:y=420:w=330:h=16:color=0xC084FC:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='배터리':fontsize=24:fontcolor=white:x=90:y=454:enable='between(t,45,60)',\
drawbox=x=170:y=460:w=270:h=16:color=0xC084FC:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='통신':fontsize=24:fontcolor=white:x=90:y=494:enable='between(t,45,60)',\
drawbox=x=170:y=500:w=301:h=16:color=0xC084FC:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='재배정 없음':fontsize=34:fontcolor=white:x=120:y=70:box=1:boxcolor=black@0.55:boxborderw=10:enable='between(t,75,85)',\
drawtext=fontfile=${FONT}:expansion=none:text='촬영 81.5%  ·  미완료 31칸':fontsize=28:fontcolor=white:x=120:y=120:box=1:boxcolor=black@0.55:boxborderw=8:enable='between(t,75,85)',\
drawtext=fontfile=${FONT}:text='TEAM S':fontsize=34:fontcolor=white:x=w-420:y=70:box=1:boxcolor=black@0.55:boxborderw=10:enable='between(t,75,85)',\
drawtext=fontfile=${FONT}:expansion=none:text='촬영 100%  ·  미완료 0칸':fontsize=28:fontcolor=white:x=w-520:y=120:box=1:boxcolor=black@0.55:boxborderw=8:enable='between(t,75,85)',\
drawtext=fontfile=${FONT}:text='TEAM S':fontsize=68:fontcolor=white:x=(w-text_w)/2:y=70:shadowcolor=black@0.65:shadowx=2:shadowy=2:enable='between(t,85,90)',\
drawtext=fontfile=${FONT}:text='한 대가 멈춰도, 수색은 계속됩니다.':fontsize=40:fontcolor=white:x=(w-text_w)/2:y=150:shadowcolor=black@0.65:shadowx=2:shadowy=2:enable='between(t,85,90)',\
drawtext=fontfile=${FONT}:text='다중 드론 협력 수색·관제 시스템':fontsize=32:fontcolor=white:x=(w-text_w)/2:y=210:shadowcolor=black@0.65:shadowx=2:shadowy=2:enable='between(t,85,90)',\
subtitles=${VTT}:fontsdir=${ROOT}/fonts:force_style='FontName=Pretendard,FontSize=22,PrimaryColour=&H00FFFFFF&,OutlineColour=&H80000000&,BorderStyle=3,Outline=1,Shadow=0,MarginV=42'" \
  -c:v libx264 -preset veryfast -pix_fmt yuv420p -profile:v high -crf 20 -movflags +faststart \
  -c:a aac -b:a 160k -shortest "$OUT/teams-intro.mp4"

ffmpeg -y -i "$OUT/teams-intro.mp4" -vf scale=1280:720 -c:v libx264 -preset veryfast -pix_fmt yuv420p -profile:v high -crf 23 -movflags +faststart -c:a aac -b:a 128k "$OUT/teams-intro-720.mp4"
ffmpeg -y -ss 3 -i "$OUT/teams-intro.mp4" -frames:v 1 -q:v 3 "$OUT/teams-intro-poster.jpg"

cp "$OUT/teams-intro.mp4" "$PUBLIC/teams-intro.mp4"
cp "$OUT/teams-intro-720.mp4" "$PUBLIC/teams-intro-720.mp4"
cp "$OUT/teams-intro-poster.jpg" "$PUBLIC/teams-intro-poster.jpg"
cp "$VTT" "$PUBLIC/teams-intro.ko.vtt"

ffprobe -v error -show_entries format=duration,size -show_entries stream=codec_name,width,height,avg_frame_rate -of default=nw=1 "$OUT/teams-intro.mp4"
ls -lh "$OUT/teams-intro.mp4" "$OUT/teams-intro-720.mp4" "$OUT/teams-intro-poster.jpg"

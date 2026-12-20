#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
FRAMES="$ROOT/out/frames"
AUDIO=/tmp/teams-audio
FONT="$ROOT/fonts/Pretendard-Regular.otf"
OUT="$ROOT/out"
mkdir -p "$OUT" "$AUDIO"

ffmpeg -y -f lavfi -i "sine=frequency=92:sample_rate=48000:duration=90" \
  -f lavfi -i "sine=frequency=146:sample_rate=48000:duration=90" \
  -f lavfi -i "anoisesrc=color=pink:sample_rate=48000:duration=90:amplitude=0.012" \
  -filter_complex "[0]volume=0.035[a];[1]volume=0.02[b];[2]volume=0.28[c];[a][b][c]amix=inputs=3:normalize=0,alimiter=limit=0.8" \
  -c:a pcm_s16le "$AUDIO/bed.wav"

ffmpeg -y \
  -i "$AUDIO/bed.wav" \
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

# Scene 5 comparison bars use the exported simulation ranking.
# D02 distance 241m / battery 84% / link 93%. D03 distance 419m / battery 82% / link 91%.
ffmpeg -y -framerate 24 -i "$FRAMES/frame_%04d.png" -i "$OUT/soundtrack.m4a" \
  -vf "scale=1920:1080:flags=lanczos,\
drawtext=fontfile=${FONT}:text='모의 실험 개념 영상 · 실제 비행 아님':fontsize=28:fontcolor=white:x=36:y=32:box=1:boxcolor=black@0.45:boxborderw=8,\
drawtext=fontfile=${FONT}:text='TEAM S':fontsize=78:fontcolor=white:x=(w-text_w)/2:y=78:shadowcolor=black@0.6:shadowx=2:shadowy=2:enable='between(t,0.4,7.6)',\
drawtext=fontfile=${FONT}:text='다중 드론 협력 수색·관제 시스템':fontsize=40:fontcolor=white:x=(w-text_w)/2:y=168:shadowcolor=black@0.6:shadowx=2:shadowy=2:enable='between(t,0.4,7.6)',\
drawtext=fontfile=${FONT}:text='넓은 산은 드론 한 대로 모두 살피기 어렵습니다':fontsize=36:fontcolor=white:x=(w-text_w)/2:y=h-120:box=1:boxcolor=black@0.5:boxborderw=10:enable='between(t,8,13)',\
drawtext=fontfile=${FONT}:text='여러 대가 구역을 나누면 같은 지역을 더 고르게 확인할 수 있습니다':fontsize=34:fontcolor=white:x=(w-text_w)/2:y=h-120:box=1:boxcolor=black@0.5:boxborderw=10:enable='between(t,13,18)',\
drawtext=fontfile=${FONT}:text='세 대의 드론이 각자 맡은 구역을 촬영합니다':fontsize=36:fontcolor=white:x=(w-text_w)/2:y=h-120:box=1:boxcolor=black@0.5:boxborderw=10:enable='between(t,18,35)',\
drawtext=fontfile=${FONT}:text='통신이 끊긴 드론의 구역은 수색이 멈춥니다':fontsize=36:fontcolor=white:x=(w-text_w)/2:y=h-120:box=1:boxcolor=black@0.5:boxborderw=10:enable='between(t,35,45)',\
drawbox=x=70:y=120:w=520:h=210:color=black@0.55:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='D02':fontsize=32:fontcolor=0xF2B01A:x=90:y=136:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='거리':fontsize=24:fontcolor=white:x=90:y=184:enable='between(t,45,60)',\
drawbox=x=170:y=190:w=180:h=16:color=0xF2B01A:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='배터리':fontsize=24:fontcolor=white:x=90:y=224:enable='between(t,45,60)',\
drawbox=x=170:y=230:w=300:h=16:color=0xF2B01A:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='통신':fontsize=24:fontcolor=white:x=90:y=264:enable='between(t,45,60)',\
drawbox=x=170:y=270:w=330:h=16:color=0xF2B01A:t=fill:enable='between(t,45,60)',\
drawbox=x=70:y=350:w=520:h=210:color=black@0.55:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='D03':fontsize=32:fontcolor=0xC084FC:x=90:y=366:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='거리':fontsize=24:fontcolor=white:x=90:y=414:enable='between(t,45,60)',\
drawbox=x=170:y=420:w=320:h=16:color=0xC084FC:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='배터리':fontsize=24:fontcolor=white:x=90:y=454:enable='between(t,45,60)',\
drawbox=x=170:y=460:w=292:h=16:color=0xC084FC:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='통신':fontsize=24:fontcolor=white:x=90:y=494:enable='between(t,45,60)',\
drawbox=x=170:y=500:w=322:h=16:color=0xC084FC:t=fill:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='이번 모의 실험에서는 D02가 선택됩니다':fontsize=34:fontcolor=white:x=(w-text_w)/2:y=h-120:box=1:boxcolor=black@0.5:boxborderw=10:enable='between(t,45,60)',\
drawtext=fontfile=${FONT}:text='선택된 드론이 남은 구역으로 이동해 수색을 이어갑니다':fontsize=34:fontcolor=white:x=(w-text_w)/2:y=h-120:box=1:boxcolor=black@0.5:boxborderw=10:enable='between(t,60,75)',\
drawtext=fontfile=${FONT}:text='재배정 없음':fontsize=34:fontcolor=white:x=120:y=70:box=1:boxcolor=black@0.55:boxborderw=10:enable='between(t,75,85)',\
drawtext=fontfile=${FONT}:text='촬영 81.5%  ·  미완료 31칸':fontsize=28:fontcolor=white:x=120:y=120:box=1:boxcolor=black@0.55:boxborderw=8:enable='between(t,75,85)',\
drawtext=fontfile=${FONT}:text='TEAM S':fontsize=34:fontcolor=white:x=w-420:y=70:box=1:boxcolor=black@0.55:boxborderw=10:enable='between(t,75,85)',\
drawtext=fontfile=${FONT}:text='촬영 100%  ·  미완료 0칸':fontsize=28:fontcolor=white:x=w-520:y=120:box=1:boxcolor=black@0.55:boxborderw=8:enable='between(t,75,85)',\
drawtext=fontfile=${FONT}:text='TEAM S':fontsize=68:fontcolor=white:x=(w-text_w)/2:y=70:shadowcolor=black@0.65:shadowx=2:shadowy=2:enable='between(t,85,90)',\
drawtext=fontfile=${FONT}:text='한 대가 멈춰도, 수색은 계속됩니다.':fontsize=40:fontcolor=white:x=(w-text_w)/2:y=150:shadowcolor=black@0.65:shadowx=2:shadowy=2:enable='between(t,85,90)',\
drawtext=fontfile=${FONT}:text='다중 드론 협력 수색·관제 시스템':fontsize=32:fontcolor=white:x=(w-text_w)/2:y=210:shadowcolor=black@0.65:shadowx=2:shadowy=2:enable='between(t,85,90)'" \
  -c:v libx264 -pix_fmt yuv420p -profile:v high -crf 20 -movflags +faststart \
  -c:a aac -b:a 160k -shortest "$OUT/teams-intro.mp4"

ffmpeg -y -i "$OUT/teams-intro.mp4" -vf scale=1280:720 -c:v libx264 -pix_fmt yuv420p -crf 23 -movflags +faststart -c:a aac -b:a 128k "$OUT/teams-intro-720.mp4"
ffmpeg -y -ss 3 -i "$OUT/teams-intro.mp4" -frames:v 1 "$OUT/teams-intro-poster.jpg"

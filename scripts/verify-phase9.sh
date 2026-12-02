#!/bin/bash
# EARTH COMMONS: Phase 9 browser verification (re-runnable; step = $1)
set -u
cd /home/z/my-project

ensure_server() {
 if curl -s -o /dev/null --max-time 3 http://localhost:3000/api/health; then
 echo "SERVER: already up"
 else
 setsid nohup bun run dev > /dev/null 2>&1 < /dev/null &
 for i in $(seq 1 45); do
 sleep 1
 if curl -s -o /dev/null --max-time 3 http://localhost:3000/api/health; then break; fi
 done
 echo "SERVER: $(curl -s --max-time 10 http://localhost:3000/api/health | head -c 200)"
 fi
}

ensure_server

case "${1:-ui}" in
 ui)
 agent-browser open http://localhost:3000
 agent-browser wait --load networkidle
 agent-browser find text "Builder" click
 agent-browser wait 2000
 echo "--- SNAPSHOT (builder) ---"
 agent-browser snapshot -i -c | head -60
 echo "--- CLICK Sketch zone ---"
 agent-browser find text "Sketch zone" click
 agent-browser wait 800
 agent-browser eval "(() => { const cont = document.querySelector('.maplibregl-canvas-container') || document.querySelector('.maplibregl-canvas'); if (!cont) return 'NO CANVAS'; const r = cont.getBoundingClientRect(); const cx = r.left + r.width/2, cy = r.top + r.height/2; const pts = [[-80,-50],[30,-70],[70,40],[-40,60]]; let n = 0; for (const [dx,dy] of pts) { const o = {clientX: cx+dx, clientY: cy+dy, bubbles: true, button: 0, pointerId: 1, isPrimary: true, pointerType: 'mouse'}; cont.dispatchEvent(new PointerEvent('pointerdown', o)); cont.dispatchEvent(new PointerEvent('pointerup', o)); cont.dispatchEvent(new MouseEvent('click', o)); n++; } return 'dispatched ' + n + ' pointer clicks on ' + cont.className; })()"
 agent-browser wait 600
 echo "--- CLICK Finish ---"
 agent-browser find text "Finish" click
 agent-browser wait 1200
 echo "--- SNAPSHOT (after sketch) ---"
 agent-browser snapshot -c | grep -A2 -E 'Site assessment|Suitability|Settlement access|Compactness|Sketch zone|Re-sketch' | head -40
 agent-browser screenshot /tmp/render/phase9-sketch.png
 echo "screenshot saved"
 ;;
 auth)
 echo "--- signup via UI ---"
 agent-browser find text "Sign in" click
 agent-browser wait 800
 agent-browser snapshot -i -c | head -30
 ;;
 "$@")
 ;;
esac

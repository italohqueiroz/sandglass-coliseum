// The marks over a monster, copied line for line from the game (index.html, drawMonster) so the lab shows the same signal the player sees. In the game keep using the original.
// Only `top` is new: how high the body reaches, where the health bar sits.
const TAU = Math.PI * 2, INK = '#241426', clamp = (v, a, b) => v < a ? a : v > b ? b : v;
function star(ctx, x, y, k) { ctx.beginPath(); ctx.moveTo(x, y - k); ctx.quadraticCurveTo(x, y, x + k * 0.7, y); ctx.quadraticCurveTo(x, y, x, y + k); ctx.quadraticCurveTo(x, y, x - k * 0.7, y); ctx.quadraticCurveTo(x, y, x, y - k); ctx.fill(); }
export function drawMarks(ctx, m, { weak, safe, top, lag }) {
  const a = m.anim, r = m.r, cy = m.y - r, ringR = r * 1.5 + 12, topY = m.y - top, d = m.dir, hitK = clamp(m.flash / 0.12, 0, 1); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (hitK > 0.25) { ctx.fillStyle = '#fff'; star(ctx, m.x - (m.kx < 0 ? -1 : 1) * r * 0.7, cy - r * 0.1, r * (0.95 - hitK * 0.45)); }
  if (weak) {
    ctx.save(); ctx.translate(m.x, cy); ctx.rotate(a * 2.4); ctx.setLineDash([9, 7]); ctx.lineCap = 'butt'; ctx.lineWidth = safe ? 7 : 4.6; ctx.strokeStyle = INK;
    ctx.beginPath(); ctx.arc(0, 0, ringR + Math.sin(a * 7) * 2, 0, TAU); ctx.stroke(); ctx.lineWidth = safe ? 4.4 : 2.4; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.restore();
    const gx = m.x, gy = cy - ringR - 5 + Math.sin(a * 5) * 2.5; ctx.strokeStyle = INK; ctx.beginPath(); ctx.arc(gx, gy, 6.5, 0, TAU); ctx.fillStyle = '#14937f'; ctx.fill(); ctx.lineWidth = 5.4; ctx.stroke(); ctx.lineWidth = 2.6; ctx.strokeStyle = '#f5b93a'; ctx.stroke();
    ctx.lineWidth = 1.1; ctx.strokeStyle = '#c9fff2'; ctx.beginPath(); ctx.moveTo(gx - 4.6, gy); ctx.lineTo(gx + 4.6, gy); ctx.moveTo(gx, gy - 4.6); ctx.lineTo(gx, gy + 4.6); ctx.moveTo(gx - 3.2, gy - 3.2); ctx.lineTo(gx + 3.2, gy + 3.2); ctx.moveTo(gx + 3.2, gy - 3.2); ctx.lineTo(gx - 3.2, gy + 3.2); ctx.stroke();
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(gx, gy, 6.9, -2.2, -0.9); ctx.stroke();
  }
  if (m.daze > 0) for (let i = 0; i < 3; i++) { const sa = a * 6 + i * 2.094, back = Math.sin(sa) < 0; ctx.fillStyle = back ? '#c9822a' : '#ffe9a8'; star(ctx, m.x + d * r * 0.5 + Math.cos(sa) * r * 0.95, topY + 6 + Math.sin(sa) * 4, back ? 3.4 : 5); }
  if (m.hp < m.maxHp) {
    const bw = Math.max(34, r * 2.1), bh = 5, bx = m.x - bw / 2, by = weak ? Math.max(topY - 11, cy - ringR + 10) : topY - 11, q = clamp(m.hp / m.maxHp, 0, 1), tx = bx + bw * 0.4; ctx.fillStyle = INK; ctx.beginPath(); ctx.roundRect(bx - 3.5, by - 3.5, bw + 7, bh + 7, 6); ctx.fill();
    ctx.fillStyle = '#c9822a'; ctx.beginPath(); ctx.roundRect(bx - 2, by - 2, bw + 4, bh + 4, 4.5); ctx.fill(); ctx.fillStyle = '#ffe9a8'; ctx.fillRect(bx + 1.5, by - 2, bw - 3, 1); ctx.fillStyle = '#2b1a33'; ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 2.5); ctx.fill();
    if (lag > q + 0.005) { ctx.fillStyle = '#fff4dc'; ctx.beginPath(); ctx.roundRect(bx, by, bw * lag, bh, 2.5); ctx.fill(); }
    if (q > 0) { ctx.fillStyle = weak ? '#14937f' : '#b3261e'; ctx.beginPath(); ctx.roundRect(bx, by, Math.max(3, bw * q), bh, 2.5); ctx.fill(); ctx.fillStyle = weak ? '#2fd0b8' : '#ff5a3c'; ctx.beginPath(); ctx.roundRect(bx, by, Math.max(3, bw * q), bh - 1.6, 2.5); ctx.fill(); }
    ctx.fillStyle = INK; ctx.fillRect(tx - 1.6, by - 2, 3.2, bh + 4); ctx.fillStyle = '#ffe9a8'; ctx.fillRect(tx - 0.6, by - 2, 1.2, bh + 4); ctx.beginPath(); ctx.moveTo(tx - 3.6, by - 6.5); ctx.lineTo(tx + 3.6, by - 6.5); ctx.lineTo(tx, by - 1.5); ctx.closePath(); ctx.fillStyle = '#f5b93a'; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = INK; ctx.stroke();
  }
}
// the teal halo the game lays behind a body that can be snared
export function drawHalo(ctx, m) { const cy = m.y - m.r, ringR = m.r * 1.5 + 12; ctx.fillStyle = 'rgba(47,208,184,.13)'; ctx.beginPath(); ctx.arc(m.x, cy, ringR, 0, TAU); ctx.fill(); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(47,208,184,.42)'; ctx.beginPath(); ctx.arc(m.x, cy, ringR + 3 + Math.sin(m.anim * 7) * 2, 0, TAU); ctx.stroke(); }

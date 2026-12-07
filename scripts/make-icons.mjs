// ホーム画面のアイコンを作る（砂の上に、緑と、双葉の芽）。node scripts/make-icons.mjs で public/icons/ に書き出す
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const draw = size => `
const c=document.createElement('canvas');c.width=c.height=${size};document.body.appendChild(c);
const x=c.getContext('2d'),S=${size}/512;x.scale(S,S);
const ell=(cx,cy,rx,ry,col,r=0)=>{x.fillStyle=col;x.beginPath();x.ellipse(cx,cy,rx,ry,r,0,Math.PI*2);x.fill()};
// 砂
let g=x.createRadialGradient(256,230,40,256,256,380);g.addColorStop(0,'#f8ecd6');g.addColorStop(1,'#e8cfa2');x.fillStyle=g;x.fillRect(0,0,512,512);
// 風紋
x.strokeStyle='rgba(180,140,95,.18)';x.lineWidth=5;x.lineCap='round';
for(const [y,a] of [[92,10],[150,8],[430,9],[478,7]]){x.beginPath();for(let i=0;i<=512;i+=16){const yy=y+Math.sin(i*.018+y)*a;i?x.lineTo(i,yy):x.moveTo(i,yy)}x.stroke()}
// 緑
g=x.createRadialGradient(256,330,20,256,330,190);g.addColorStop(0,'rgba(140,190,110,.95)');g.addColorStop(.6,'rgba(150,195,115,.75)');g.addColorStop(1,'rgba(160,200,120,0)');
x.fillStyle=g;x.beginPath();x.ellipse(256,330,210,150,0,0,Math.PI*2);x.fill();
// 土
ell(256,352,92,30,'#d8b07c');ell(256,346,78,23,'#e2bf8c');ell(256,346,52,15,'rgba(120,82,48,.25)');
// 芽
g=x.createRadialGradient(256,240,0,256,240,120);g.addColorStop(0,'rgba(255,248,215,.75)');g.addColorStop(1,'rgba(255,248,215,0)');x.fillStyle=g;x.beginPath();x.arc(256,240,120,0,Math.PI*2);x.fill();
x.strokeStyle='#6f9a5e';x.lineWidth=13;x.beginPath();x.moveTo(256,350);x.quadraticCurveTo(244,280,258,212);x.stroke();
for(const s of [-1,1]){x.save();x.translate(258,214);x.rotate(s*.62);ell(0,-40,25,44,'#86b874');ell(-5,-48,8,25,'rgba(210,240,180,.55)');
 x.strokeStyle='rgba(95,140,80,.5)';x.lineWidth=3;x.beginPath();x.moveTo(0,-4);x.lineTo(0,-72);x.stroke();x.restore()}
`;
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size] of [['apple-touch-icon.png', 180], ['icon-192.png', 192], ['icon-512.png', 512]]) {
  await page.setContent('<body style="margin:0"></body>');
  await page.evaluate(draw(size));
  const data = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png').split(',')[1]);
  writeFileSync(`public/icons/${name}`, Buffer.from(data, 'base64'));
  console.log('wrote', name);
}
await browser.close();

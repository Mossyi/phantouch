import type {MatchProfile} from '../../core/match/matchProfiles';
import {getMatchAffinityStage,type MatchRoom} from '../../core/match/matchRooms';
import {matchExportSafeName} from '../../core/match/matchPresentation';
import {MAX_MATCH_STRIP_MESSAGES,MAX_MATCH_STRIP_PIXELS,wrapMatchStripText,type MatchStripLine} from '../../core/match/matchStrip';
import {exportBinaryFileWithResult} from '../../core/ui/exportFile';
import {extractMatchAvatarDataUrl} from './MatchAvatar';

const colors={
 default:['#ffedf0','#fdf5f2','#44223a'],rose:['#ffeef3','#facbda','#44172b'],
 midnight:['#23344f','#325071','#f5f8ff'],caramel:['#fff2df','#f3d5ab','#462814'],mist:['#edf5f2','#cce9de','#15352a'],
} as const;
const W=720;
export async function exportMatchConversationStrip(profile:MatchProfile,room:MatchRoom,messages:readonly MatchStripLine[],globalUserName:string){
 if(!messages.length)throw new Error('没有可生成长图的消息。');
 const canvas=document.createElement('canvas');canvas.width=W;
 try{
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 不可用。');
  const [ai,user,ink]=colors[room.settings?.bubbleTheme??'default']??colors.default;
  ctx.font='25px sans-serif';
  const rows=messages.slice(0,MAX_MATCH_STRIP_MESSAGES).map(m=>({m,lines:wrapMatchStripText(m.text,467,line=>ctx.measureText(line).width)}));
  canvas.height=228+rows.reduce((sum,r)=>sum+64+r.lines.length*32,0);
  if(canvas.width*canvas.height>MAX_MATCH_STRIP_PIXELS)throw new Error('长图尺寸超限，请减少消息数量。');
  const dark=room.settings?.bubbleTheme==='midnight';
  ctx.fillStyle=dark?'#122030':'#fff9f7';ctx.fillRect(0,0,W,canvas.height);
  const name=room.settings?.remarkName||profile.name,you=room.settings?.userCallName||globalUserName||'你';
  const avatar=await extractMatchAvatarDataUrl(profile,192).catch(()=>undefined),img=new Image();
  if(avatar)await new Promise<void>(resolve=>{img.onload=img.onerror=()=>resolve();img.src=avatar;});
  ctx.save();ctx.beginPath();ctx.arc(79,86,44,0,2*Math.PI);ctx.clip();
  ctx.fillStyle='#9c6682';ctx.fillRect(35,42,88,88);
  if(img.naturalWidth)ctx.drawImage(img,35,42,88,88);
  else{ctx.fillStyle='#fff';ctx.font='34px sans-serif';ctx.fillText(Array.from(name)[0]??'AI',62,98);}
  ctx.restore();ctx.fillStyle=dark?'#dcefff':'#5e2a4a';
  ctx.font='bold 40px sans-serif';ctx.fillText(name,144,81,515);
  ctx.font='22px sans-serif';ctx.fillText('对话长图 · '+getMatchAffinityStage(room.affinity).label,144,117,510);
  let y=162;
  for(const {m,lines} of rows){
   const self=m.role==='user',x=self?172:36,h=lines.length*32+30;
   ctx.fillStyle=dark?'#dcefff':'#68384e';ctx.font='19px sans-serif';ctx.fillText(self?you:name,x,y+16,460);
   ctx.fillStyle=self?user:ai;ctx.beginPath();
   const roundRect=ctx.roundRect;
   if(typeof roundRect==='function')roundRect.call(ctx,x,y+24,512,h,16);else ctx.rect(x,y+24,512,h);
   ctx.fill();
   ctx.fillStyle=ink;ctx.font='25px sans-serif';
   lines.forEach((line,i)=>ctx.fillText(line,x+20,y+24+35+i*32,467));
   y+=64+lines.length*32;
  }
  ctx.fillStyle=dark?'#dcefff':'#6b3955';ctx.font='18px sans-serif';ctx.textAlign='center';
  ctx.fillText('幻触 · 聊天片段',W/2,canvas.height-29);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(data=>data?resolve(data):reject(new Error('长图未能生成。')),'image/png'));
  return await exportBinaryFileWithResult('匹配长图_'+matchExportSafeName(name)+'_'+Date.now()+'.png',blob);
 }finally{canvas.width=1;}
}

import {buildTavernQuoteCardSvg} from '../../core/tavern/tavernQuoteCard';
import {exportBinaryFile,exportTextFileWithResult} from '../../core/ui/exportFile';
import {exportTavernChatAsHtml} from '../../core/tavern/tavernHtmlExporter';
import {getMatchAffinityStage,getMatchInteractionStats,MATCH_MILESTONE_NAMES} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {extractMatchAvatarDataUrl} from './MatchAvatar';
import type { MatchRoom } from '../../core/match/matchRooms';

export async function exportMatchPoster(name:string,text:string) {
  if(!text.trim())throw new Error("消息没有可用文字");
  const url=URL.createObjectURL(new Blob([buildTavernQuoteCardSvg({charName:name,quote:text})],{type:'image/svg+xml;charset=utf-8'}));
  let canvas:HTMLCanvasElement|undefined;
  try {
    const image=new Image();
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(new Error('海报无法渲染'));image.src=url;});
    canvas=document.createElement('canvas');
    canvas.width=image.naturalWidth; canvas.height=image.naturalHeight;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('Canvas 不可用');
    ctx.drawImage(image,0,0);
    const png=await new Promise<Blob>((resolve,reject)=>canvas!.toBlob(b=>b?resolve(b):reject(new Error('海报生成失败')),'image/png'));
    await exportBinaryFile('match-quote-'+Date.now()+'.png',png);
  } finally {URL.revokeObjectURL(url);if(canvas)canvas.width=1;}
}
export function exportMatchBook(name:string,room:MatchRoom,globalName = '') {
  const html=exportTavernChatAsHtml({title:'与 '+name+' 的故事',charName:name,userName:room.settings?.userCallName||globalName||'你',messages:room.messages.map(m=>({...m,content:m.content|| (m.imageKind?'[图片]':'')}))});
  return exportTextFileWithResult('match-story-'+Date.now()+'.html',html);
}


export async function exportMatchBondCard(profile:MatchProfile,room:MatchRoom,globalName:string) {
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=1280;
 try{
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 不可用');
  const g=ctx.createLinearGradient(0,0,960,1280);g.addColorStop(0,'#422239');g.addColorStop(1,'#171b37');ctx.fillStyle=g;ctx.fillRect(0,0,960,1280);
  ctx.strokeStyle='#f1c7d5';ctx.lineWidth=4;ctx.strokeRect(42,42,876,1196);ctx.textAlign='center';ctx.fillStyle='#fff1f6';
  ctx.font='bold 56px sans-serif';ctx.fillText('羁绊纪念卡',480,148,840);
  const avatar=await extractMatchAvatarDataUrl(profile).catch(()=>undefined);
  if(avatar){
    const img=new Image();await new Promise<void>(resolve=>{img.onload=()=>resolve();img.onerror=()=>resolve();img.src=avatar;});
    if(img.naturalWidth){ctx.save();ctx.beginPath();ctx.arc(480,285,90,0,2*Math.PI);ctx.clip();ctx.drawImage(img,390,195,180,180);ctx.restore();}
  }
  const name=room.settings?.remarkName||profile.name, you=room.settings?.userCallName||globalName||'你';
  const stats=getMatchInteractionStats(room);
  ctx.font='bold 42px sans-serif';ctx.fillText(you+' × '+name,480,454,820);
  ctx.font='30px sans-serif';ctx.fillText(getMatchAffinityStage(room.affinity).label+'  ·  '+stats.messages+' 条互动  ·  '+stats.callCount+' 次连麦',480,525,820);
  ctx.fillStyle='#f9d6e1';ctx.font='26px sans-serif';
  const badges=room.milestones?.map(m=>MATCH_MILESTONE_NAMES[m.kind])??[];
  for(let i=0;i<Math.min(9,badges.length);i+=3)ctx.fillText(badges.slice(i,i+3).join('  ·  '),480,610+i*17,810);
  const content=[...room.messages].reverse().find(m=>m.starred&&m.content.trim())?.content??[...room.messages].reverse().find(m=>m.role==='assistant'&&!m.imageKind&&!m.callMeta)?.content??'每一条消息，都是相遇的纪念。';
  const chars=Array.from(content.trim().replace(/\s+/g,' ')).slice(0,100);
  ctx.fillStyle='#fff4f7';ctx.font='34px sans-serif';
  for(let i=0;i<chars.length;i+=19)ctx.fillText(chars.slice(i,i+19).join(''),480,855+Math.floor(i/19)*53,800);
  const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('纪念卡无法生成')),'image/png'));
  await exportBinaryFile('match-bond.png',png);
 }finally{canvas.width=1;}
}

import {wrapMatchStripText} from '../../core/match/matchStrip';
import {buildMatchBookHtml} from '../../core/match/matchBook';
import {matchExportSafeName} from '../../core/match/matchPresentation';
export {matchExportSafeName};
import type {MatchLetter} from '../../core/match/matchLetters';
import type {MatchGroupRoom} from '../../core/match/matchGroupRooms';
import {buildTavernQuoteCardSvg} from '../../core/tavern/tavernQuoteCard';
import {exportBinaryFile,exportBinaryFileWithResult,exportTextFileWithResult} from '../../core/ui/exportFile';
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
export function exportMatchBook(name:string,room:MatchRoom,globalName=''){
  return exportTextFileWithResult('match-story-'+Date.now()+'.html',buildMatchBookHtml(name,room,globalName));
}


export async function exportMatchBondCard(profile:MatchProfile,room:MatchRoom,globalName:string) {
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=1280;
 try{
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 不可用');
  const g=ctx.createLinearGradient(0,0,960,1280);g.addColorStop(0,'#422239');g.addColorStop(1,'#171b37');ctx.fillStyle=g;ctx.fillRect(0,0,960,1280);
  ctx.strokeStyle='#f1c7d5';ctx.lineWidth=4;ctx.strokeRect(42,42,876,1196);ctx.textAlign='center';ctx.fillStyle='#fff1f6';
  ctx.font='bold 56px sans-serif';ctx.fillText('羁绊纪念卡',480,148,840);
  const avatar=await extractMatchAvatarDataUrl(profile).catch(()=>undefined);
  const img=new Image();
  if(avatar)await new Promise<void>(resolve=>{img.onload=()=>resolve();img.onerror=()=>resolve();img.src=avatar;});
  const name=room.settings?.remarkName||profile.name, you=room.settings?.userCallName||globalName||'你';
  ctx.save();ctx.beginPath();ctx.arc(480,285,90,0,2*Math.PI);ctx.clip();
  if(img.naturalWidth)ctx.drawImage(img,390,195,180,180);
  else{
    ctx.fillStyle=profile.color;ctx.fillRect(390,195,180,180);
    ctx.fillStyle='#fff';ctx.font='bold 58px sans-serif';ctx.fillText(Array.from(name)[0]??'AI',480,306);
  }
  ctx.restore();
  const stats=getMatchInteractionStats(room);
  ctx.font='bold 42px sans-serif';ctx.fillText(you+' × '+name,480,454,820);
  ctx.font='30px sans-serif';ctx.fillText(getMatchAffinityStage(room.affinity).label+'  ·  '+stats.messages+' 条互动  ·  '+stats.callCount+' 次连麦',480,525,820);
  ctx.fillStyle='#f9d6e1';ctx.font='26px sans-serif';
  const badges=room.milestones?.map(m=>MATCH_MILESTONE_NAMES[m.kind])??[];
  for(let i=0;i<Math.min(9,badges.length);i+=3)ctx.fillText(badges.slice(i,i+3).join('  ·  '),480,610+i*17,810);
  if(badges.length>9)ctx.fillText('等共 '+badges.length+' 项里程碑',480,760,810);
  const content=[...room.messages].reverse().find(m=>m.starred&&m.content.trim())?.content??[...room.messages].reverse().find(m=>m.role==='assistant'&&!m.imageKind&&!m.callMeta)?.content??'每一条消息，都是相遇的纪念。';
  const chars=Array.from(content.trim().replace(/\s+/g,' ')).slice(0,100);
  ctx.fillStyle='#fff4f7';ctx.font='34px sans-serif';
  for(let i=0;i<chars.length;i+=19)ctx.fillText(chars.slice(i,i+19).join(''),480,855+Math.floor(i/19)*53,800);
  const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('纪念卡无法生成')),'image/png'));
  await exportBinaryFile('羁绊纪念卡_'+matchExportSafeName(profile.name)+'_'+Date.now()+'.png',png);
 }finally{canvas.width=1;}
}





export function exportMatchGroupScript(room:MatchGroupRoom,profiles:readonly MatchProfile[],username:string,format:'txt'|'html') {
 const names=new Map(profiles.map(p=>[p.id,p.name]));
 const user=username||'你';
 const messages=room.messages.map(m=>({...m,speakerName:m.role==='user'?user:names.get(m.speakerId??'')??'已移除角色'}));
 const output=format==='html'?exportTavernChatAsHtml({title:room.name+' · 群聊剧本',charName:'三人小群',userName:user,messages,
  ...(messages[0]&&room.scene?{chapters:{[messages[0].id]:room.scene}}:{})}):
   [room.name,room.scene,...messages.map(m=>m.speakerName+'：'+m.content)].filter(Boolean).join('\n\n');
 return exportTextFileWithResult('群聊剧本_'+matchExportSafeName(room.name)+'.'+format,output);
}
export async function exportMatchLetterPoster(name:string,letter:MatchLetter,vertical=false) {
 const canvas=document.createElement('canvas');canvas.width=1200;canvas.height=1660;
 try{
  const context=canvas.getContext('2d');if(!context)throw new Error('无法生成信纸。');
  const ctx=context;
  const g=ctx.createLinearGradient(0,0,1200,1660);g.addColorStop(0,'#fffbeb');g.addColorStop(1,'#f6e3d1');ctx.fillStyle=g;ctx.fillRect(0,0,1200,1660);
  ctx.fillStyle='rgba(126,63,49,.08)';for(let y=50;y<1620;y+=13)for(let x=50;x<1150;x+=17)ctx.fillRect(x+(y%7),y,1.6,1.5);
  ctx.strokeStyle='#aa7469';ctx.lineWidth=3;ctx.strokeRect(38,40,1124,1580);ctx.lineWidth=1;ctx.strokeRect(54,56,1092,1548);
  ctx.fillStyle='#452823';ctx.textAlign='center';ctx.font='bold 56px serif';ctx.fillText(letter.title,600,155,1000);
  ctx.font='28px serif';
  const paragraphs=letter.body.trim().split(/\n+/).map(s=>s.trim()).filter(Boolean);
  const characters=Array.from(paragraphs.join('　'));
  if(vertical){
    const rows=Math.min(42,Math.max(18,Math.ceil(Math.sqrt(characters.length*1.35))));
    const cols=Math.max(1,Math.ceil(characters.length/rows));
    const stepX=Math.min(42,965/cols),stepY=Math.min(42,1200/rows);
    ctx.font=Math.floor(Math.min(stepX,stepY)*.83)+'px serif';
    characters.forEach((char,i)=>ctx.fillText(char,1087-Math.floor(i/rows)*stepX,245+(i%rows)*stepY));
  }else{
    ctx.textAlign='left';
    function wrap(size:number) {
      ctx.font=size+'px serif';
      const out:string[]=[];
      for(const paragraph of paragraphs.length>45?[paragraphs.join('　')]:paragraphs){
        let line='';
        for(const ch of paragraph){if(line&&ctx.measureText(line+ch).width>970){out.push(line);line='';}line+=ch;}
        if(line)out.push(line);
      }
      return out;
    }
    let size=29,lines=wrap(size);
    while(lines.length*size*1.28>1210&&size>13)lines=wrap(--size);
    lines.forEach((line,i)=>ctx.fillText(line,112,244+i*size*1.28,980));
  }
  ctx.textAlign='right';ctx.font='bold 36px serif';ctx.fillText('—— '+letter.sign,1080,1522,970);
  const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('信纸无法导出')),'image/png'));
  await exportBinaryFile('手写信_'+matchExportSafeName(name)+'_'+Date.now()+'.png',png);
 }finally{canvas.width=1;}
}


export async function exportMatchRecapPoster(profile:MatchProfile,room:MatchRoom){
 if(!room.recap)throw new Error('请先生成关系回顾。');
 const {title,summary}=room.recap;
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=1320;
 try{
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 不可用。');
  const bg=ctx.createLinearGradient(0,0,960,1320);bg.addColorStop(0,'#fff3e7');bg.addColorStop(1,'#f5d7db');
  ctx.fillStyle=bg;ctx.fillRect(0,0,960,1320);ctx.strokeStyle='#8c5267';ctx.lineWidth=3;ctx.strokeRect(44,44,872,1232);
  const name=room.settings?.remarkName||profile.name;
  ctx.fillStyle='#602c46';ctx.font='bold 33px serif';ctx.textAlign='center';
  ctx.fillText('关系演进 · '+getMatchAffinityStage(room.affinity).label,480,110,810);
  const avatar=await extractMatchAvatarDataUrl(profile).catch(()=>undefined);
  const img=new Image();
  if(avatar)await new Promise<void>(resolve=>{img.onload=img.onerror=()=>resolve();img.src=avatar;});
  ctx.save();ctx.beginPath();ctx.arc(480,227,68,0,2*Math.PI);ctx.clip();
  ctx.fillStyle='#b78598';ctx.fillRect(412,159,136,136);
  if(img.naturalWidth)ctx.drawImage(img,412,159,136,136);
  else{ctx.fillStyle='white';ctx.font='bold 44px serif';ctx.fillText(Array.from(name)[0]??'AI',480,243);}
  ctx.restore();
  ctx.fillStyle='#4c283d';ctx.font='bold 46px serif';ctx.fillText(title,480,372,800);
  ctx.textAlign='left';ctx.font='31px serif';
  const startY=452,step=49,bottom=1140-38;
  const lines=wrapMatchStripText(summary,740,line=>ctx.measureText(line).width,Math.floor((bottom-startY)/step)+1);
  lines.forEach((line,i)=>ctx.fillText(line,110,startY+i*step,740));
  const stats=getMatchInteractionStats(room);
  ctx.strokeStyle='#ae8093';ctx.beginPath();ctx.moveTo(120,1140);ctx.lineTo(840,1140);ctx.stroke();
  ctx.textAlign='center';ctx.fillStyle='#653f54';ctx.font='27px sans-serif';
  ctx.fillText(name+' · '+stats.messages+' 条消息 · '+stats.callCount+' 次连麦 · '+(room.promises?.filter(p=>p.done).length??0)+' 个兑现的约定',480,1201,800);
  const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('海报无法生成。')),'image/png'));
  await exportBinaryFile('关系回顾_'+matchExportSafeName(name)+'_'+Date.now()+'.png',png);
 }finally{canvas.width=1;}
}


export async function exportMatchGroupPoster(room:MatchGroupRoom,profiles:readonly MatchProfile[],userCallName:string){
 const canvas=document.createElement('canvas');canvas.width=960;canvas.height=1250;
 try{
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Canvas 不可用。');
  const bg=ctx.createLinearGradient(0,0,960,1250);bg.addColorStop(0,'#fff1e8');bg.addColorStop(1,'#e8e4fa');
  ctx.fillStyle=bg;ctx.fillRect(0,0,960,1250);ctx.strokeStyle='#80618b';ctx.lineWidth=3;ctx.strokeRect(40,40,880,1170);
  const members=room.memberIds.map(id=>profiles.find(p=>p.id===id)),names=new Map(profiles.map(p=>[p.id,p.name]));
  ctx.textAlign='center';ctx.fillStyle='#5d3a61';ctx.font='bold 46px serif';ctx.fillText(room.name,480,140,810);
  await Promise.all(members.map(async(p,i)=>{
    const x=320+i*320,name=p?.name??'已移除角色',data=p?await extractMatchAvatarDataUrl(p).catch(()=>undefined):undefined;
    const img=new Image();if(data)await new Promise<void>(done=>{img.onload=img.onerror=()=>done();img.src=data;});
    ctx.save();ctx.beginPath();ctx.arc(x,275,65,0,2*Math.PI);ctx.clip();ctx.fillStyle='#855a84';ctx.fillRect(x-65,210,130,130);
    if(img.naturalWidth)ctx.drawImage(img,x-65,210,130,130);
    else{ctx.fillStyle='#fff';ctx.font='bold 42px serif';ctx.fillText(Array.from(name)[0]??'AI',x,290);}
    ctx.restore();ctx.fillStyle='#5d3a61';ctx.font='30px sans-serif';ctx.fillText(name,x,389,280);
  }));
  ctx.font='30px serif';ctx.fillText((userCallName||'你')+' 与两位 AI 的小群',480,458,780);
  ctx.font='24px sans-serif';ctx.fillText('场景 · '+Array.from(room.scene||'轻松聊聊').slice(0,40).join('')+'　｜　互动 '+room.messages.length+' 条',480,510,790);
  ctx.textAlign='left';let y=610;
  for(const m of room.messages.filter(m=>m.content.trim()).slice(-3)){
    const who=m.role==='user'?(userCallName||'你'):(names.get(m.speakerId??'')??'AI');
    ctx.fillStyle='#77405f';ctx.font='bold 27px serif';ctx.fillText(who,110,y,710);
    ctx.fillStyle='#4b384f';ctx.font='29px serif';
    const line=Array.from(m.content.trim().replace(/\s+/g,' ')),body=line.slice(0,66).join('')+(line.length>66?'…':'');
    let part='',h=y+42;
    for(const ch of body){if(ctx.measureText(part+ch).width>742){ctx.fillText(part,110,h);part='';h+=39;}part+=ch;}
    if(part)ctx.fillText(part,110,h);
    y+=190;
  }
  const png=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(new Error('纪念海报无法生成。')),'image/png'));
  return await exportBinaryFileWithResult('三人纪念_'+matchExportSafeName(room.name)+'_'+Date.now()+'.png',png);
 }finally{canvas.width=1;}
}

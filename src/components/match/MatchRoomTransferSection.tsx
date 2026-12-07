import React,{useRef,useState} from 'react';
import type {MatchRoom} from '../../core/match/matchRooms';
import type {MatchProfile} from '../../core/match/matchProfiles';
import {MAX_MATCH_ROOM_FILE_BYTES,matchRoomExportFileName,parseMatchRoomTransfer,serializeMatchRoom} from '../../core/match/matchRoomTransfer';
import {exportTextFileWithResult} from '../../core/ui/exportFile';

export function MatchRoomTransferSection({profile,room,onImport,busy}:{profile:MatchProfile;room:MatchRoom;onImport(room:MatchRoom,original:MatchRoom):Promise<void>;busy:boolean}){
 const pick=useRef<HTMLInputElement>(null),lock=useRef(false),[working,setWorking]=useState(false),[notice,setNotice]=useState('');
 const run=async(fn:()=>Promise<void>)=>{
  if(lock.current||busy)return;
  lock.current=true;setWorking(true);setNotice('');
  try{await fn();}catch(e){setNotice(e instanceof Error?e.message:'未能处理单房存档。');}
  finally{lock.current=false;setWorking(false);}
 };
 return <section className="match-round2-feature"><h3>单房存档</h3>
 <p>上限 2 MB；不包含图片、壁纸、私人心声或硬件授权。导入仅影响当前角色。</p>
 <button type="button" className="match-btn-ghost" disabled={working||busy} onClick={()=>void run(async()=>{
  const result=await exportTextFileWithResult(matchRoomExportFileName(profile.name),serializeMatchRoom(profile,room));
  if(result!=='cancelled')setNotice(result==='shared'?'单房存档已分享。':'已开始下载存档。');
 })}>导出本房存档 JSON</button>
 <button type="button" className="match-btn-ghost" disabled={working||busy} onClick={()=>pick.current?.click()}>导入单房存档 JSON</button>
 <input type="file" ref={pick} hidden accept=".json,application/json" onChange={e=>{
  const file=e.currentTarget.files?.[0];e.currentTarget.value='';if(!file)return;
  void run(async()=>{
   if(file.size>MAX_MATCH_ROOM_FILE_BYTES)throw new Error('房间 JSON 不能超过 2 MB。');
   const data=parseMatchRoomTransfer(await file.text(),profile);
   if(!window.confirm('导入会替换当前房间内容。继续？'))return;
   await onImport(data,room);setNotice('单房存档已导入。');
  });
 }}/>
 {notice&&<p role="status">{notice}</p>}</section>;
}

import {exportTavernChatAsHtml} from '../tavern/tavernHtmlExporter';
import {matchBookmarkChapters} from './matchBookmarks';
import type {MatchRoom} from './matchRooms';

export function buildMatchBookHtml(name:string,room:MatchRoom,globalName = '') {
  return exportTavernChatAsHtml({chapters:matchBookmarkChapters(room.messages),title:'与 '+name+' 的故事',charName:name,userName:room.settings?.userCallName||globalName||'你',messages:room.messages.map(m=>({id:m.id,role:m.role,timestamp:m.timestamp,content:m.content|| (m.bookmarkOnly?'[原图片未收录]':m.imageKind?'[图片]':'')}))});
}

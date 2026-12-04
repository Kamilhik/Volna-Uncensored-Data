import {readFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const read=async name=>JSON.parse(await readFile(name));
const save=(name,value)=>writeFile(name,JSON.stringify(value,null,2)+'\n');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const catalog=await read('catalog.json'),audio=await read('audio-index.json'),list=await read('list_v2.json'),face=await read('face-index.json'),manifest=await read('manifest.json');
const base='https://raw.githubusercontent.com/Kamilhik/Volna-Uncensored-Data/main/tracks/';
const missing=catalog.tracks.filter(t=>/^FACE(?:,|$)/i.test(t.artists||'')&&!t.url.startsWith(base));
for(const track of missing){
 if(!/^https:\/\/raw\.githubusercontent\.com\/fcensor-data\/FkCensorData_\d+\/(?:refs\/heads\/)?main\/tracks\/\d+$/.test(track.url))throw Error('Unexpected public audio source');
 const response=await fetch(track.url,{signal:AbortSignal.timeout(60000)});if(!response.ok)throw Error('Audio HTTP '+response.status);
 const bytes=Buffer.from(await response.arrayBuffer());if(bytes.length<10000||bytes.length>24000000)throw Error('Unexpected audio size');
 const file='tracks/'+track.id;await writeFile(file,bytes);
 const probe=JSON.parse(execFileSync(process.env.FFPROBE||'ffprobe',['-v','error','-show_entries','format=duration:stream=codec_name,codec_type','-of','json',file],{encoding:'utf8',windowsHide:true}));
 if(!probe.streams.some(s=>s.codec_type==='audio'&&s.codec_name==='mp3')||!(Number(probe.format.duration)>0))throw Error('Expected playable MP3');
 const source={...track.source,url:track.url,kind:'public-upstream-catalogue-copy',audioSha256:sha(bytes)};
 track.url=base+track.id;track.codec='mp3';track.source=source;
 audio.tracks.push({id:track.id,bytes:bytes.length,sha256:sha(bytes),codec:'mp3',source});
 for(const item of face.tracks)if(item.id===track.id)Object.assign(item,track);
 for(const s of list.sources)for(const store of s.tracksStorages||[])if(store.tracks?.[track.id])store.tracks[track.id]={...store.tracks[track.id],url:track.url};
 console.log('Verified own GitHub audio: '+track.id+' ('+Math.round(Number(probe.format.duration))+' s)');
}
if(!missing.length){console.log('All FACE audio is already hosted in this repository');process.exit(0);}
catalog.updatedAt=new Date().toISOString();face.checkedAt=catalog.updatedAt;
await save('catalog.json',catalog);await save('audio-index.json',audio);await save('list_v2.json',list);await save('face-index.json',face);
manifest.revision=catalog.updatedAt;manifest.hostedAudio=audio.tracks.length;manifest.catalogSha256=sha(await readFile('catalog.json'));manifest.fckcensorSha256=sha(await readFile('list_v2.json'));await save('manifest.json',manifest);
console.log('Hosted audio: '+audio.tracks.length+'; FACE: '+face.total);

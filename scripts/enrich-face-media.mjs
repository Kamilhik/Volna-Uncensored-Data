import{readFile,writeFile,mkdir}from'node:fs/promises';
import{createHash}from'node:crypto';
import path from'node:path';
const root=path.resolve(import.meta.dirname,'..');
const input=JSON.parse(await readFile(process.argv[2]||path.join(root,'metadata/face-soundcloud.json')));
const planPath=process.argv[3];
const plan=planPath?JSON.parse(await readFile(planPath)):[];
const apple=process.argv[4]?JSON.parse(await readFile(process.argv[4])):{results:[]};
const catalogue=JSON.parse(await readFile(path.join(root,'catalog.json'))),list=JSON.parse(await readFile(path.join(root,'list_v2.json')));
const records=new Map(catalogue.tracks.map(track=>[track.id,track])),plans=new Map(plan.map(track=>[track.id,track]));
const norm=value=>String(value??'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/ё/g,'е').replace(/^face(?:\s+x\s+[a-z ]+)?\s*-\s*/,'').replace(/\([^)]*(?:prod|original|soundtrack)[^)]*\)/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const metadata=input.tracks.filter(track=>track.userId===257920946),matches=new Map(),assets=new Map();
for(const source of list.sources)for(const[id,track]of Object.entries(source.tracks)){
 if(!track.artists?.some(artist=>artist.id===5330511))continue;
 const record=records.get(id),planned=plans.get(id),scId=planned?.source?.soundcloudId,scUrl=record?.source?.metadataSource;
 let candidates=metadata.filter(item=>item.id===scId||item.url===scUrl||norm(item.title)===norm(track.title));
 candidates.sort((a,b)=>(b.playbackCount??0)-(a.playbackCount??0));
 if(candidates.length)matches.set(id,candidates[0]);
}
const addAsset=(name,url)=>{if(!url)return null;const normalized=url.replace(/-large\.(jpg|png)$/,'-t500x500.$1');assets.set(name,normalized);return`raw.githubusercontent.com/Kamilhik/Volna-Uncensored-Data/main/images/${name}.jpg`;};
const avatar=addAsset('face-artist',input.avatarUrl),popularity={};
for(const source of list.sources){
 const artist=source.artists['5330511'];if(artist){artist.coverUri=avatar;artist.ogImage=avatar;artist.cover={uri:avatar,type:'pic'};}
 for(const[id,album]of Object.entries(source.albums??{})){
  if(!album.artists?.some(artist=>artist.id===5330511))continue;
  const refs=(album.volumes??[]).flat().map(track=>String(track.id));
  const images=refs.map(id=>matches.get(id)?.artworkUrl).filter(Boolean);
  const frequencies=new Map();for(const url of images)frequencies.set(url,(frequencies.get(url)??0)+1);
  const appleAlbum=apple.results.find(item=>item.artistId===1290520265&&norm(item.collectionName?.replace(/ - (?:Single|EP)$/i,''))===norm(album.title));
  const image=appleAlbum?.artworkUrl100?.replace('100x100bb','600x600bb')??[...frequencies].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const cover=addAsset('face-album-'+id,image);
  if(cover){album.coverUri=cover;album.ogImage=cover;album.cover={uri:cover,type:'pic'};}
  const release=refs.map(id=>records.get(id)?.releaseDate).find(Boolean);if(release){album.releaseDate=release;album.year=new Date(release).getUTCFullYear();}
 }
 for(const[id,track]of Object.entries(source.tracks)){
  if(!track.artists?.some(artist=>artist.id===5330511))continue;
  const meta=matches.get(id),album=source.albums?.[String(track.albums?.[0]?.id)];
  let cover=album?.coverUri;
  if(!cover&&meta?.artworkUrl)cover=addAsset('face-track-'+id,meta.artworkUrl);
  if(cover){track.coverUri=cover;track.ogImage=cover;}
  track.artists=track.artists.map(artist=>artist.id===5330511?{...artist,cover:{uri:avatar,type:'pic'},coverUri:avatar,available:true}:artist);
  track.albums=track.albums?.map(ref=>({...ref,...(source.albums?.[String(ref.id)]?.coverUri?{coverUri:source.albums[String(ref.id)].coverUri,ogImage:source.albums[String(ref.id)].coverUri}:{} )}));
  if(meta)popularity[id]={playbackCount:meta.playbackCount??0,source:meta.url};
 }
 // Rich volumes are snapshots too; update their cover/artist metadata in place.
 for(const album of Object.values(source.albums??{}))album.volumes=album.volumes?.map(volume=>volume.map(track=>({...track,...source.tracks[String(track.id)]})));
 const insertions=source.artistsInsertions?.['5330511'];
 if(insertions?.tracks)insertions.tracks.sort((a,b)=>(popularity[b.releaseId]?.playbackCount??0)-(popularity[a.releaseId]?.playbackCount??0)).forEach((value,index)=>value.index=index);
}
await mkdir(path.join(root,'images'),{recursive:true});await mkdir(path.join(root,'metadata'),{recursive:true});
const downloads=[...assets],report=[];
await Promise.all(Array.from({length:4},async()=>{for(;;){const asset=downloads.shift();if(!asset)return;const[name,url]=asset;const response=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!response.ok||!response.headers.get('content-type')?.startsWith('image/'))throw Error('Artwork unavailable: '+name);const bytes=Buffer.from(await response.arrayBuffer());if(bytes[0]!==255||bytes[1]!==216)throw Error('Expected JPEG '+name);await writeFile(path.join(root,'images',name+'.jpg'),bytes);report.push({file:'images/'+name+'.jpg',source:url,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')});}}));
const restored=JSON.parse(await readFile(path.join(root,'../../android/catalog/rkn-index.json'))).tracks;
const restoredAlbums={};for(const track of restored)if(records.has(track.id))for(const album of track.albums??[])(restoredAlbums[album.id]??=[]).push(track.id);
list.volna={...list.volna,popularity,popularitySource:'SoundCloud public playback_count; maximum across matching official uploads',popularityCheckedAt:input.checkedAt,restoredAlbums};
const bytes=JSON.stringify(list)+'\n';await writeFile(path.join(root,'list_v2.json'),bytes);await writeFile(path.join(root,'metadata/face-soundcloud.json'),JSON.stringify(input,null,2)+'\n');if(process.argv[4])await writeFile(path.join(root,'metadata/face-apple.json'),JSON.stringify(apple,null,2)+'\n');await writeFile(path.join(root,'metadata/artwork-index.json'),JSON.stringify({checkedAt:input.checkedAt,artistSource:'https://soundcloud.com/facegucci',assets:report},null,2)+'\n');
const manifest=JSON.parse(await readFile(path.join(root,'manifest.json')));manifest.revision=new Date().toISOString();manifest.fckcensorSha256=createHash('sha256').update(bytes).digest('hex');manifest.artworkCount=report.length;manifest.facePopularityCount=Object.keys(popularity).length;await writeFile(path.join(root,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
console.log(JSON.stringify({matchedTracks:matches.size,popularity:Object.keys(popularity).length,artworks:report.length,missingArtwork:Object.values(list.sources[0].tracks).filter(t=>t.artists?.some(a=>a.id===5330511)&&!t.coverUri).map(t=>t.title),top:Object.entries(popularity).sort((a,b)=>b[1].playbackCount-a[1].playbackCount).slice(0,6).map(([id,value])=>({title:list.sources[0].tracks[id].title,plays:value.playbackCount}))},null,2));

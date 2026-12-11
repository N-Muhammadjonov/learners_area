export function evidenceRange(transcript,evidence){
 if(typeof transcript!=='string'||typeof evidence!=='string'||!evidence.trim())return null;
 const start=transcript.indexOf(evidence);
 if(start>=0)return transcript.indexOf(evidence,start+1)<0?{start,end:start+evidence.length}:null;

 // Project a unique normalized match back to the original transcript offsets.
 const words=text=>Array.from(text.matchAll(/[\p{L}\p{N}]+/gu),match=>({
  value:match[0].normalize('NFKC').toLowerCase(),start:match.index,end:match.index+match[0].length,
 }));
 const haystack=words(transcript),needle=words(evidence);
 if(!needle.length)return null;
 let found=null;
 for(let i=0;i<=haystack.length-needle.length;i++){
  if(!needle.every((word,j)=>haystack[i+j].value===word.value))continue;
  if(found)return null;
  found={start:haystack[i].start,end:haystack[i+needle.length-1].end};
 }
 return found;
}

export function reviewTranscriptMatch(transcript,row,locate){
 const aligned=locate(transcript,row.reviewExcerpt);
 if(aligned)return {...aligned,kind:row.reviewExcerptKind==='evidence'?'evidence':row.reviewExcerptKind==='clip'?'clip':'excerpt'};
 const hit=locate(transcript,row.evidence);
 if(hit)return {...hit,kind:'evidence'};
 // Quoted excerpts inside editorial explanations can be matched as evidence.
 const quotes=[row.evidence,row.why].flatMap(text=>
  Array.from(text?.matchAll(/“([^”]+)”|"([^"]+)"/g)??[],match=>(match[1]??match[2]).trim()));
 const quoted=quotes.map(quote=>quote.split(/\s+/).length>=4?locate(transcript,quote):null)
  .filter(Boolean);
 if(quoted.length===1)return {...quoted[0],kind:'excerpt'};
 const sourceOption=row.options?.find(option=>option.code===row.answer)?.text;
 const answer=sourceOption??row.answer;
 if(typeof answer!=='string'||answer.trim().length<2||/^[A-Z](?:\s+or\s+[A-Z])+$/i.test(answer))return null;
 // Short answers must be complete words. An answer term is a navigation cue.
 const at=locate(transcript,answer.trim());
 if(!at||/[\p{L}\p{N}]/u.test(transcript[at.start-1]??'')||
  /[\p{L}\p{N}]/u.test(transcript[at.end]??''))return null;
 return {...at,kind:'answer'};
}

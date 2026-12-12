// Resolve each unordered choice group once, retaining one credit per distinct answer.
export function reviewChoices(data, part, answers) {
 const rows=Object.values(data.questions).filter(row=>row.part===part&&
  (row.pair||row.multi_group||row.reviewGroup)&&
  (row.reviewGroup||/^(?:Choose\s+(?:TWO|THREE)|Multi-select)/i.test(row.type||'')||
   /^Which\s+(?:TWO|THREE)\b/i.test(row.prompt||'')));
 const code=value=>String(value??'').trim().toUpperCase();
 const results=new Map(),seen=new Set();
 for(const row of rows){
  if(seen.has(row.q))continue;
  const members=rows.filter(other=>other===row||(row.reviewGroup??row.multi_group)?.includes(other.q)||
   other.q===Number(row.pair)&&Number(other.pair)===row.q||
   Number(row.pair)>40&&other.pair===row.pair);
  if(members.length<2)continue;
  const keyed=members.map(member=>({row:member,answer:code(member.practiceKey??data.answers[member.q])}));
  const official=new Set(keyed.map(item=>item.answer).filter(answer=>/^[A-Z]$/.test(answer)));
  for(const member of members){
   if(official.size===members.length)break;
   for(const answer of data.alternatives?.[member.q]??[]){
    if(/^[A-Z]$/.test(code(answer)))official.add(code(answer));
   }
  }
  if(official.size!==members.length)continue;
  const assigned=new Set(),remaining=new Set(members);
  for(const member of members){
   seen.add(member.q);
   const answer=code(answers[member.q]);
   if(!official.delete(answer))continue;
   const matched=keyed.find(item=>item.answer===answer)?.row??member;
   results.set(member.q,{correct:true,row:matched});
   assigned.add(matched);remaining.delete(member);
  }
  const unassigned=members.filter(member=>!assigned.has(member));
  for(const member of remaining)
   results.set(member.q,{correct:false,row:unassigned.includes(member)?member:null});
  for(const {row:assignedRow} of results.values()){
   const index=unassigned.indexOf(assignedRow);
   if(index>=0)unassigned.splice(index,1);
  }
  for(const member of remaining){
   if(!results.get(member.q).row)results.get(member.q).row=unassigned.shift()??member;
  }
 }
 return results;
}

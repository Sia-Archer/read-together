// UTF-16 positions match browser ranges, notes, and the saved cursor.
// Keep small books inline. Large chapters are subdivided at paragraph ends.
function sectionBook(b){
 const text=b.text
 if(text==null||text.length<=6144&&!b.chapters?.length&&text.split('\n').length<=100)return
 const toc=[]
 if(b.chapters?.length){
  let offset=0,seq=0
  for(const ch of b.chapters){
   while(seq<ch.baseSeq){offset=text.indexOf('\n',offset)+1;seq++}
   if(offset<text.length)toc.push({offset,title:ch.title})
  }
 }else{
  for(const m of text.matchAll(/^(?:#{1,4} +|第[零〇一二三四五六七八九十百千万\d]+[章回卷节]|chapter\s+\d+).{0,100}$/gim))
   toc.push({offset:m.index,title:m[0]})
 }
 if(toc[0]?.offset!==0)toc.unshift({offset:0,title:toc.length?'开篇':b.title})
 const edges=[0],continued=[]
 for(let i=0;i<toc.length;i++){
  const end=toc[i+1]?.offset??text.length
  let pos=toc[i].offset,rows=0
  while(pos<end){
   const limit=Math.min(edges.at(-1)+6144,end)
   const nl=text.slice(pos,limit).indexOf('\n')
   if(nl<0&&limit<end&&rows){
    edges.push(pos);rows=0;continue
   }
   pos=nl<0?limit:pos+nl+1
   if(pos<end&&nl<0){
    if(/[\uDC00-\uDFFF]/.test(text[pos]))pos--
    if(text[pos]==='\n')pos++
    else continued.push(pos)
   }
   if(++rows>=100||pos>=limit||nl<0){edges.push(pos);rows=0}
  }
 }
 if(edges.length===2)return
 b.flow={length:text.length,toc,edges,continued}
 b.markLabels=Object.fromEntries(b.marks.map(at=>[at,text.slice(at,at+20)]))
 for(const n of b.notes)n.excerpt=text.slice(n.start,n.end)
 delete b.text;delete b.chapters
}
if(typeof module!=='undefined')module.exports={sectionBook}

// Small, escape-first Markdown renderer shared by the public site and Studio preview.
export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function safeUrl(value,image,base){
 const s=String(value).trim();
 if(/[\u0000-\u0020\u007f\\]/.test(s))return null;
 if(image&&/^draft-image:[a-f0-9-]{36}$/i.test(s))return '/api/draft-images/'+s.slice(12);
 if(/^https?:\/\//i.test(s)) { try { return new URL(s).href } catch { return null } }
 if(image && /^assets\/(?:photos\/)?[A-Za-z0-9_-]+\.(?:webp|jpg|jpeg|png|gif|svg)$/i.test(s))return base+s;
 return null;
}
function inline(s,base){
 const pattern=/`([^`\n]+)`|(!?)\[([^\]\n]*)\]\(([^\s)]+)\)|\*\*([^*\n]+)\*\*|~~([^~\n]+)~~|\*([^*\n]+)\*/g;
 let out='',last=0;
 for(const m of s.matchAll(pattern)){
  out+=escapeHTML(s.slice(last,m.index)); last=m.index+m[0].length;
  if(m[1]!==undefined)out+='<code>'+escapeHTML(m[1])+'</code>';
  else if(m[3]!==undefined){
   const url=safeUrl(m[4],m[2]==='!',base);
   out+=url?(m[2]==='!'?'<img loading="lazy" src="'+escapeHTML(url)+'" alt="'+escapeHTML(m[3])+'">':'<a href="'+escapeHTML(url)+'" target="_blank" rel="noopener noreferrer">'+escapeHTML(m[3])+'</a>'):escapeHTML(m[0]);
  }else if(m[5]!==undefined)out+='<strong>'+escapeHTML(m[5])+'</strong>';
  else if(m[6]!==undefined)out+='<del>'+escapeHTML(m[6])+'</del>';
  else out+='<em>'+escapeHTML(m[7])+'</em>';
 }
 return out+escapeHTML(s.slice(last));
}
const cells=line=>line.trim().replace(/^\||\|$/g,'').split('|').map(s=>s.trim());
export function markdown(source,base=''){
 const lines=String(source??'').replace(/\r\n?/g,'\n').split('\n');let out='',i=0;
 while(i<lines.length){
  const line=lines[i];
  if(!line.trim()){i++;continue;}
  if(/^\s*```/.test(line)){
   const code=[];i++;while(i<lines.length&&!/^\s*```/.test(lines[i]))code.push(lines[i++]);if(i<lines.length)i++;
   out+='<pre><code>'+escapeHTML(code.join('\n'))+'</code></pre>';continue;
  }
  const h=/^(#{1,6})\s+(.+)$/.exec(line);if(h){const n=Math.max(2,h[1].length);out+='<h'+n+'>'+inline(h[2],base)+'</h'+n+'>';i++;continue;}
  if(/^\s*(?:---+|\*\*\*+)\s*$/.test(line)){out+='<hr>';i++;continue;}
  if(line.includes('|')&&i+1<lines.length&&cells(lines[i+1]).length===cells(line).length&&cells(lines[i+1]).every(c=>/^:?-{3,}:?$/.test(c))){
   const header=cells(line);i+=2;out+='<div class="table-scroll"><table><thead><tr>'+header.map(c=>'<th>'+inline(c,base)+'</th>').join('')+'</tr></thead><tbody>';
   while(i<lines.length&&lines[i].includes('|')&&lines[i].trim()){const row=cells(lines[i++]);out+='<tr>'+header.map((_,j)=>'<td>'+inline(row[j]||'',base)+'</td>').join('')+'</tr>'}out+='</tbody></table></div>';continue;
  }
  const list=/^\s*(-|\*|\d+\.)\s+(.+)$/.exec(line);
  if(list){const ordered=/\d/.test(list[1]),tag=ordered?'ol':'ul';out+='<'+tag+'>';while(i<lines.length){const m=/^\s*(-|\*|\d+\.)\s+(.+)$/.exec(lines[i]);if(!m||/\d/.test(m[1])!==ordered)break;out+='<li>'+inline(m[2],base)+'</li>';i++;}out+='</'+tag+'>';continue;}
  if(/^>\s?/.test(line)){const quotes=[];while(i<lines.length&&/^>\s?/.test(lines[i]))quotes.push(inline(lines[i++].replace(/^>\s?/,''),base));out+='<blockquote>'+quotes.join('<br>')+'</blockquote>';continue;}
  out+='<p>'+inline(line,base)+'</p>';i++;
 }
 return out;
}

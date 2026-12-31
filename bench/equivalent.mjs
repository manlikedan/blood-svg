// A sufficient test for the same *standalone drawing*. No renderer, file
// lookup, cached verdicts or tolerances. Unknown syntax falls back to the
// normal pixel checks. This does not establish DOM, ID or CSS equivalence
// when a document is later embedded inline in another page.
const arity = {M:2,L:2,H:1,V:1,C:6,S:4,Q:4,T:2,A:7,Z:0};
const space = /[ \t\r\n]*/y;
const number = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)/y;
function skip(s,i) {
  space.lastIndex=i;
  space.exec(s);
  return space.lastIndex;
}

// Each coordinate has a decimal numerator and two renderer arithmetic
// models. Decode digits directly, so the integer never depends on rounding
// a binary approximation. Keep both evaluation orders of a reflected point.
const unit=1e9;
const zero=[0,0,0,0,0];
const decimal=/^[+-]?\d{0,5}(?:\.\d{1,6})?$/;
function value(s) {
  const i=s[0]==='-'||s[0]==='+'?1:0;
  const dot=s.indexOf('.');
  const places=dot<0?0:s.length-dot-1;
  if(places>9 || (dot<0?s.length:dot)-i>5)return null;
  const n=Number(s);
  if(Object.is(n,-0))return null;
  const numerator=dot<0?n*unit:
    (s[0]==='-'?-1:1)*(Number(s.slice(i,dot))*unit+Number(s.slice(dot+1))*10**(9-places));
  return [numerator,n,Math.fround(n),n,Math.fround(n)];
}
const plus=(a,b)=>[a[0]+b[0],a[1]+b[1],Math.fround(a[2]+b[2]),a[3]+b[3],Math.fround(a[4]+b[4])];
const same=(a,b)=>a[0]===b[0] && a[1]===b[1] && a[2]===b[2] && a[3]===b[3] && a[4]===b[4];
const reflected=(a,b)=>[a[0]*2-b[0],a[1]*2-b[1],Math.fround(2*a[2]-b[2]),
  a[3]+(a[3]-b[3]), Math.fround(a[4]+Math.fround(a[4]-b[4]))];
function path(d,fillOnly) {
  let i=skip(d,0), cmd='', x=zero, y=zero, sx, sy, curve='', cx, cy;
  let uncertain=false, subpathUncertain=false;
  if(d[i]!=='M' && d[i]!=='m')return null;
  const out=[],args=[],coords=[];
  const point=(base,n)=>cmd!==cmd.toUpperCase()?plus(base,n):n;
  while(i<d.length) {
    const explicit=Object.hasOwn(arity,d[i].toUpperCase());
    if(explicit)cmd=d[i++];
    if(!cmd)return null;
    const op=cmd.toUpperCase(), rel=op!==cmd, count=arity[op];
    if(op==='Z') {
      x=sx; y=sy; cmd=''; curve=''; uncertain=subpathUncertain;
      i=skip(d,i);
      // Filling implicitly closes each open subpath. The pen is reset
      // above, so a following relative moveto still uses the right origin.
      if(!fillOnly || i!==d.length && d[i]!=='M' && d[i]!=='m')out.push('Z');
      continue;
    }
    for(let k=0;k<count;k++) {
      const start=i;
      i=skip(d,i);
      if((k || !explicit) && d[i]===',')i=skip(d,i+1);
      if(op==='A' && (k===3 || k===4)) {
        if((k===3 && i===start) || (d[i]!=='0' && d[i]!=='1'))return null;
        args[k]=Number(d[i++]);
      } else {
        number.lastIndex=i;
        const match=number.exec(d);
        if(!match || !(coords[k]=value(match[0])))return null;
        if(!decimal.test(match[0]))out.arithmetic=true;
        args[k]=coords[k][1];
        i=number.lastIndex;
      }
    }
    const line=op==='H'||op==='V'||op==='L';
    const nx=op==='V'?x:point(x,coords[op==='H'?0:count-2]);
    const ny=op==='H'?y:point(y,coords[count-1]);
    // Limits also keep reflected points and all additions inside JS's
    // safe integer range even on malicious sequences of relative moves.
    if(Math.abs(nx[0])>1e15 || Math.abs(ny[0])>1e15)return null;
    // Arc flattening can leave the renderer just off the intended endpoint.
    // Preserve relative dependencies on that value until an absolute reset.
    const resetAfterArc=uncertain && !rel;
    if(uncertain){
      if(rel || op==='H' || op==='V' || op==='S' || op==='T'){
        // Keep this dependency separate from mathematical geometry so a
        // change can only pass with a matching parsed tree and full Cairo.
        const dependency=line && rel?['delta',op==='V'?0:args[0],op==='H'?0:args[count-1]]:
          [cmd,...args.slice(0,count)];
        (out.dependencies??=[]).push([out.length,...dependency]);
      }
      if(!rel && op!=='H' && op!=='V')uncertain=false;
    }
    if(op==='A'){
      if(args[0]<=0 || args[1]<=0)return null;
      uncertain=true;
      out.push('A',args[0],args[1],args[2],args[3],args[4]);
      curve='';
    }else if(op==='S'||op==='C'||op==='Q'||op==='T'){
      const type=(op==='C'||op==='S')?'C':'Q';
      const smooth=op==='S'||op==='T';
      const a=smooth?(curve===type?reflected(x,cx):x):point(x,coords[0]);
      const b=smooth?(curve===type?reflected(y,cy):y):point(y,coords[1]);
      // Chained T commands can send the reflected control far outside
      // the pen bounds. Reject before the next reflection could overflow.
      if(Math.abs(a[0])>2e15 || Math.abs(b[0])>2e15)return null;
      out.push(type,a,b);
      cx=a;cy=b;
      if(type==='C'){
        cx=point(x,coords[count-4]);cy=point(y,coords[count-3]);
        out.push(cx,cy);
      }
      curve=type;
    }else{
      curve='';
      if(line && fillOnly && !resetAfterArc && same(x,nx) && same(y,ny)){i=skip(d,i);continue}
      // A fill closes the last edge implicitly. Preserve the actual pen
      // for a relative moveto and never discard an arc endpoint reset.
      if(line && fillOnly && !uncertain && !resetAfterArc && same(nx,sx) && same(ny,sy)){
        const next=skip(d,i);
        if(next===d.length || /[MmZz]/.test(d[next])){
          out.arithmetic=true;
          x=nx;y=ny;i=next;continue;
        }
      }
      out.push(line?'L':'M');
    }
    out.push(nx,ny);
    x=nx;y=ny;
    if(op==='M'){sx=x;sy=y;subpathUncertain=uncertain;cmd=rel?'l':'L'}
    i=skip(d,i);
  }
  return out;
}

const initial = {fill:'#000000', stroke:'none', 'stroke-width':'1',
  'stroke-linecap':'butt','stroke-linejoin':'miter','fill-rule':'nonzero',
  'stroke-miterlimit':'4','fill-opacity':'1','stroke-opacity':'1'};

const geometry={path:['d'],polygon:['points'],polyline:['points'],circle:['cx','cy','r'],rect:['x','y','width','height','rx','ry'],
  ellipse:['cx','cy','rx','ry'],line:['x1','y1','x2','y2']};
const opening=/<(svg|path|circle|ellipse|line|rect|polygon|polyline|g|defs|use|linearGradient|radialGradient|stop)(?=[\x20\t\r\n/>])/y;
const attribute=/[ \t\r\n]+([a-zA-Z][a-zA-Z0-9:-]*)[ \t\r\n]*=[ \t\r\n]*(?:"([^"<]*)"|'([^'<]*)')/y;
const metadata=/<(title|desc)>([^<]*)<\/\1>/y;
const simpleNumber=/^(?:\d{1,6}(?:\.\d{1,6})?|\.\d{1,6})$/;
function paint(key,v) {
  if(key==='stroke' || key==='fill') {
    if(v==='none' || v==='currentColor')return v;
    if(v==='black')return '#000000';
    if(v==='white')return '#ffffff';
    if(/^#[0-9a-f]{6}$/i.test(v))return v.toLowerCase();
    if(/^#[0-9a-f]{3}$/i.test(v))return v.toLowerCase().replace(/[0-9a-f]/g,'$&$&');
    return null;
  }
  if(key==='stroke-linecap')return /^(butt|round|square)$/.test(v)?v:null;
  if(key==='stroke-linejoin')return /^(miter|round|bevel)$/.test(v)?v:null;
  if(key==='fill-rule')return /^(nonzero|evenodd)$/.test(v)?v:null;
  if(!simpleNumber.test(v))return null;
  if(key==='stroke-miterlimit' && Number(v)<1 || key.endsWith('-opacity') && Number(v)>1)return null;
  return String(Number(v));
}

// Keep the transform chain in application order. Do not multiply rounded
// matrices or compare trigonometric approximations. Syntax variants of one
// translation/scale and its matrix have the same exact coefficients.
const operation=/(matrix|translate|scale|rotate|skewX|skewY)[ \t\n\r]*\(([^()]*)\)/y;
function scalar(s){
  return typeof s==='string' && s!=='' && decimal.test(s) && Number.isFinite(+s) && !Object.is(+s,-0);
}
function numbers(s,max){
  const n=s.trim().split(/\s*,\s*|\s+/);
  return n.length<=max && n.every(scalar)?n:null;
}
function transforms(s){
  let i=skip(s,0),steps=0,ops='';
  if(i===s.length || s.length>1024)return null;
  while(i<s.length){
    operation.lastIndex=i;
    const m=operation.exec(s);
    if(!m || ++steps>24)return null;
    const tokens=numbers(m[2],6);
    if(!tokens)return null;
    let op=m[1],v=tokens.map(Number);
    const [a,b]=v;
    if(op==='translate' || op==='scale'){
      if(v.length>2)return null;
      v=op==='scale'?[a,0,0,b??a,0,0]:[1,0,0,1,a,b??0];
      op='matrix';
    }
    if(op==='matrix'){
      if(v.length!==6 || v[0]*v[3]===v[1]*v[2])return null;
      if(v.join(',')!=='1,0,0,1,0,0')ops+='M('+v.join(',')+')';
    }else{
      if(v.length!==1 && !(op==='rotate' && v.length===3))return null;
      if(op!=='rotate' && Math.abs(a)>=90)return null;
      if(op==='rotate' && b===0 && v[2]===0)v=[a];
      if(a!==0)ops+=op+'('+v.join(',')+')';
    }
    i=skip(s,operation.lastIndex);
    if(s[i]===','){
      i=skip(s,i+1);
      if(i===s.length)return null;
    }
  }
  return ops;
}

// The grammar has no stylesheets, script, masks, filters, text, clipping,
// external documents or selector dependencies. Bounds on nodes, nesting,
// indirection and expanded path bytes prevent reference amplification.
const local=/^#[A-Za-z_][\w.-]*$/;
const url=/^url\(#([A-Za-z_][\w.-]*)\)$/;
function parse(s){
  if(typeof s!=='string'||!s.length||s.length>32768||/[^\x20-\x7e\r\n\t]|&|\]\]>/.test(s))return null;
  const stack=[],ids=new Map();
  let i=skip(s,0),root,count=0;
  while(i<s.length){
    const parent=stack.at(-1);
    if(parent && s.startsWith('</',i)){
      const end='</'+parent.tag+'>';
      if(!s.startsWith(end,i))return null;
      i=skip(s,i+end.length);
      stack.pop();
      if(!stack.length)return i===s.length?{root,ids}:null;
      continue;
    }
    if(++count>1024||stack.length>16)return null;
    metadata.lastIndex=i;
    if(parent && metadata.test(s)){
      parent.children.push({tag:'meta',text:s.slice(i,metadata.lastIndex)});
      i=skip(s,metadata.lastIndex);
      continue;
    }
    opening.lastIndex=i;
    const tag=opening.exec(s)?.[1];
    if(!tag || (tag==='svg')!==!parent)return null;
    i=opening.lastIndex;
    const a=Object.create(null),node={tag,a,children:[]};
    if(parent)parent.children.push(node);else root=node;
    for(;;){
      attribute.lastIndex=i;
      const m=attribute.exec(s);
      if(!m)break;
      i=attribute.lastIndex;
      if(Object.hasOwn(a,m[1]))return null;
      a[m[1]]=m[2]??m[3];
    }
    if(a.id!==undefined){
      if(!/^[\w.-]+$/.test(a.id)||ids.has(a.id))return null;
      ids.set(a.id,node);
    }
    i=skip(s,i);
    if(s.startsWith('/>',i)){if(tag==='svg')return null;i+=2}
    else if(s[i]==='>'){stack.push(node);i++}
    else return null;
    i=skip(s,i);
  }
  return null;
}

function unitInterval(x){
  return simpleNumber.test(x) && +x<=1 ? String(+x):null;
}
function length(x){
  const percent=x.endsWith('%'),s=percent?x.slice(0,-1):x;
  return scalar(s)?String(+s)+(percent?'%':''):null;
}
function stop(node){
  if(node.tag!=='stop'||node.children.length)return null;
  const a=node.a;
  // Limit CSS to literal stop declarations with no cascade or escapes.
  if(a.style!==undefined){
    const parts=a.style.split(';');
    if(!parts.at(-1).trim())parts.pop();
    for(const item of parts){
      const m=/^\s*(stop-color|stop-opacity)\s*:\s*([#\w.]+)\s*$/.exec(item);
      if(!m || Object.hasOwn(a,m[1]))return null;
      a[m[1]]=m[2];
    }
    delete a.style;
  }
  if(Object.keys(a).some(k=>!['offset','stop-color','stop-opacity'].includes(k)))return null;
  const offset=length(a.offset??'0'),alpha=unitInterval(a['stop-opacity']??'1');
  const color=paint('fill',a['stop-color']??'black');
  if(!offset || parseFloat(offset)<0 || parseFloat(offset)>(offset.endsWith('%')?100:1) ||
      !color || !color.startsWith('#') || alpha===null)return null;
  return [offset==='100%'?'1':offset==='0%'?'0':offset,color,alpha];
}
const axes={linearGradient:['x1','y1','x2','y2'],radialGradient:['cx','cy','r','fx','fy','fr']};
function resources(root,ids){
  const gradients=new Map(),paths=new Map();
  let budget=131072;
  function collect(node){
    const {tag,a,children}=node;
    if(tag==='path'){
      if(!a.id || !a.d || children.length || Object.keys(a).length!==2 || !path(a.d,false))return false;
      paths.set(a.id,a.d);
      return true;
    }
    if(!Object.hasOwn(axes,tag)||!a.id||gradients.size>=128)return false;
    gradients.set(a.id,node);
    return true;
  }
  for(const n of root.children){
    if(n.tag==='defs'){
      if(Object.keys(n.a).some(k=>k!=='id') || !n.children.every(collect))return null;
    }else if(Object.hasOwn(axes,n.tag) && !collect(n))return null;
  }
  function href(a){
    if(a['xlink:href']!==undefined && (a.href!==undefined || !root.a['xmlns:xlink']))return null;
    const h=a.href??a['xlink:href'];
    return local.test(h)&&ids.has(h.slice(1))?h.slice(1):null;
  }
  function resolve(id,depth){
    const node=gradients.get(id);
    if(!node||node.busy||depth>12)return null;
    if(node.gradient)return node.gradient;
    node.busy=true;
    const {a,tag,children}=node;
    let base;
    if(a.href!==undefined || a['xlink:href']!==undefined){
      base=resolve(href(a),depth+1);
      if(!base || tag!==base.tag)return null;
    }
    const values={...base?.values};
    for(const [k,v] of Object.entries(a)){
      if(k==='id'||k==='href'||k==='xlink:href')continue;
      if(axes[tag].includes(k)){
        const q=length(v);
        if(q===null || (k==='r'||k==='fr') && parseFloat(q)<0)return null;
        values[k]=q;
      }else if(k==='gradientTransform'){
        values[k]=transforms(v);
        if(values[k]===null)return null;
      }else if(k==='gradientUnits' && ['userSpaceOnUse','objectBoundingBox'].includes(v) ||
               k==='spreadMethod' && ['pad','reflect','repeat'].includes(v))values[k]=v;
      else return null;
    }
    const stops=children.length?children.map(stop):base?.stops;
    if(!stops || stops.some(s=>!s))return null;
    // Apply defaults only after inheriting explicitly supplied fields.
    // User-space percentages must stay distinct from numeric coordinates.
    const defaults=tag==='linearGradient'?{x1:'0%',x2:'100%',y1:'0%',y2:'0%'}:
      {cx:'50%',cy:'50%',r:'50%',fr:'0%'};
    const units=values.gradientUnits??'objectBoundingBox';
    const fields=[...axes[tag].map(k=>{
      const v=values[k]??defaults[k];
      if(units!=='objectBoundingBox')return v;
      return v==='0%'?'0':v==='100%'?'1':v==='50%'?'0.5':v;
    }),units,
      values.spreadMethod??'pad',values.gradientTransform??''];
    const signature=JSON.stringify([tag,fields,stops]);
    if((budget-=signature.length)<0)return null;
    node.busy=false;
    return node.gradient={tag,values,stops,signature};
  }
  for(const id of gradients.keys())if(!resolve(id,0))return null;
  return {paths,href,gradients};
}

function shapeData(tag,a,fillOnly){
  if(tag==='path')return a.d?['path',path(a.d,fillOnly)]:null;
  if(tag==='polygon'||tag==='polyline'){
    const nums=a.points && numbers(a.points,4096);
    if(!nums || nums.length<4 || nums.length%2)return null;
    return ['path',path('M'+nums.join(' ')+(tag==='polygon'?'Z':''),fillOnly)];
  }
  const data=geometry[tag].map(k=>a[k]);
  if(!data.every(v=>v===undefined||scalar(v)))return null;
  if(tag==='line'){
    // Non-dyadic primitive endpoints may round at a different stage from
    // relative path coordinates. Keep those conversions on the raster path.
    const coords=data.map(v=>v??'0');
    if(coords.every(v=>Number.isInteger(+v*256) && Math.fround(+v)===+v))
      return ['path',path('M'+coords.join(' '),fillOnly)];
  }
  if(tag==='rect'){
    if(!(a.width>0&&a.height>0) || a.rx<0||a.ry<0)return null;
    if(a.rx===undefined && a.ry===undefined){
      const x=a.x??'0',y=a.y??'0';
      // Follow SVG's prescribed winding. Only dyadic/integer dimensions
      // with exactly representable sums get a primitive-to-path comparison.
      if([x,y,a.width,a.height].every(v=>Number.isInteger(+v*256)&&Math.fround(+v)===+v) &&
        [+x + +a.width,+y + +a.height].every(v=>Math.fround(v)===v)){
        return ['path',path('M'+x+' '+y+'h'+a.width+'v'+a.height+'H'+x+'Z',fillOnly)];
      }
    }
  }else if(tag==='circle' && !(a.r>0) || tag==='ellipse' && !(a.rx>0 && a.ry>0))return null;
  return [tag,data.map(v=>v===undefined?null:+v)];
}
// The original moveto doubles as the endpoint of a virtual closing line.
// Rank straight edges first so the selected edge can always be implicit.
// Compare the entire directed run on tied vertices, including controls.
function edgeOrder(data,a,b){
  const x=data[a],y=data[b];
  const n=arity[x],m=arity[y];
  if(n!==m)return n-m;
  for(let k=1;k<=n;k++){
    const p=data[a+k],q=data[b+k];
    // Arc radii, rotation and flags are scalar tokens. Their exact values
    // participate in tie-breaking as well as in the final comparison.
    if(typeof p==='number'){if(p!==q)return p<q?-1:1;continue}
    for(let j=0;j<5;j++)if(p[j]!==q[j])return p[j]<q[j]?-1:1;
  }
  return 0;
}

// Linear least cyclic rotation. A mismatch after k equal edges eliminates
// k+1 starting offsets on the losing side, even on repeated subpatterns.
function firstEdge(data,edges){
  const n=edges.length;
  let a=0,b=1,k=0;
  while(a<n && b<n && k<n){
    const order=edgeOrder(data,edges[(a+k)%n],edges[(b+k)%n]);
    if(!order){k++;continue}
    if(order>0){a+=k+1;if(a===b)a++}
    else{b+=k+1;if(a===b)b++}
    k=0;
  }
  return edges[Math.min(a,b)];
}

// Resolve pen resets and both smooth-control evaluation orders in path()
// *before* rotating. Keep subpath order, direction and all coordinate
// records intact. Only the renderer-assisted comparison accepts arcs.
// It never certifies them from ideal endpoints or this ordering alone.
function contourStarts(data,assisted=false){
  if((data.dependencies && !assisted) || data.length>12288)return null;
  const edges=[];
  let start=0,copy=0,out;
  while(start<data.length){
    if(data[start]!=='M')return null;
    edges.length=0;
    let end=start+3,line=false;
    while(end<data.length && data[end]!=='M'){
      const op=data[end];
      if(op==='L')line=true;
      else if(op!=='Q' && op!=='C' && !(assisted && op==='A'))return null;
      edges.push(end);
      end+=1+arity[op];
    }
    if(line){
      // A final curve may itself return to the start. In that case there
      // is no closing edge to insert at the splice. A decimal-only match
      // is insufficient if either floating-point endpoint differs.
      const bridge=!same(data[start+1],data[end-2]) || !same(data[start+2],data[end-1]);
      if(bridge)edges.push(start);
      const best=firstEdge(data,edges);
      if(best!==start){
        if(data[best]!=='L')return null;
        out??=[];
        for(let j=copy;j<start;j++)out.push(data[j]);
        out.push('M',data[best+1],data[best+2]);
        for(let j=best+3;j<end;j++)out.push(data[j]);
        if(bridge)out.push('L',data[start+1],data[start+2]);
        for(let j=start+3;j<best;j++)out.push(data[j]);
        copy=end;
      }
    }
    start=end;
  }
  if(!out)return data;
  for(let j=copy;j<data.length;j++)out.push(data[j]);
  out.arithmetic=true;
  return out;
}

function drawing(s,polygons=false){
  const doc=parse(s);
  if(!doc)return null;
  const {root,ids}=doc,a=root.a;
  if(a.xmlns!=='http://www.w3.org/2000/svg' || !a.viewBox ||
    a['xmlns:xlink']!==undefined && a['xmlns:xlink']!=='http://www.w3.org/1999/xlink')return null;
  const view=numbers(a.viewBox,4);
  if(!view || view.length!==4 || +view[2]<=0 || +view[3]<=0)return null;
  for(const v of [a.width,a.height]){
    if(v!==undefined && (!/^(?:\d{1,5}(?:\.\d{1,6})?|\.\d{1,6})(?:em|px)?$/.test(v) || parseFloat(v)<=0))return null;
  }
  const defs=resources(root,ids);
  if(!defs)return null;
  let expanded=0,draws=0;
  const out=[...view.map(Number),a.width,a.height,a.role];
  function visit(node,parent,chain){
    const {tag,a,children}=node;
    if(tag==='meta'){out.push(node.text);return true}
    if(tag==='defs'||Object.hasOwn(axes,tag))return root.children.includes(node);
    const container=tag==='g'||tag==='svg';
    if(!container && (children.length || tag!=='use' && !Object.hasOwn(geometry,tag)))return false;
    const state={...parent};
    let opacity='1';
    for(const [k,v] of Object.entries(a)){
      if(k==='id'||k==='class')continue;
      if(tag==='svg'){
        if(['xmlns','viewBox','role','width','height','xmlns:xlink'].includes(k))continue;
        if(k==='version' && /^1\.[01]$/.test(v) ||
           k==='style' && v==='flex:none;line-height:1' ||
           k==='xml:space' && /^(preserve|default)$/.test(v))continue;
      }
      if(k==='clip-rule' && /^(evenodd|nonzero)$/.test(v))continue;
      if(k==='opacity'){
        opacity=unitInterval(v);
        if(opacity===null)return false;
      }else if(k==='transform' && tag!=='svg'){
        const t=transforms(v);
        if(t===null || chain.length+t.length>2048)return false;
        chain+=t;
      }else if(Object.hasOwn(initial,k)){
        const ref=(k==='fill'||k==='stroke') && url.exec(v);
        if(ref){
          const gradient=defs.gradients.get(ref[1])?.gradient;
          if(!gradient)return false;
          state[k]=gradient.signature;
        }else{
          state[k]=paint(k,v);
          if(state[k]===null)return false;
        }
      }else if(tag==='use' ? k!=='href' && k!=='xlink:href' : !geometry[tag]?.includes(k))return false;
    }
    if(container){
      // Group opacity composites the children together. Preserve the
      // boundaries, including nesting, instead of distributing opacity.
      if(opacity!=='1')out.push('begin',opacity);
      for(const child of children)if(!visit(child,state,chain))return false;
      if(opacity!=='1')out.push('end');
      return true;
    }
    let item;
    const fillOnly=state.stroke==='none';
    if(tag==='use'){
      const d=defs.paths.get(defs.href(a));
      if(!d || (expanded+=d.length)>65536)return false;
      item=['path',path(d,fillOnly)];
    }else item=shapeData(tag,a,fillOnly);
    if(!item?.[1])return false;
    if(fillOnly && state.fill==='none')return true;
    if((expanded+=chain.length+state.fill.length+state.stroke.length)>65536)return false;
    const type=item[0];
    let data=item[1];
    draws++;
    out.push(type,chain,opacity,state.fill,state.stroke);
    if(state.fill!=='none')out.push(state['fill-rule'],state['fill-opacity']);
    if(!fillOnly){
      const join=state['stroke-linejoin'];
      out.push(state['stroke-width'],state['stroke-opacity'],state['stroke-linecap'],join);
      if(join==='miter')out.push(state['stroke-miterlimit']);
    }
    if(polygons && fillOnly && type==='path'){
      data=contourStarts(data,polygons===2);
      if(!data)return false;
    }
    if(data.arithmetic)out.arithmetic=true;
    if(data.dependencies)(out.dependencies??=[]).push([draws,data.dependencies]);
    out.push(data.length);
    for(const token of data)out.push(token);
    return true;
  }
  return visit(root,initial,'') && draws?out:null;
}

// Fast Auto has a narrower grammar than the ordinary two-renderer proof.
// An opaque, untransformed fill in a square viewport can supply a positive
// visibility witness without asking either renderer to allocate an image.
function flatPaths(svg){
  const root=parse(svg)?.root;
  if(!root || root.a.xmlns!=='http://www.w3.org/2000/svg' ||
    Object.keys(root.a).some(k=>!['xmlns','viewBox','id','role','fill'].includes(k)))return;
  const box=numbers(root.a.viewBox??'',4);
  if(!box || box.length!==4 || +box[0]!==0 || +box[1]!==0 ||
     !Number.isInteger(+box[2]) || +box[2]!==+box[3] || box[2]<1 || box[2]>4096)return;
  const paths=[];
  for(const node of root.children){
    if(node.tag==='meta')continue;
    if(node.tag!=='path' || node.children.length ||
       Object.keys(node.a).some(k=>k!=='d' && k!=='fill' && k!=='id') ||
       !node.a.d || /[aA]/.test(node.a.d))return;
    const fill=paint('fill',node.a.fill??root.a.fill??'black');
    if(!fill?.startsWith('#'))return;
    paths.push(node.a.d);
  }
  return paths.length?{side:+box[2],paths}:undefined;
}

// Cast a ray from an interior point. A segment's convex hull must miss the
// entire square around that point. In that case the segment may be replaced
// by its chord without changing winding. Bisect ambiguous hulls, including
// lines, or decline the shortcut at the depth/work bound. This only proves
// that the already equivalent drawing is nonblank. It cannot prove equality.
function hasInk({paths,side}){
  let budget=24576;
  const radius=side/64;
  function inside(edges,x,y){
    let winding=0;
    function edge(points,level){
      if(--budget<0)return false;
      let xmin=Infinity,ymin=Infinity,xmax=-Infinity,ymax=-Infinity;
      for(const [u,v] of points){
        xmin=Math.min(xmin,u);ymin=Math.min(ymin,v);
        xmax=Math.max(xmax,u);ymax=Math.max(ymax,v);
      }
      if(xmax<x-radius || ymax<y-radius || ymin>y+radius)return true;
      if(xmin>x+radius){
        winding+=Number(points.at(-1)[1]>y)-Number(points[0][1]>y);
        return true;
      }
      if(!level)return false;
      const a=[points[0]],b=[points.at(-1)];
      while(points.length>1){
        const mid=[];
        for(let j=1;j<points.length;j++)mid.push([(points[j-1][0]+points[j][0])*.5,(points[j-1][1]+points[j][1])*.5]);
        a.push(mid[0]);b.unshift(mid.at(-1));points=mid;
      }
      return edge(a,level-1)&&edge(b,level-1);
    }
    for(const pts of edges)if(!edge(pts,9))return false;
    return winding!==0;
  }
  for(const d of paths){
    const data=path(d,true);
    if(!data || data.length>8192)return false;
    const edges=[];
    let first,last;
    for(let i=0;i<data.length;){
      const op=data[i++],n=arity[op];
      if(!['M','L','C','Q'].includes(op))return false;
      const pts=[last];
      for(let j=0;j<n;j+=2){
        const a=data[i++],b=data[i++];
        const x=a[0]/unit,y=b[0]/unit;
        // Bound the hull error of both evaluation orders well inside the
        // witness margin. No such tolerance is used for drawing equality.
        for(let k=1;k<5;k++)if(Math.abs(a[k]-x)>radius/32 || Math.abs(b[k]-y)>radius/32)return false;
        pts.push([x,y]);
      }
      if(op==='M'){
        if(last)edges.push([last,first]);
        first=pts[1];
      }else edges.push(pts);
      last=pts.at(-1);
    }
    if(!last)return false;
    edges.push([last,first]);
    for(const u of [4,2,6,3,5,1,7])for(const v of [4,2,6,3,5,1,7]){
      if(inside(edges,side*u/8,side*v/8))return true;
      if(budget<0)return false;
    }
  }
  return false;
}

// No paint servers, instancing, primitive conversions, CSS, strokes or
// transforms on the assisted route. drawing() still parses the full SVG
// and checks inherited paint, dimensions, opacity, path order and winding.
function simplePaths(s){
  return s.length<=32768 && /<path\b/.test(s) &&
    !/<(?!\/?(?:svg|path|title|desc|g)\b)[a-z]|\s(?:transform|stroke(?:-[\w-]+)?)\s*=|\burl\(/i.test(s);
}

// Lazily prepare the source once for all proposals for this file.
export function verifier(source){
  const drawings=[];
  let flat,visible;
  function inspect(output,polygons=false,fast=false){
    const k=polygons?1:0;
    if(drawings[k]===undefined)drawings[k]=drawing(source,polygons);
    const left=drawings[k];
    if(!left)return false;
    const right=drawing(output,polygons);
    if(!right || left.length!==right.length)return false;
    let f32=true,f64=true;
    for(let i=0;i<left.length;i++){
      const a=left[i],b=right[i];
      if(a===b)continue;
      if(!Array.isArray(a)||!Array.isArray(b)||a[0]!==b[0])return false;
      if(a[1]!==b[1]||a[3]!==b[3])f64=false;
      if(a[2]!==b[2]||a[4]!==b[4])f32=false;
    }
    // The cyclic comparison is exact only. Do not turn a reordered path
    // into a weaker tree or split verdict when either arithmetic model
    // disagrees. Ordinary non-cyclic verification retains both fallbacks.
    if(fast && (polygons || (f32 && f64)) && (f32 || f64)){
      if(flat===undefined)flat=flatPaths(source)??null;
      if(flat && flatPaths(output)){
        if(f32 && f64 && (visible??=hasInk(flat)))return 'static';
        // With double-precision drift keep the complete Cairo ladder.
        // resvg must independently confirm its parsed path data first.
        if(polygons && f32 && !f64)return 'resvg';
      }
    }
    if(polygons && (!f32 || !f64))return false;
    // These two outcomes do NOT prove equal floating-point execution.
    // They require additional renderer evidence in createGate.
    if(!f64 || (left.dependencies||right.dependencies) &&
       JSON.stringify(left.dependencies)!==JSON.stringify(right.dependencies))return 'split';
    if(!f32)return 'tree';
    return left.arithmetic||right.arithmetic?'arithmetic':'proof';
  }
  const check=output=>{
    const status=inspect(output);
    return status==='proof' || status==='arithmetic';
  };
  check.inspect=inspect;
  // Only a renderer-assisted proof may use this comparison. It cannot
  // substitute for inspect(): cyclic arcs may depend on the renderer's
  // approximation of the pen and a different float evaluation order.
  let eligible;
  check.assisted=output=>{
    if(!(eligible??=simplePaths(source)) || !simplePaths(output))return false;
    if(drawings[2]===undefined)drawings[2]=drawing(source,2);
    const left=drawings[2];
    if(!left)return false;
    const right=drawing(output,2);
    if(!right || left.length!==right.length)return false;
    let singles=true,doubles=true;
    for(let i=0;i<left.length;i++){
      const a=left[i],b=right[i];
      if(a===b)continue;
      if(!Array.isArray(a)||!Array.isArray(b)||a[0]!==b[0])return false;
      if(a[1]!==b[1] || a[3]!==b[3])doubles=false;
      if(a[2]!==b[2] || a[4]!==b[4])singles=false;
      // Matching printed coordinates alone can hide fine raster changes.
      // Require one consistent model across every endpoint and control.
      if(!singles && !doubles)return false;
    }
    // Do not infer Cairo equality from a cyclic match: even a changed
    // starting vertex can change coverage. Require the original order
    // and both binary64 evaluations, with no arc or stroke involved.
    return doubles && !left.includes('A') && inspect(output)==='tree'
      ?'double':'scene';
  };
  return check;
}
export function equivalent(source,output){return verifier(source)(output)}

export function features(source){
  const labels=[];
  if(/<g[\s/>]/.test(source))labels.push('group');
  if(/\s(?:transform|gradientTransform)\s*=/.test(source))labels.push('transform');
  if(/<(?:linear|radial)Gradient[\s/>]/.test(source))labels.push('gradient');
  return labels;
}

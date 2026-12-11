// Geometría de las capturas y puntos reales. No estima la respuesta académica.
((scope) => {
  'use strict';
  const inside = (p, r) => p.x >= r.x && p.y >= r.y && p.x <= r.x + r.width && p.y <= r.y + r.height;
  function purpleDots(image){
    const {data, width, height} = image, seen = new Uint8Array(width * height), dots = [];
    const purple = i => { const o = i * 4, r = data[o], g = data[o + 1], b = data[o + 2]; return b > 130 && r > 50 && r < b * 1.12 && g < r * .72 && g < b * .65; };
    for(let i = 0; i < seen.length; i++){
      if(seen[i] || !purple(i)) continue;
      const queue = [i]; seen[i] = 1;
      let minX = width, maxX = 0, minY = height, maxY = 0, sumX = 0, sumY = 0;
      for(let q = 0; q < queue.length; q++){
        const v = queue[q], x = v % width, y = Math.floor(v / width);
        minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); sumX += x; sumY += y;
        for(const next of [x > 0 ? v - 1 : -1, x + 1 < width ? v + 1 : -1, y > 0 ? v - width : -1, y + 1 < height ? v + width : -1]){
          if(next >= 0 && !seen[next] && purple(next)){ seen[next] = 1; queue.push(next); }
        }
      }
      const w = maxX - minX + 1, h = maxY - minY + 1, area = queue.length;
      if(w < 3 || h < 3 || w > 40 || h > 40 || w / h < .65 || w / h > 1.55 || area < 12 || area / (w * h) < .55) continue;
      dots.push({x: (sumX / area + .5) / width * 1000, y: (sumY / area + .5) / height * 1000});
    }
    return dots;
  }
  function inventory(domPoints, pixels, regions, viewport){
    const output = [];
    for(const point of [...domPoints, ...pixels]){
      if(!Number.isFinite(point.x) || !Number.isFinite(point.y) || !regions.some(region => inside(point, region))) continue;
      if(output.some(p => Math.hypot((p.x - point.x) * viewport.width / 1000, (p.y - point.y) * viewport.height / 1000) < 10)) continue;
      output.push({x: point.x, y: point.y, label: String(point.label || '').slice(0, 120)});
      if(output.length >= 60) break;
    }
    return output.sort((a, b) => a.y - b.y || a.x - b.x).map((p, i) => ({...p, id: 'H' + (i + 1)}));
  }
  function parsePoints(text){
    const points = [];
    for(const match of String(text || '').matchAll(/^\s*PUNTO\s*:\s*(.*?)\s*\|\s*(.+)$/gim)){
      const id = match[2].match(/\b(?:id\s*=\s*)?(H\d+)\b/i), xy = match[2].match(/\bx\s*=\s*(\d+(?:\.\d+)?)\s*[,;]?\s*y\s*=\s*(\d+(?:\.\d+)?)/i);
      points.push({label: match[1].trim(), ...(id ? {id: id[1].toUpperCase()} : xy ? {x: +xy[1], y: +xy[2]} : {})});
    }
    return points;
  }
  function choiceBox(text, viewport){
    const matches=[...String(text||'').matchAll(/^\s*CAJA\s*:\s*(\d{1,4})\s*,\s*(\d{1,4})\s*,\s*(\d{1,4})\s*,\s*(\d{1,4})\s*$/gim)];
    if(matches.length!==1)return null;
    const [x1,y1,x2,y2]=matches[0].slice(1).map(Number);
    const width=(x2-x1)*viewport.width/1000, height=(y2-y1)*viewport.height/1000;
    if(x2>1000||y2>1000||width<20||height<9||height>96||width<height)return null;
    return {left:x1*viewport.width/1000,top:y1*viewport.height/1000,width,height};
  }
  // Controles oscuros sobre el fondo neutro del cuestionario, en coordenadas de la captura.
  function quizRows(image, viewport, activity, anchors=[]){
    const {data,width,height}=image;
    const scale=width/viewport.width;
    if(!Number.isFinite(scale)||scale<=0)return [];
    const dark=new Uint8Array(width*height), ink=new Uint8Array(width*height), rings=[];
    for(let i=0;i<dark.length;i++){
      const p=i*4;
      dark[i]=Math.max(data[p],data[p+1],data[p+2])<122?1:0;
      ink[i]=3*data[p]+6*data[p+1]+data[p+2]<1220?1:0;
    }
    const pixel=(x,y)=>Math.round(y)*width+Math.round(x);
    const gray=(x,y)=>{
      const p=pixel(x,y)*4, lo=Math.min(data[p],data[p+1],data[p+2]), hi=Math.max(data[p],data[p+1],data[p+2]);
      return lo>=178&&hi-lo<=12?lo:0;
    };
    const angles=Array.from({length:16},(_,i)=>[Math.cos(i*Math.PI/8),Math.sin(i*Math.PI/8)]);
    const corners=[[-1,-1],[-1,1],[1,-1],[1,1]];
    const ringScore=(x,y,w,h,pixels=dark)=>angles.filter(([cx,cy])=>[.89,.96,1.03].some(f=>pixels[pixel(x+cx*w*.5*f,y+cy*h*.5*f)]>0)).length;
    const movedRing=(ring,x,y)=>({...ring,x,y,left:x-(ring.w-1)/2,top:y-(ring.h-1)/2});
    const contrastRing=(x,y,{w,h})=>{
      if(x-w/2<2||y-h/2<2||x+w/2>width-3||y+h/2>height-3)return 0;
      const shades=corners.map(([dx,dy])=>gray(x+dx*w*.58,y+dy*h*.58)).filter(Boolean);
      if(shades.length<3)return 0;
      const limit=Math.min(...shades)*10-280;
      return angles.filter(([dx,dy])=>[.82,.9,.98,1.06].some(radius=>{
        const p=pixel(x+dx*w*.5*radius,y+dy*h*.5*radius)*4;
        return data[p]*3+data[p+1]*6+data[p+2]<limit;
      })).length;
    };
    for(let i=0;i<dark.length;i++){
      if(dark[i]!==1)continue;
      const queue=[i];dark[i]=2;
      let left=i%width,right=left,top=Math.floor(i/width),bottom=top;
      for(let k=0;k<queue.length;k++){
        const index=queue[k], x=index%width,y=Math.floor(index/width);
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
        for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
          if(x+dx<0||x+dx>=width||y+dy<0||y+dy>=height)continue;
          const next=index+dy*width+dx;
          if(dark[next]===1){dark[next]=2;queue.push(next);}
        }
      }
      const w=right-left+1,h=bottom-top+1,x=(left+right)/2,y=(top+bottom)/2;
      if(w<13*scale||h<13*scale||w>32*scale||h>32*scale||Math.abs(w-h)>Math.min(w,h)*.22||left<4||right+4>=width||top<4||bottom+4>=height)continue;
      const border=ringScore(x,y,w,h);
      const shades=corners.map(([dx,dy])=>gray(x+dx*w*.54,y+dy*h*.54)).filter(Boolean);
      if(border<12||shades.length<3)continue;
      rings.push({x,y,w,h,left,top,shade:Math.max(...shades)});
    }
    const columns=[];
    for(const ring of rings.sort((a,b)=>a.y-b.y||a.x-b.x)){
      const column=columns.find(items=>Math.abs(items[0].x-ring.x)<=2.5*scale&&Math.abs(items[0].w-ring.w)<=3*scale&&ring.y-items.at(-1).y>=ring.h*1.15&&ring.y-items.at(-1).y<100*scale);
      if(column)column.push(ring);else columns.push([ring]);
    }
    const groups=columns.filter(column=>column.length>=2).map(column=>({
      column,
      twins:column.map(ring=>rings.find(other=>other.x-ring.x>=ring.w*.9&&other.x-ring.x<=ring.w*1.65&&
        Math.abs(other.y-ring.y)<=2*scale&&Math.abs(other.w-ring.w)<=3*scale))
    }));
    const weights=groups.map(group=>({group,matched:anchors.filter(anchor=>group.column.some((ring,index)=>
      group.twins[index]&&Math.abs(anchor.x/1000*width-ring.x)<=8*scale&&Math.abs(anchor.y/1000*height-ring.y)<=10*scale)).length}));
    const bestMatch=Math.max(0,...weights.map(item=>item.matched));
    const scoped=bestMatch?weights.filter(item=>item.matched===bestMatch).map(item=>item.group):groups;
    const inActivity=activity?scoped.filter(({column})=>column.some(ring=>inside({x:ring.x/width*1000,y:ring.y/height*1000},activity))):[];
    const source=inActivity.length?inActivity:scoped;
    let pairs=source.filter(group=>group.twins.filter(Boolean).length>=2);
    if(!pairs.length){
      // Si un icono tiene menos contraste o está unido al texto, no siempre es un
      // componente aislado. Busca el segundo borde en la misma posición en varias filas.
      const recovered=[];
      for(const {column} of source){
        const step=Math.max(1,scale), {w}=column[0];
        let best=null, conflicting=false;
        for(const direction of [-1,1])for(let gap=w*.94;gap<=w*1.7;gap+=step){
          const matches=column.map(ring=>{
            const x=ring.x+gap*direction;
            const options=[ring.y,ring.y-step,ring.y+step].map(y=>({y,score:contrastRing(x,y,ring)}));
            const fit=options.reduce((a,b)=>a.score>=b.score?a:b);
            return {ring:movedRing(ring,x,fit.y),score:fit.score};
          });
          const count=matches.filter(item=>item.score>=13).length;
          if(count<Math.max(2,Math.ceil(column.length*.6)))continue;
          const strength=matches.reduce((sum,item)=>sum+item.score,0);
          if(!best||count>best.count||count===best.count&&strength>best.strength){
            conflicting=Boolean(best&&count===best.count&&strength-best.strength<=2&&direction!==best.direction);
            best={matches,count,strength,direction};
          }else if(count===best.count&&best.strength-strength<=2&&direction!==best.direction)conflicting=true;
        }
        if(!best||conflicting)continue;
        const other=best.matches.map(item=>item.ring);
        const [left,right]=best.direction===1?[column,other]:[other,column];
        if(recovered.some(group=>Math.abs(group.column[0].x-left[0].x)<=4*scale&&Math.abs(group.column[0].y-left[0].y)<=4*scale))continue;
        recovered.push({column:left,twins:right});
      }
      pairs=recovered;
    }
    const preferred=pairs.length?pairs:source.filter(group=>!source.some(other=>other!==group&&group.column.every(ring=>other.twins.includes(ring))));
    if(preferred.length!==1)return [];
    const {column,twins}=preferred[0];
    const pairTemplate=twins.find(Boolean);
    const paired=Boolean(pairTemplate)&&twins.filter(Boolean).length>=2;
    if(!paired&&twins.some(Boolean))return [];
    let rows=column.map((ring,index)=>[ring,twins[index]]);
    if(paired){
      const template=column[twins.indexOf(pairTemplate)];
      const first=Math.max(template.h, column[0].y-96*scale), last=Math.min(height-template.h,column.at(-1).y+96*scale);
      const recover=(base,y)=>movedRing(base,base.x,y);
      const recoveredScore=(base,y)=>{
        const clearCorners=[[-1,-1],[-1,1],[1,-1],[1,1]].filter(([dx,dy])=>!ink[pixel(base.x+dx*base.w*.56,y+dy*base.h*.56)]).length;
        return clearCorners>=2?ringScore(base.x,y,base.w,base.h,ink):0;
      };
      rows=rows.map(([ring,twin])=>[ring,twin||movedRing(pairTemplate,ring.x+pairTemplate.x-template.x,ring.y)]);
      for(let y=Math.ceil(first);y<=last;y++){
        if(rows.some(([ring])=>Math.abs(ring.y-y)<template.h*1.15))continue;
        const inBox=bestMatch||!inActivity.length||inside({x:template.x/width*1000,y:y/height*1000},activity);
        if(!inBox)continue;
        const score=offset=>Math.min(...[template,pairTemplate].map(ring=>Math.max(
          recoveredScore(ring,y+offset),contrastRing(ring.x,y+offset,ring))));
        if(score(0)<14)continue;
        const offsets=[0,1,2,3,4].filter(offset=>y+offset<=last);
        const best=offsets.reduce((a,b)=>score(b)>score(a)?b:a,0);
        const center=y+best;
        rows.push([recover(template,center),recover(pairTemplate,center)]);
      }
      rows.sort(([a],[b])=>a.y-b.y);
    }
    const normalized=(left,top,w,h)=>({x:left/width*1000,y:top/height*1000,width:w/width*1000,height:h/height*1000});
    let vfRight=width-3;
    if(paired&&inActivity.length){
      vfRight=Math.min(vfRight,Math.round((activity.x+activity.width)*width/1000)-3);
    }else if(paired){
      // Toda la columna comparte margen. Los caracteres de una fila no deben acortarla.
      vfRight=Math.max(...rows.map(([ring,twin])=>{
        const start=Math.ceil(twin.left+twin.w);
        let edge=start;
        const shade=gray(start,ring.top-3);
        while(edge<width-3&&shade&&Math.abs(gray(edge,ring.top-3)-shade)<=16)edge++;
        return Math.max(edge,Math.min(width-3,start+160*scale));
      }));
    }
    return rows.map(([ring,twin],index)=>{
      const control=normalized(ring.left,ring.top,ring.w,ring.h);
      if(paired){
        const next=rows[index+1]?.[0], left=Math.max(0,ring.left-3),top=Math.max(0,ring.top-4*scale);
        const bottom=Math.min(height,next?next.top-5*scale:ring.top+ring.h+5*scale);
        return {id:'S'+(index+1),control,yes:normalized(twin.left,twin.top,twin.w,twin.h),
          row:normalized(left,top,Math.max(twin.left+twin.w+1,vfRight)-left,Math.max(ring.h,bottom-top))};
      }
      // Encierra una sola línea. El borde derecho sigue el fondo de la fila.
      let right=ring.left;
      for(const offset of [2,3,4,5]){
        const scanY=ring.top-offset;
        let edge=Math.round(ring.x+ring.w);
        while(edge<width-2&&Math.abs(gray(edge,scanY)-ring.shade)<=16)edge++;
        right=Math.max(right,edge);
      }
      const rowWidth=Math.max(right-ring.left,Math.min(width-ring.left,220*scale));
      return {id:'S'+(index+1),control,row:normalized(ring.left,ring.top,rowWidth,ring.h)};
    });
  }
  // Reúne las afirmaciones sin reemplazar una lista parcial por otra lista parcial.
  function mergeVFRows(screen, statements, viewport){
    const entries=screen.map(anchor=>({anchor,id:anchor.id,y:(anchor.control.y+anchor.control.height/2)*viewport.height/1000}));
    for(const statement of statements){
      const {rect}=statement;
      if(!rect||rect.height<=0||rect.width<=0)continue;
      const matching=entries.filter(entry=>{
        if(!entry.anchor||entry.statement)return false;
        const left=entry.anchor.control, right=entry.anchor.yes;
        if(statement.controls&&right){
          const [a,b]=statement.controls;
          return Math.abs((left.x+left.width/2)*viewport.width/1000-a.x)<=9&&Math.abs((right.x+right.width/2)*viewport.width/1000-b.x)<=9&&Math.abs(entry.y-a.y)<=8;
        }
        const x=left.x*viewport.width/1000, end=right?(right.x+right.width)*viewport.width/1000:x;
        return end>=rect.left-12&&x<=rect.left+rect.width&&entry.y>=rect.top-3&&entry.y<=rect.top+rect.height+3;
      });
      if(matching.length===1){matching[0].statement=statement;continue;}
      if(!matching.length)entries.push({id:statement.id,y:rect.top+Math.min(rect.height/2,14),statement});
    }
    return entries.sort((a,b)=>a.y-b.y);
  }
  function changedFrame(before, after){
    if(!before.length||before.length!==after.length)return false;
    let changed=0;
    for(let i=0;i<before.length;i+=4){
      if(Math.abs(before[i]-after[i])+Math.abs(before[i+1]-after[i+1])+Math.abs(before[i+2]-after[i+2])>85)changed++;
    }
    return changed>=Math.max(10,before.length/4*.006);
  }
  function screenSelections(text, rows){
    const selections=new Map(), conflicts=new Set();
    for(const match of String(text||'').matchAll(/^\s*(MARCA|RESPUESTA|VF)\s*:\s*\[?(S\d+)\]?(?:\s*(?:=>?|→|:)\s*(VERDADERO|FALSO|CERT|FALS|V|F)\b)?(?=\s|[|.,;]|$)/gim)){
      const row=rows.find(item=>item.id===match[2].toUpperCase());
      const truth=match[3]?/^(V|CERT)/i.test(match[3]):null;
      if(!row||Boolean(row.yes)!==(truth!==null))continue;
      if(selections.has(row.id)&&selections.get(row.id).truth!==truth)conflicts.add(row.id);
      selections.set(row.id,{row,truth});
    }
    return [...selections.values()].filter(({row})=>!conflicts.has(row.id));
  }
  function bindPoints(points, hotspots, viewport){
    const used = new Set(), mapped = [], rejected = [];
    points.forEach((point, index) => {
      let target = point.id ? hotspots.find(h => h.id === point.id) : null;
      if(!point.id && Number.isFinite(point.x) && Number.isFinite(point.y)){
        const near = hotspots.map(h => ({h, d: Math.hypot((h.x - point.x) * viewport.width / 1000, (h.y - point.y) * viewport.height / 1000)})).filter(p => p.d <= 18).sort((a, b) => a.d - b.d);
        if(near.length === 1 || near.length > 1 && near[1].d - near[0].d >= 8) target = near[0].h;
      }
      if(!target || used.has(target.id)){ rejected.push(index + 1); return; }
      used.add(target.id); mapped.push({...point, target, number: index + 1});
    });
    return {mapped, rejected};
  }
  function verifiedPoints(first, second, hotspots, requested=[]){
    const key=text=>String(text||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/[.!?;:,]/g,'').replace(/\s+/g,' ').trim();
    const byName=(items,name)=>items.filter(item=>key(item.label)===key(name));
    const names=requested.length?requested:[...new Map(first.map(item=>[key(item.label),item.label])).values()];
    const candidates=names.map((label,index)=>{
      const actual=byName(hotspots,label), a=byName(first,label), b=byName(second,label);
      const id=actual.length===1?actual[0].id:a.length===1&&b.length===1&&a[0].id&&a[0].id===b[0].id?a[0].id:null;
      return {label,number:index+1,target:id?hotspots.find(point=>point.id===id):null};
    });
    const mapped=candidates.filter(item=>item.target&&candidates.filter(other=>other.target?.id===item.target.id).length===1);
    return {mapped,rejected:candidates.filter(item=>!mapped.includes(item)).map(item=>item.number),labels:names};
  }
  function drawingPreview(mapped, regions, viewport){
    const points=mapped.map(({target,number})=>({x:target.x,y:target.y,number}));
    if(!points.length||!viewport?.width||!viewport.height||points.some(p=>!inside(p,{x:0,y:0,width:1000,height:1000})))return null;
    const covering=regions.filter(region=>points.every(point=>inside(point,region))).sort((a,b)=>a.width*a.height-b.width*b.height)[0];
    const axis=(key, size, minSize)=>{
      const coordinates=points.map(point=>point[key]), low=Math.min(...coordinates), high=Math.max(...coordinates);
      const regionSize=covering?covering[size]:0;
      const length=Math.min(1000,Math.max(minSize,regionSize*.62,high-low+Math.max(minSize*.48,regionSize*.28)));
      const start=Math.max(0,Math.min(1000-length,(low+high-length)/2));
      return [start,length];
    };
    const [x,width]=axis('x','width',Math.min(1000,190*1000/viewport.width));
    const [y,height]=axis('y','height',Math.min(1000,165*1000/viewport.height));
    const crop={x,y,width,height};
    const aspect=width*viewport.width/(height*viewport.height), previewWidth=280, previewHeight=previewWidth/aspect;
    const clamp=(value,length)=>Math.max(12,Math.min(length-12,value));
    const pins=points.map(point=>({number:point.number,x:(point.x-x)/width*previewWidth,y:(point.y-y)/height*previewHeight}));
    const occupied=[];
    const offsets=[[0,0],[26,-24],[-26,-24],[26,24],[-26,24],[0,-35],[0,35],[44,0],[-44,0],[52,-26],[-52,-26],[52,26],[-52,26]];
    for(const pin of pins){
      const candidates=offsets.map(([dx,dy])=>({x:clamp(pin.x+dx,previewWidth),y:clamp(pin.y+dy,previewHeight)}));
      const collision=(candidate,others)=>others.some(other=>Math.hypot(candidate.x-other.x,candidate.y-other.y)<27);
      const away=candidates.find(candidate=>!collision(candidate,occupied)&&!collision(candidate,pins.filter(other=>other!==pin)));
      const label=away||candidates.find(candidate=>!collision(candidate,occupied))||candidates[0];
      occupied.push(label);
      pin.lx=label.x;pin.ly=label.y;
    }
    return {crop,aspect,pins:pins.map(pin=>({number:pin.number,x:pin.x/previewWidth*100,y:pin.y/previewHeight*100,lx:pin.lx/previewWidth*100,ly:pin.ly/previewHeight*100}))};
  }
  // Transformación de un rectángulo de iframe al viewport superior (incluye escala CSS).
  function frameRect(rect, frame, client){
    const sx = frame.width / client.width, sy = frame.height / client.height;
    return {left: frame.left + rect.left * sx, top: frame.top + rect.top * sy, width: rect.width * sx, height: rect.height * sy};
  }
  function anchor(point, region, viewport){
    const x = point.x / 1000 * viewport.width, y = point.y / 1000 * viewport.height;
    return {u: (x - region.left) / region.width, v: (y - region.top) / region.height};
  }
  const position = (a, rect) => ({x: rect.left + a.u * rect.width, y: rect.top + a.v * rect.height});
  const sameRect = (a, b, tolerance = 1) => !!(a && b) && ['left','top','width','height'].every(key => Number.isFinite(a[key]) && Number.isFinite(b[key]) && Math.abs(a[key] - b[key]) <= tolerance);
  function darkFill(image, rect){
    if(!rect || !['left','top','width','height'].every(k => Number.isFinite(rect[k])) || rect.width <= 0 || rect.height <= 0) return null;
    const x = (rect.left + rect.width / 2) / 1000 * image.width, y = (rect.top + rect.height / 2) / 1000 * image.height;
    const rx = rect.width / 2000 * image.width, ry = rect.height / 2000 * image.height;
    if(rx < 4 || ry < 4 || rx > image.width / 12 || ry > image.height / 8 || x-rx < 0 || y-ry < 0 || x+rx >= image.width || y+ry >= image.height) return null;
    let dark = 0, total = 0;
    for(let dy = -Math.ceil(ry); dy <= ry; dy++) for(let dx = -Math.ceil(rx); dx <= rx; dx++){
      const radius = Math.hypot(dx/rx,dy/ry); if(radius < .58 || radius > .78) continue;
      const i = (Math.floor(y+dy) * image.width + Math.floor(x+dx)) * 4;
      if(image.data[i+3] < 200) continue;
      total++; if(Math.max(image.data[i],image.data[i+1],image.data[i+2]) < 95) dark++;
    }
    return total >= 12 ? dark/total : null;
  }
  function readVFPairs(image, pairs){
    return pairs.map(pair => {
      const no = darkFill(image,pair.no), yes = darkFill(image,pair.yes);
      const value = no === null || yes === null ? null : yes > .65 && no < .35 ? true : no > .65 && yes < .35 ? false : null;
      return {id: pair.id, value};
    });
  }
  function readChoices(image,choices){return choices.map(choice=>{const fill=darkFill(image,choice.rect);return{id:choice.id,value:fill===null?null:fill>.65?true:fill<.35?false:null};});}
  function dragPairs(text, viewport){
    const overlaps = (a,b) => Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>3 &&
      Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>3;
    const box = coords => {
      const [x,y,right,bottom] = coords.split(',').map(Number);
      if(x<0 || y<0 || right>1000 || bottom>1000) return null;
      const width=(right-x)*viewport.width/1000, height=(bottom-y)*viewport.height/1000;
      if(width<14 || height<12 || width>viewport.width*.6 || height>viewport.height*.4) return null;
      return {x:x*viewport.width/1000,y:y*viewport.height/1000,width,height};
    };
    const pairs = [];
    for(const line of String(text || '').split('\n')){
      const match = line.match(/^\s*ARRASTRE\s*:\s*([^|]{1,160})\|\s*((?:\d{1,4}\s*,\s*){3}\d{1,4})\s*=>\s*((?:\d{1,4}\s*,\s*){3}\d{1,4})\s*$/i);
      if(!match?.[1].trim()) continue;
      const source=box(match[2]), target=box(match[3]);
      if(source && target && !overlaps(source,target)) pairs.push({label:match[1].trim(),source,target});
    }
    return pairs.filter(pair => !pairs.some(other => other!==pair &&
      [pair.source,pair.target].some(rect => [other.source,other.target].some(occupied => overlaps(rect,occupied)))));
  }
  const exported = {inside, purpleDots, inventory, parsePoints, choiceBox, quizRows, mergeVFRows, changedFrame, screenSelections, bindPoints, verifiedPoints, drawingPreview, frameRect, anchor, position, sameRect, darkFill, readVFPairs,readChoices,dragPairs};
  scope.MiEstudioVisual = exported;
  if(typeof module !== 'undefined' && module.exports) module.exports = exported;
})(globalThis);

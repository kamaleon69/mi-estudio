((scope)=>{
  const sources=['moodle','classroom','electude'];
  const statuses=['pending','missing','submitted','graded'];
  const time=value=>Number.isSafeInteger(value)&&value>0?value:0;
  const string=(value,max=500)=>typeof value==='string'?value.slice(0,max):'';
  const id=value=>typeof value==='string'&&/^[\w.:-]{1,150}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value)?value:'';
  const array=value=>Array.isArray(value)?value:[];
  const same=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
  function link(value){
    let url;
    try{url=new URL(value);}catch{return '';}
    if(url.protocol!=='https:'||url.username||url.password||url.href.length>2500)return '';
    const query=new URLSearchParams();
    for(const key of ['id','cmid','courseid']){
      const val=url.searchParams.get(key);
      if(/^\d{1,20}$/.test(val||''))query.set(key,val);
    }
    url.search=query.toString();
    url.hash='';
    return url.href;
  }
  function platform(value){
    if(!value||!time(value.at)||!Array.isArray(value.tasks))return null;
    return {
      at:value.at,
      tasks:value.tasks.filter(task=>id(task?.id)).map(task=>({
        id:task.id,title:string(task.title),course:string(task.course),due:time(task.due)||null,
        dueText:string(task.dueText,100),status:statuses.includes(task.status)?task.status:'',
        late:task.late===true,grade:string(task.grade,30),url:link(task.url),kind:string(task.kind,100),action:string(task.action,100)
      })),
      courses:array(value.courses).filter(course=>id(course?.id)||Number.isSafeInteger(course?.id)).map(course=>({
        id:String(course.id),name:string(course.name),url:link(course.url)
      }))
    };
  }
  function capture({data={},manual=[],hidden=[],over={}}={}){
    const entries=array(manual).filter(task=>id(task?.id)).map(task=>[task.id,{
      id:task.id,title:string(task.title),due:time(task.due)||null,note:string(task.note,8000),done:task.done===true,url:link(task.url)
    }]);
    return {
      version:1,
      platforms:Object.fromEntries(sources.map(source=>[source,platform(data[source])])),
      manual:ordered(entries),
      hidden:ordered([...hidden].filter(id).map(key=>[key,true])),
      over:ordered(Object.entries(over).filter(([key,value])=>id(key)&&value==='submitted'))
    };
  }
  function ordered(entries){
    return Object.fromEntries(entries.sort(([a],[b])=>a<b?-1:a>b?1:0));
  }
  function parse(raw){
    if(typeof raw!=='string')throw new Error('Formato de sincronización inválido.');
    const value=JSON.parse(raw);
    if(value?.version!==1||!value.platforms||!value.manual||!value.hidden||!value.over)throw new Error('Formato de sincronización incompatible.');
    return capture({data:value.platforms,manual:Object.values(value.manual),hidden:Object.keys(value.hidden),over:value.over});
  }
  function mergeEntries(remote,previous,local){
    const entries=new Map(Object.entries(remote));
    for(const key of new Set([...Object.keys(previous),...Object.keys(local)])){
      const before=Object.hasOwn(previous,key)?previous[key]:undefined;
      const after=Object.hasOwn(local,key)?local[key]:undefined;
      if(same(before,after))continue;
      if(after===undefined)entries.delete(key);
      else entries.set(key,after);
    }
    return ordered([...entries]);
  }
  function merge(remote,previous,local){
    const platforms={...remote.platforms};
    for(const source of sources){
      const candidate=local.platforms[source], current=platforms[source];
      if(candidate&&!same(previous.platforms[source],candidate)&&(!current||candidate.at>=current.at))platforms[source]=candidate;
    }
    return {version:1,platforms,manual:mergeEntries(remote.manual,previous.manual,local.manual),
      hidden:mergeEntries(remote.hidden,previous.hidden,local.hidden),over:mergeEntries(remote.over,previous.over,local.over)};
  }
  function serialize(state){
    const raw=JSON.stringify(state);
    if(new TextEncoder().encode(raw).length>750000)throw Object.assign(new Error('La lista supera el límite para sincronizar. Tus tareas siguen en este dispositivo.'),{code:'sync/too-large'});
    return raw;
  }
  scope.MiEstudioAccountSync={sources,capture,parse,merge,same,serialize};
  if(typeof module!=='undefined'&&module.exports)module.exports=scope.MiEstudioAccountSync;
})(globalThis);

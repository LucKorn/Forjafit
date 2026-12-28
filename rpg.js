export const num = v => Number.isFinite(Number(v)) ? Math.max(0,Number(v)) : 0;
export const dateKey = (v = Date.now()) => {
  const d = new Date(v); if (!Number.isFinite(d.getTime())) return '';
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
};
const valid = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d+'T12:00:00Z')) && new Date(d+'T12:00:00Z').toISOString().slice(0,10)===d;
export const weekKey = d => { const a=new Date(d+'T12:00:00Z'); a.setUTCDate(a.getUTCDate()-(a.getUTCDay()+6)%7); return a.toISOString().slice(0,10); };
export const goalSettings = data => ({
  workouts:Math.max(1,Math.min(14,Math.round(num(data?.goal)||4))),
  cardio:Math.max(1,Math.min(1200,Math.round(num(data?.cardioGoal)||150))),
});
export const threshold = l => 50*(l-1)*l;
export const level = v => Math.floor((1+Math.sqrt(1+8*num(v)/100))/2);
export const levelProgress = v => { const l=level(v);return 100*(num(v)-threshold(l))/(threshold(l+1)-threshold(l)); };
export const rank = l => l>=51?'Lenda da Forja':l>=41?'Mestre da Forja':l>=31?'Elite':l>=21?'Titã':l>=11?'Guerreiro de Ferro':l>=6?'Aprendiz de Ferro':'Recruta';
export const isDone = s => s?.done===true || s?.completed===true;
export const sessionSeconds = x => num(x.elapsedSec??x.durationSeconds??x.seconds??num(x.durationMin??x.min)*60);
export function rpgStats(data,now=Date.now()){
  const days=new Map(),weeks=new Map(),months=new Map(),records=new Map(),awards=new Map(),seen=new Set();
  let strength=0,cardio=0,discipline=0,evolution=0,sets=0,km=0,seconds=0,climb=0,prs=0,workouts=0;
  const events=[...(data?.history||[]).map(x=>({x,k:x.type==='cardio'?'c':'w'})),...(data?.bodyHistory||[]).map(x=>({x,k:'m'}))]
    .map(a=>({...a,d:valid(a.x.date)?a.x.date:dateKey(a.x.timestamp??NaN)})).filter(a=>valid(a.d))
    .sort((a,b)=>a.d.localeCompare(b.d)||num(a.x.startedAt??a.x.start??a.x.timestamp)-num(b.x.startedAt??b.x.start??b.x.timestamp));
  for(const {x,k,d} of events){
    const key=k+':'+(x.runId||x.id||JSON.stringify(x));if(seen.has(key))continue;seen.add(key);
    const week=weekKey(d),month=d.slice(0,7),day=days.get(d)||{w:0,c:0},w=weeks.get(week)||{w:0,c:0,m:false},mo=months.get(month)||new Set();
    let points=0,detail=[];const add=(label,n)=>{if(n>0){points+=n;detail.push([label,n]);}};
    if(k==='w'){
      const ex=Array.isArray(x.exercises)?x.exercises:[],all=ex.flatMap(e=>Array.isArray(e.sets)?e.sets:[]),done=all.filter(isDone);
      if(!done.length)continue;workouts++;sets+=done.length;seconds+=sessionSeconds(x);
      let hits=0;for(const e of ex){if(e.isIsometric||e.type==='time')continue;const name=String(e.name||'').trim().toLowerCase();if(!name)continue;
        const best=Math.max(0,...(e.sets||[]).filter(s=>isDone(s)&&num(s.reps??s.rep)>0).map(s=>num(String(s.weight??s.kg??0).replace(',','.'))*(1+num(s.reps??s.rep)/30)));
        if(best>0){const old=records.get(name);if(old&&best>old*1.001)hits++;records.set(name,Math.max(old||0,best));}}
      prs+=hits;add('Treino concluído',50);add('Séries realizadas',Math.min(60,done.length*2));if(done.length===all.length)add('Ficha completa',20);add('Recordes pessoais',Math.min(45,hits*15));
      const cap=Math.max(0,200-day.w);if(points>cap){detail.push(['Limite diário',cap-points]);points=cap;}day.w+=points;strength+=points;w.w++;mo.add(d);
    }else if(k==='c'){
      const min=sessionSeconds(x)/60;if(!min)continue;km+=num(x.distanceKm??x.km);seconds+=min*60;climb+=num(x.elevationGain);
      const rate=x.mode==='run'||/corrida/i.test(x.activityType||x.workoutName||'')?50:40;add('Cardio realizado',Math.min(100,Math.floor(min*rate/30)));
      const cap=Math.max(0,100-day.c);if(points>cap){detail.push(['Limite diário',cap-points]);points=cap;}day.c+=points;cardio+=points;w.c+=min;mo.add(d);
    }else if(!w.m){w.m=true;add('Avaliação semanal',10);evolution+=points;}
    days.set(d,day);weeks.set(week,w);months.set(month,mo);awards.set(x.id||key,{points,detail});
  }
  for(const w of weeks.values())if(w.w>=3||w.c>=150)discipline+=100;
  for(const m of months.values())if(m.size>=12)discipline+=300;
  const total=strength+cardio+discipline+evolution,lv=level(total),goals=goalSettings(data),current=weeks.get(weekKey(dateKey(now)))||{w:0,c:0};
  let regular=0;for(let i=0;i<4;i++){const a=new Date(now);a.setDate(a.getDate()-7*i);const w=weeks.get(weekKey(dateKey(a)))||{w:0,c:0};regular+=Math.min(1,Math.max(w.w/goals.workouts,w.c/goals.cardio))*25;}
  return {total,lv,next:threshold(lv+1)-total,progress:levelProgress(total),strength,cardio,discipline,evolution,current,regular,awards,workouts,sets,km,seconds,climb,prs,weeks:[...weeks.values()].filter(w=>w.w>=3||w.c>=150).length};
}
export const achievements = s => [
 ['Primeira Forja',s.workouts,1,'treinos'],['Disciplina',s.weeks,4,'semanas'],['Homem de Ferro',s.workouts,100,'treinos'],['Explorador',s.km,50,'km'],['Superação',s.prs,10,'recordes'],['Imparável',s.weeks,12,'semanas'],['Montanhista',s.climb,1000,'m'],['Dedicação',s.seconds/3600,100,'h'],['Lenda',s.workouts,500,'treinos']
];

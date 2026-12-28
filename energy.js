export const INTENSITIES = {
  bodyweight:{label:'Leve / peso corporal',met:3},
  moderate:{label:'Moderada / convencional',met:3.5},
  circuit:{label:'Circuito / superséries',met:5.8},
  intense:{label:'Intensa',met:6},
};
export function estimateStrength(seconds,weight,intensity){
  const kg=Number(String(weight).replace(',','.')),t=INTENSITIES[intensity];
  if(!t||!Number.isFinite(kg)||kg<20||kg>400||!Number.isFinite(seconds)||seconds<1||seconds>86400)return null;
  return {method:'MET-strength-v1',intensity,met:t.met,weightKg:kg,activeKcal:Math.round((t.met-1)*kg*seconds/3600),totalKcal:Math.round(t.met*kg*seconds/3600)};
}

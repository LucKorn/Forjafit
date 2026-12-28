import React,{useState,useRef,useEffect} from 'react';
import {TouchableOpacity,Text,StyleSheet,View} from 'react-native';
import {Play,Square,Check} from 'lucide-react-native';
import {useThemeStyles} from './Theme';
import {triggerLightTap as triggerShortBeep,triggerRestFinishedFeedback as triggerTimerDone} from './feedback';
export default function IsometricTimer({targetSeconds,done,locked,onActiveChange,onComplete}){
  const {styles,colors}=useThemeStyles(makeStyles),target=Math.max(1,Math.min(3600,parseInt(targetSeconds,10)||45));
  const [phase,setPhase]=useState('idle'),[left,setLeft]=useState(target);
  const deadline=useRef(0),start=useRef(0),completed=useRef(false),callback=useRef({onComplete,onActiveChange});
  callback.current={onComplete,onActiveChange};
  const finish=sec=>{if(completed.current)return;completed.current=true;setPhase('idle');callback.current.onActiveChange?.(false);callback.current.onComplete?.(sec);};
  useEffect(()=>{if(phase==='idle')return;const tick=()=>{const remain=Math.max(0,Math.ceil((deadline.current-Date.now())/1000));setLeft(remain);if(remain>0)return;
    if(phase==='prep'){start.current=Date.now();deadline.current=start.current+target*1000;setPhase('running');setLeft(target);triggerShortBeep();}
    else {triggerTimerDone();finish(target);}};
    const i=setInterval(tick,150);tick();return()=>clearInterval(i);
  },[phase,target]);
  const press=()=>{if(locked)return;if(done){onComplete?.(0);return;}if(phase==='idle'){completed.current=false;deadline.current=Date.now()+3000;setLeft(3);setPhase('prep');onActiveChange?.(true);triggerShortBeep();}
    else if(phase==='prep'){setPhase('idle');onActiveChange?.(false);setLeft(target);}else finish(Math.max(1,Math.min(target,Math.round((Date.now()-start.current)/1000))));};
  const label=done?'Concluído':phase==='prep'?'Prepare-se: '+left+'s':phase==='running'?'Segurando: '+left+'s (encerrar)':'Iniciar '+target+'s';
  return <TouchableOpacity disabled={locked} style={[styles.btn,done&&styles.done,locked&&{opacity:0.4}]} onPress={press}>{phase==='running'&&<View style={[styles.fill,{width:Math.max(0,Math.min(100,(target-left)/target*100))+'%'}]}/>}
    {done?<Check size={15} color={colors.green}/>:phase==='idle'?<Play size={14} color={colors.orange}/>:<Square size={14} color={colors.orange}/>}<Text style={[styles.label,done&&{color:colors.green}]}>{label}</Text></TouchableOpacity>;
}
const makeStyles=c=>StyleSheet.create({btn:{flex:1,height:40,backgroundColor:c.orangeDim,borderWidth:1,borderColor:c.orangeBorder,borderRadius:10,flexDirection:'row',alignItems:'center',justifyContent:'center',gap:8,overflow:'hidden'},done:{backgroundColor:c.greenDim,borderColor:c.green},fill:{position:'absolute',left:0,top:0,bottom:0,backgroundColor:c.orangeBorder},label:{color:c.text,fontSize:13,fontWeight:'800'}});

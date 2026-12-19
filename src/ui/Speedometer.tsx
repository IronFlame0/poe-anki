import { MAX_SPEED, SPEED_STEP, target } from '../load';
import './speed.css';

type Props={speed:number; busy?:boolean; change?:(value:number)=>void};
export function Speedometer({speed,busy,change}:Props){
  return <div class="mem-gauge">
    <svg viewBox="0 0 360 193" aria-hidden="true">
      <path d="M12 174 A168 168 0 0 1 348 174" stroke="#967446" fill="#171110"/>
      <path d="M34 174 A146 146 0 0 1 253 47.56" fill="none" stroke="#d9ae67" strokeWidth="3"/>
      <path d="M253 47.56 A146 146 0 0 1 326 174" fill="none" stroke="#c44934" strokeWidth="3"/>
      {Array.from({length:61},(_,i)=>{
        const a=i*3-90, rad=a*Math.PI/180;
        return <g key={i}>
          <path transform={`rotate(${a} 180 174)`} d={'M180 12v'+(i%10?i%5?5:9:14)} stroke={i>40?'#d9644d':'#deb977'} strokeWidth={i%10?1:2}/>
          {i%10===0&&<text x={180+118*Math.sin(rad)} y={174-118*Math.cos(rad)} textAnchor="middle" fontSize="18" fill={i===20?'#ffd682':'#e8dccc'}>{i*5}</text>}
        </g>;
      })}
      <path transform={`rotate(${speed*0.6-90} 180 174)`} d="M180 34L186 174L180 187L174 174Z" fill="#bf3927" stroke="#ffd18a"/>
      <circle cx="180" cy="174" r="9" fill="#271916" stroke="#cea466" strokeWidth="3"/>
    </svg>
    <div>
      {change&&<button type="button" aria-label="Снизить скорость" disabled={busy||!speed} onClick={()=>change(Math.max(0,speed-SPEED_STEP))}>−</button>}
      <output>{speed}%</output>
      {change&&<button type="button" aria-label="Повысить скорость" disabled={busy||speed>=MAX_SPEED} onClick={()=>change(Math.min(MAX_SPEED,speed+SPEED_STEP))}>+</button>}
    </div>
    {speed?'До '+target(speed)+' новых карточек в день':'Только повторения'}
  </div>;
}

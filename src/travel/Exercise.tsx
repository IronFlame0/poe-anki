import { kinds, type Exercise } from './phrases';

export function Question({card, shown, reverse, listen}: {
  card:Exercise, shown:boolean, reverse:boolean, listen:(text:string)=>void
}) {
  const {kind,en,ru,note,example,frame,prompt} = card;
  const translate = reverse || kind === 'pattern';
  const audio = kind === 'audio';
  return <>
    <div class="task">{kinds[kind]}</div>
    {audio ? <h1>{shown ? en : 'Что вы услышали?'}</h1> :
      prompt ? <><h2 lang="en">{prompt}</h2><p>Ответьте по-английски</p><h1>{ru}</h1></> :
      <h1 lang={translate?'ru':'en'}>{translate ? ru : en}</h1>}
    {frame && !shown && <p lang="en">{frame}</p>}
    {shown && <p lang={translate || prompt?'en':'ru'}>{translate || prompt ? en : ru}</p>}
    {prompt && !shown ? <button onClick={()=>listen(prompt)}>Послушать вопрос</button> :
      (!translate || shown) && <button onClick={()=>listen(en)}>{audio && !shown ? 'Прослушать фразу' : 'Послушать'}</button>}
    {shown && note && <aside>{note}</aside>}
    {shown && example && <aside>
      <button onClick={()=>listen(example[0])}><span lang="en">{example[0]}</span> · Слушать</button>
      {example[1]}
    </aside>}
  </>;
}

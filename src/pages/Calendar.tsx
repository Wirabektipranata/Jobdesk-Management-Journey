import {useState} from 'react';
import type {FormEvent} from 'react';
import {ChevronLeft,ChevronRight,Plus,Trash2} from 'lucide-react';
import {PageHead,Modal,Empty} from '../components/ui';
import {todayWib,monthGrid,shiftMonth,isManager,errorMessage,agendaReminderMinutes} from '../services/domain';
import type {Workspace,Profile,Agenda,AgendaDraft} from '../services/domain';
import {saveAgenda,removeAgenda} from '../services/data';
function AgendaEditor({item,day,data,profile,onClose,refresh}:{item:Agenda|null;day:string;data:Workspace;profile:Profile;onClose:()=>void;refresh:()=>Promise<void>}){
  const [draft,setDraft]=useState<AgendaDraft>(item?{
    title:item.title,date:item.date,time:item.time.slice(0,5),location:item.location,
    pic_id:item.pic_id,reminder_minutes:item.reminder_minutes??null,
  }:{
    title:'',date:day,time:'09:00',location:'',pic_id:null,reminder_minutes:null,
  });
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');

  async function run(fn:()=>Promise<void>){
    if(busy)return;
    setBusy(true);
    setError('');
    try{
      await fn();
      onClose();
      await refresh();
    }catch(e){
      setError(errorMessage(e));
    }finally{
      setBusy(false);
    }
  }

  function submit(e:FormEvent){
    e.preventDefault();
    void run(()=>saveAgenda(profile,draft,item??undefined));
  }

  return <Modal title={item?'Edit agenda':'New agenda'} onClose={onClose}>
    <form onSubmit={submit}>
      <label>Title<input required maxLength={200} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})}/></label>
      <div className="formgrid">
        <label>Date<input required type="date" value={draft.date} onChange={e=>setDraft({...draft,date:e.target.value})}/></label>
        <label>Time WIB<input required type="time" value={draft.time} onChange={e=>setDraft({...draft,time:e.target.value})}/></label>
      </div>
      <label>Location<input value={draft.location} onChange={e=>setDraft({...draft,location:e.target.value})}/></label>
      <label>PIC<select value={draft.pic_id??''} onChange={e=>{
        const pic_id=e.target.value||null;
        setDraft({...draft,pic_id,reminder_minutes:pic_id?draft.reminder_minutes:null});
      }}>
        <option value="">Shared agenda</option>
        {data.members.filter(m=>m.is_active||m.id===item?.pic_id).map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select></label>
      <label>Pengingat untuk PIC<select disabled={!draft.pic_id} value={draft.reminder_minutes??''} onChange={e=>{
        const selected=agendaReminderMinutes.find(minutes=>String(minutes)===e.target.value);
        setDraft({...draft,reminder_minutes:selected??null});
      }}>
        <option value="">Tanpa pengingat</option>
        {agendaReminderMinutes.map(minutes=><option key={minutes} value={minutes}>{minutes} menit sebelum agenda</option>)}
      </select></label>
      {draft.reminder_minutes!=null&&<p className="small">Pengingat dikirim melalui kanal Gmail dan WhatsApp yang aktif untuk PIC ini.</p>}
      {error&&<p role="alert" className="errorbox">{error}</p>}
      <div className="spread">
        {item?<button type="button" className="red" disabled={busy} onClick={()=>{
          if(confirm('Hapus agenda?'))void run(()=>removeAgenda(profile,item));
        }}><Trash2 size={15}/> Delete</button>:<span/>}
        <button className="primary" disabled={busy}>{busy?'Saving…':'Save agenda'}</button>
      </div>
    </form>
  </Modal>;
}
export default function Calendar({data,profile,refresh}:{data:Workspace;profile:Profile;refresh:()=>Promise<void>}){const [month,setMonth]=useState(todayWib().slice(0,7)),[day,setDay]=useState(todayWib()),[editor,setEditor]=useState<Agenda|null|undefined>();const manager=isManager(profile.role);const events=data.agendas.filter(a=>a.date===day).sort((a,b)=>a.time.localeCompare(b.time));function changeMonth(delta:number){const m=shiftMonth(month,delta);setMonth(m);setDay(m+'-01');}return <><PageHead title="Calendar & agenda" sub="Jadwal management dan edukasi · Asia/Jakarta (WIB).">{manager&&<button className="primary" onClick={()=>setEditor(null)}><Plus size={16}/> New agenda</button>}</PageHead><div className="panel"><div className="phead spread"><h2>{new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(month+'-01T00:00:00Z'))}</h2><div className="tools"><button aria-label="Bulan sebelumnya" onClick={()=>changeMonth(-1)}><ChevronLeft size={17}/></button><button onClick={()=>{setMonth(todayWib().slice(0,7));setDay(todayWib());}}>Today</button><button aria-label="Bulan berikutnya" onClick={()=>changeMonth(1)}><ChevronRight size={17}/></button></div></div><div className="calendargrid">{['Sen','Sel','Rab','Kam','Jum','Sab','Min'].map(s=><div className="calweekday" key={s}>{s}</div>)}{monthGrid(month).map(d=><button key={d} aria-label={d} aria-pressed={day===d} className={`calday ${d.slice(0,7)!==month?'muted':''} ${d===day?'selected':''}`} onClick={()=>{setDay(d);setMonth(d.slice(0,7));}}><strong>{Number(d.slice(8))}</strong>{data.agendas.some(a=>a.date===d)&&<span className="small">{data.agendas.filter(a=>a.date===d).length} agenda</span>}{d===todayWib()&&<span className="dot green"/>}</button>)}</div></div><section className="panel spaced"><div className="phead spread"><h2>Agenda · {day}</h2>{manager&&<button onClick={()=>setEditor(null)}>Add</button>}</div><div className="pad">{events.length?events.map(a=><div className="event spread" key={a.id}><div><strong>{a.time.slice(0,5)} WIB · {a.title}</strong><p>{a.location||'—'} · {a.pic_id?data.members.find(m=>m.id===a.pic_id)?.name??a.pic_id:'Shared'}</p>{a.reminder_minutes!=null&&<p className="small">Pengingat · {a.reminder_minutes} menit sebelum agenda</p>}</div>{manager&&<button onClick={()=>setEditor(a)}>Edit</button>}</div>):<Empty text="Tidak ada agenda pada tanggal ini."/>}</div></section>{editor!==undefined&&<AgendaEditor key={editor?.id??'new'} item={editor} day={day} data={data} profile={profile} onClose={()=>setEditor(undefined)} refresh={refresh}/>}</>}

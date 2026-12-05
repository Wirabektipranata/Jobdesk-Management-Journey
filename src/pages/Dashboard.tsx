import {useNavigate} from 'react-router-dom';
import {ArrowDownRight,ArrowRight,CalendarDays,ClipboardList} from 'lucide-react';
import {Kpis,Distribution,Progress,Empty,StatusBadge} from '../components/ui';
import {metrics,averageProgress,todayWib,overdue,closed} from '../services/domain';
import type {Workspace,Profile} from '../services/domain';

const agendaMonth=new Intl.DateTimeFormat('id-ID',{month:'short',timeZone:'UTC'});
const dashboardDate=new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'});

export default function Dashboard({data,profile}:{data:Workspace;profile:Profile}){
  const nav=useNavigate();
  const today=todayWib();
  const summary=metrics(data.tasks,today);
  const projects=data.projects.filter(p=>p.is_active);
  const queue=data.tasks
    .filter(t=>overdue(t,today)||t.priority==='Urgent'&&!closed(t))
    .sort((a,b)=>a.deadline.localeCompare(b.deadline)).slice(0,6);
  const upcoming=data.agendas.filter(a=>a.date>=today)
    .sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)).slice(0,5);

  return <div className="overview">
    <div className="pagehead overview-head">
      <div>
        <h1>Executive overview</h1>
        <p>Ringkasan tugas, proyek, dan agenda tim.</p>
      </div>
      <div className="overview-date"><CalendarDays size={16}/><time dateTime={today}>{dashboardDate.format(new Date())}</time></div>
    </div>

    <section className="overview-welcome" aria-label="Ringkasan prioritas">
      <div>
        <h2>Selamat datang,<br/><em>{profile.full_name}</em></h2>
        <p>{summary.late? `${summary.late} tugas terlambat perlu ditindaklanjuti.`:'Tidak ada tugas terlambat dalam akses Anda.'}</p>
        <div className="tools">
          <button className="primary" onClick={()=>nav(summary.late?'/tasks?status=Overdue':'/tasks')}>Lihat tugas <ArrowRight size={16}/></button>
          <button className="overview-calendar" onClick={()=>nav('/calendar')}><CalendarDays size={16}/> Buka agenda</button>
        </div>
      </div>
    </section>

    <Kpis tasks={data.tasks}/>

    <div className="overview-grid">
      <section className="panel overview-priority">
        <div className="phead spread">
          <div><h2>Tugas prioritas</h2><p>Terlambat atau berprioritas mendesak.</p></div>
          <button className="ghost" onClick={()=>nav('/tasks')}>Semua tugas <ArrowDownRight size={15}/></button>
        </div>
        {queue.length ? <div className="tablewrap"><table>
          <thead><tr><th>Tugas</th><th>Tenggat</th><th>Status</th></tr></thead>
          <tbody>{queue.map(t=><tr key={t.id}>
            <td className="taskname">{t.title}</td><td>{t.deadline}</td><td><StatusBadge task={t}/></td>
          </tr>)}</tbody>
        </table></div> : <div className="overview-empty"><ClipboardList size={20}/><p>Belum ada tugas prioritas.</p></div>}
      </section>

      <section className="panel overview-agenda">
        <div className="phead spread">
          <div><h2>Agenda mendatang</h2><p>Waktu Indonesia Barat</p></div>
          <button className="ghost" onClick={()=>nav('/calendar')} aria-label="Buka kalender"><ArrowDownRight size={17}/></button>
        </div>
        {upcoming.length ? <div className="pad">{upcoming.map(a=><div className="event" key={a.id}>
          <time className="datebox" dateTime={a.date}><strong>{a.date.slice(8)}</strong><span className="small">{agendaMonth.format(new Date(a.date+'T00:00:00Z'))}</span></time>
          <div><strong>{a.title}</strong><p>{a.time.slice(0,5)} WIB{a.location&&` · ${a.location}`}</p></div>
        </div>)}</div> : <div className="overview-empty"><CalendarDays size={20}/><p>Belum ada agenda mendatang.</p></div>}
      </section>

      <Distribution tasks={data.tasks}/>
      <section className="panel">
        <div className="phead spread">
          <div><h2>Progres proyek</h2><p>{projects.length} proyek aktif dalam akses Anda</p></div>
          <button className="ghost" onClick={()=>nav('/projects')} aria-label="Buka proyek"><ArrowDownRight size={17}/></button>
        </div>
        <div className="pad bars">{projects.map(p=><div key={p.id}>
          <div className="spread"><span>{p.name}</span><Progress value={averageProgress(data.tasks.filter(t=>t.project_id===p.id))}/></div>
          <span className="small">{data.members.find(x=>x.id===p.pic_id)?.name??p.pic_id}</span>
        </div>)}{!projects.length&&<Empty text="Belum ada proyek aktif."/>}</div>
      </section>
    </div>
  </div>;
}
